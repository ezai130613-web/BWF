"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { notifyVisitorRegistered } from "@/lib/notifications";
import { createVisitorCheckout } from "@/lib/payments/visitor-razorpay";
import { isRazorpayConfigured } from "@/lib/payments/razorpay";
import { rateLimit, getClientIp, TOO_MANY_REQUESTS_ERROR } from "@/lib/rate-limit";
import { resolveVisitDate } from "@/lib/visitors/visit-dates";
import { MAX_VISITORS_PER_BOOKING } from "@/lib/visitors/pricing";

const optionalText = () => z.string().optional().transform((v) => v || undefined);

const registerSchema = z.object({
  name: z.string().min(1, "Name is required"),
  phone: z.string().min(1, "Phone is required"),
  email: z.email(),
  company: optionalText(),
  designation: optionalText(),
  categoryId: z.string().min(1, "Select a category"),
  /** Only the fixed-chapter page (/visit/[meetingId]) posts these; /visit posts `visitSlot` and the server works out chapter + meeting. */
  chapterId: optionalText(),
  meetingId: optionalText(),
  /** "meeting:<id>" | "event:<id>" — the calendar date picked on /visit (see src/lib/visitors/visit-dates.ts). */
  visitSlot: optionalText(),
  visitorCount: z.coerce.number().int("Choose the number of visitors").min(1, "Choose the number of visitors").max(MAX_VISITORS_PER_BOOKING, `Up to ${MAX_VISITORS_PER_BOOKING} visitors per registration`).default(1),
  referringMemberId: optionalText(),
  purposeOfVisit: z.enum(["PROSPECTIVE_MEMBER", "END_CONSUMER", "CHIEF_GUEST"]).optional(),
  meetingOption: z.enum(["MEETING_ONLY", "MEETING_BREAKFAST"]).optional(),
  paymentScreenshotUrl: optionalText(),
  /** "RAZORPAY" = pay online now; anything else = QR / bank transfer with an optional screenshot (as before). */
  payMethod: z.enum(["RAZORPAY", "QR"]).optional(),
});

export type RegisterVisitorState = { error?: string; success?: boolean; checkoutUrl?: string; paymentFailed?: boolean };

/**
 * No permission check — public registration endpoint (brief §23: online
 * visitor registration). Re-validates that registration is still open
 * server-side, since a meeting can be cancelled or fill up between page
 * load and submit — mirrors submitApplication's availability re-check.
 */
export async function registerVisitor(
  _prevState: RegisterVisitorState | undefined,
  formData: FormData,
): Promise<RegisterVisitorState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input.", success: false };

  const ip = await getClientIp();
  // Higher ceiling than the other public forms — a shared kiosk/office
  // connection registering several real people for one meeting is plausible.
  const allowed = await rateLimit(`visitor:${ip}`, { limit: 20, windowSeconds: 3600 });
  if (!allowed) return { error: TOO_MANY_REQUESTS_ERROR, success: false };

  const { meetingId: postedMeetingId, visitSlot, chapterId: postedChapterId, payMethod: postedPayMethod, ...postedRest } = parsed.data;
  // Chief Guests are admitted free (2026-12-08): whatever payment fields the browser posts are dropped, nothing is charged or collected.
  const chiefGuest = postedRest.purposeOfVisit === "CHIEF_GUEST";
  const payMethod = chiefGuest ? undefined : postedPayMethod;
  const rest = chiefGuest ? { ...postedRest, meetingOption: undefined, paymentScreenshotUrl: undefined } : postedRest;
  const payOnline = payMethod === "RAZORPAY";
  if (payOnline && (!isRazorpayConfigured() || !rest.meetingOption)) {
    return { error: "Online payment isn't available right now — please pay by QR or bank transfer.", success: false };
  }

  // Where the visitor is going. Chapter, meeting and date are always worked out here — never trusted from the browser — because a
  // meeting can be cancelled or pass between page load and submit.
  let chapterId: string;
  let meetingId: string | null = null;
  let visitDate: Date | null = null;
  // Captured for the confirmation email below.
  let confirmation: { title: string; chapterName: string; startsAt: Date; venue: string | null } | null = null;

  if (visitSlot) {
    const slot = await resolveVisitDate(visitSlot);
    if (!slot) return { error: "That date is no longer open for registration — please pick another date.", success: false };
    chapterId = slot.chapterId;
    meetingId = slot.meetingId;
    visitDate = slot.startsAt;
    confirmation = { title: slot.title, chapterName: slot.chapterName, startsAt: slot.startsAt, venue: slot.venue };
  } else if (postedMeetingId) {
    const meeting = await db.meeting.findUnique({ where: { id: postedMeetingId }, include: { chapter: { select: { name: true, status: true } } } });
    if (!meeting || meeting.status !== "SCHEDULED" || !meeting.visitorRegistrationEnabled || meeting.chapter.status !== "ACTIVE") {
      return { error: "Registration for this meeting is no longer open.", success: false };
    }
    chapterId = meeting.chapterId;
    meetingId = meeting.id;
    visitDate = meeting.startsAt;
    confirmation = { title: meeting.title, chapterName: meeting.chapter.name, startsAt: meeting.startsAt, venue: meeting.venue };
  } else {
    return { error: "Select the date you would like to visit.", success: false };
  }
  void postedChapterId; // ignored on purpose — see above

  // Pressing Back from Razorpay (or "register again" after an expired link) re-submits this form. For the online path, reuse the
  // visitor registered in the last 24h with the same email + chapter + date that hasn't paid yet — only a fresh checkout is
  // made — instead of piling up duplicate Visitor rows (and duplicate confirmation emails).
  const email = rest.email.trim();
  const recent = payOnline
    ? await db.visitor.findFirst({
        where: {
          email: { equals: email, mode: "insensitive" },
          chapterId,
          meetingId,
          visitDate,
          paidOnlineAt: null,
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      })
    : null;

  // An online payer has no screenshot to upload.
  const visitor = recent
    ? await db.visitor.update({ where: { id: recent.id }, data: { ...rest, email, chapterId, meetingId, visitDate, paymentScreenshotUrl: null } })
    : await db.visitor.create({ data: { ...rest, chapterId, meetingId, visitDate, paymentScreenshotUrl: payOnline ? undefined : rest.paymentScreenshotUrl } });

  if (confirmation && !recent) {
    // Backlog #35 — the Visitor row above is already committed; a failed
    // confirmation email (bad address, provider outage) must not turn a
    // successful registration into a 500 for the visitor.
    try {
      await notifyVisitorRegistered({
        visitorName: rest.name,
        visitorEmail: rest.email,
        chapterName: confirmation.chapterName,
        title: confirmation.title,
        startsAt: confirmation.startsAt,
        venue: confirmation.venue,
        visitorCount: rest.visitorCount,
      });
    } catch (error) {
      console.error("notifyVisitorRegistered failed (registration still succeeded):", error);
    }
  }

  revalidatePath("/admin/visitors");

  if (payOnline && rest.meetingOption) {
    // The registration above is saved whatever happens here — a failed link
    // must never lose the visitor; they are told to pay by QR instead.
    try {
      const checkout = await createVisitorCheckout(visitor.id, rest.meetingOption);
      if (checkout.url) return { error: undefined, success: true, checkoutUrl: checkout.url };
      console.error("createVisitorCheckout:", checkout.error);
    } catch (error) {
      console.error("createVisitorCheckout failed (registration still saved):", error);
    }
    return { error: undefined, success: true, paymentFailed: true };
  }

  return { error: undefined, success: true };
}
