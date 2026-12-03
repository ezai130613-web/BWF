"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { notifyVisitorRegistered } from "@/lib/notifications";
import { createVisitorCheckout } from "@/lib/payments/visitor-razorpay";
import { isRazorpayConfigured } from "@/lib/payments/razorpay";
import { rateLimit, getClientIp, TOO_MANY_REQUESTS_ERROR } from "@/lib/rate-limit";

const optionalText = () => z.string().optional().transform((v) => v || undefined);

const registerSchema = z.object({
  name: z.string().min(1, "Name is required"),
  phone: z.string().min(1, "Phone is required"),
  email: z.email(),
  company: optionalText(),
  designation: optionalText(),
  categoryId: z.string().min(1, "Select a category"),
  chapterId: z.string().min(1, "Select a chapter"),
  meetingId: optionalText(),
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

  const { meetingId, payMethod, ...rest } = parsed.data;
  const payOnline = payMethod === "RAZORPAY";
  if (payOnline && (!isRazorpayConfigured() || !rest.meetingOption)) {
    return { error: "Online payment isn't available right now — please pay by QR or bank transfer.", success: false };
  }

  // Captured for the confirmation email below — kept outside the branch
  // block so it's still in scope after registration succeeds.
  let confirmation: { title: string; startsAt: Date; venue: string | null } | null = null;

  if (meetingId) {
    const meeting = await db.meeting.findUnique({ where: { id: meetingId } });
    if (!meeting || meeting.status !== "SCHEDULED" || !meeting.visitorRegistrationEnabled) {
      return { error: "Registration for this meeting is no longer open.", success: false };
    }
    confirmation = { title: meeting.title, startsAt: meeting.startsAt, venue: meeting.venue };
  }

  // Pressing Back from Razorpay (or "register again" after an expired link) re-submits this form. For the online path, reuse the
  // visitor registered in the last 24h with the same email + chapter + meeting that hasn't paid yet — only a fresh checkout is
  // made — instead of piling up duplicate Visitor rows (and duplicate confirmation emails).
  const email = rest.email.trim();
  const recent = payOnline
    ? await db.visitor.findFirst({
        where: {
          email: { equals: email, mode: "insensitive" },
          chapterId: rest.chapterId,
          meetingId: meetingId ?? null,
          paidOnlineAt: null,
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      })
    : null;

  // An online payer has no screenshot to upload.
  const visitor = recent
    ? await db.visitor.update({ where: { id: recent.id }, data: { ...rest, email, meetingId: meetingId ?? null, paymentScreenshotUrl: null } })
    : await db.visitor.create({ data: { ...rest, paymentScreenshotUrl: payOnline ? undefined : rest.paymentScreenshotUrl, meetingId } });

  if (confirmation && !recent) {
    // Backlog #35 — the Visitor row above is already committed; a failed
    // confirmation email (bad address, provider outage) must not turn a
    // successful registration into a 500 for the visitor.
    try {
      const chapter = await db.chapter.findUnique({ where: { id: rest.chapterId }, select: { name: true } });
      await notifyVisitorRegistered({
        visitorName: rest.name,
        visitorEmail: rest.email,
        chapterName: chapter?.name ?? "your chapter",
        title: confirmation.title,
        startsAt: confirmation.startsAt,
        venue: confirmation.venue,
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
