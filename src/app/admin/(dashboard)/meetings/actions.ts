"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getChapterScope, getUserPermissionKeys, requireAdminSession, requireChapterAccess } from "@/lib/auth/rbac";
import { logActivity } from "@/lib/audit";
import { nextMonthOf, planMonthMeetings } from "@/lib/meetings/generate";
import { istDayRange, parseIstDateTimeLocal } from "@/lib/ist";
import { redirect } from "next/navigation";
import { meetingDeletionSummary } from "./deletion";

const optionalText = () => z.string().optional().transform((v) => v || undefined);

const createSchema = z.object({
  title: z.string().min(1, "Title is required"),
  chapterId: z.string().min(1, "Select a chapter"),
  startsAt: z.string().min(1, "Date & time is required"),
  venue: optionalText(),
  address: optionalText(),
  googleMapsUrl: optionalText(),
  agenda: optionalText(),
  chiefGuestId: optionalText(),
  description: optionalText(),
  reminderEnabled: z.string().optional(),
});

export async function createMeeting(_prevState: { error?: string } | undefined, formData: FormData) {
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const { chapterId, startsAt: startsAtInput, reminderEnabled, ...rest } = parsed.data;
  await requireChapterAccess(chapterId, "meetings:manage");

  // Admins enter Chennai wall-clock time; parse it as IST explicitly so a
  // UTC host doesn't shift every meeting by 5½ hours.
  const startsAt = parseIstDateTimeLocal(startsAtInput);
  if (!startsAt) return { error: "Enter a valid date & time." };

  if (rest.chiefGuestId) {
    const chiefGuest = await db.chiefGuest.findUniqueOrThrow({ where: { id: rest.chiefGuestId } });
    if (chiefGuest.chapterId && chiefGuest.chapterId !== chapterId) {
      return { error: "That Chief Guest belongs to a different chapter." };
    }
  }

  const meeting = await db.meeting.create({
    data: { ...rest, chapterId, startsAt, reminderEnabled: reminderEnabled === "on" },
  });

  await logActivity({
    action: "meeting.created",
    entity: "Meeting",
    entityId: meeting.id,
    metadata: { chapterId },
  });

  revalidatePath("/admin/meetings");
  revalidatePath("/chapters");
  revalidatePath("/");
  revalidatePath("/admin/calendar");
  revalidatePath("/chapters/[slug]", "page");
  return { error: undefined };
}

const updateSchema = z.object({
  meetingId: z.string(),
  title: z.string().min(1, "Title is required"),
  startsAt: z.string().min(1, "Date & time is required"),
  venue: optionalText(),
  address: optionalText(),
  googleMapsUrl: optionalText(),
  agenda: optionalText(),
  chiefGuestId: optionalText(),
  description: optionalText(),
  status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED"]),
  visitorRegistrationEnabled: z.string().optional(),
  reminderEnabled: z.string().optional(),
});

export async function updateMeeting(_prevState: { error?: string } | undefined, formData: FormData) {
  const parsed = updateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };

  const { meetingId, startsAt: startsAtInput, visitorRegistrationEnabled, reminderEnabled, ...rest } = parsed.data;
  const meeting = await db.meeting.findUniqueOrThrow({ where: { id: meetingId } });
  await requireChapterAccess(meeting.chapterId, "meetings:manage");

  const startsAt = parseIstDateTimeLocal(startsAtInput);
  if (!startsAt) return { error: "Enter a valid date & time." };
  // A new date deserves its own reminder — reset the processed state so the
  // cron sends again 2 days before the new date (unless already underway).
  const dateChanged = startsAt.getTime() !== meeting.startsAt.getTime();
  const resetReminder = dateChanged && meeting.reminderStatus !== "SENDING";

  if (rest.chiefGuestId) {
    const chiefGuest = await db.chiefGuest.findUniqueOrThrow({ where: { id: rest.chiefGuestId } });
    if (chiefGuest.chapterId && chiefGuest.chapterId !== meeting.chapterId) {
      return { error: "That Chief Guest belongs to a different chapter." };
    }
  }

  await db.meeting.update({
    where: { id: meetingId },
    data: {
      ...rest,
      startsAt,
      visitorRegistrationEnabled: visitorRegistrationEnabled === "on",
      reminderEnabled: reminderEnabled === "on",
      ...(resetReminder ? { reminderStatus: null, reminderProcessedAt: null } : {}),
    },
  });

  await logActivity({ action: "meeting.updated", entity: "Meeting", entityId: meetingId });

  revalidatePath("/admin/meetings");
  revalidatePath(`/admin/meetings/${meetingId}`);
  revalidatePath("/chapters");
  revalidatePath("/");
  revalidatePath("/admin/calendar");
  revalidatePath("/chapters/[slug]", "page");
  return { error: undefined };
}

/**
 * Delete a meeting (2026-12-04) — for sample/test meetings that leak into Accounts.
 * Same permission + chapter scope as editing; the admin must type DELETE. Permission, scope, the confirmation
 * AND what is about to be deleted are all re-checked here inside one transaction, never trusted from the browser:
 *  - if real money records are attached (approved/invoiced/Accounts-recorded payments, any visitor payment) the
 *    admin also needs `payments:approve` — the same rule as deleting a payment on the Payments pages;
 *  - if a payment recorded at this meeting also covers OTHER meeting dates, deleting is blocked (it would wipe
 *    that coverage) — handle it on the Payments pages first;
 *  - if what is attached changed since the dialog was opened, nothing is deleted and the admin is asked to reopen it.
 * Attendance, check-in payments, visitor check-ins/payments, roster, invitation, reminder logs and absence
 * warnings go with it (FK cascade); online-registered visitors and feedback are kept, just unlinked. Invoices
 * issued for its payments are VOIDED (the number stays on record) rather than orphaned. Payments made from the
 * member portal / by Accounts / via Razorpay are tied to DATES, not to the meeting, and are NOT removed.
 */
export async function deleteMeeting(meetingId: string, confirmation: string, expectedFingerprint: string): Promise<{ error: string }> {
  const meeting = await db.meeting.findUnique({ where: { id: meetingId }, include: { chapter: { select: { name: true } } } });
  if (!meeting) return { error: "This meeting no longer exists (it may already have been deleted)." };
  await requireChapterAccess(meeting.chapterId, "meetings:manage");
  const session = await requireAdminSession();

  if (confirmation.trim() !== "DELETE") return { error: "Type DELETE (in capitals) to confirm." };
  const canDeletePayments = (await getUserPermissionKeys(session.user.id)).has("payments:approve");

  const now = new Date();
  const reason = `Meeting "${meeting.title}" was deleted`;
  const STALE = "What is attached to this meeting changed while this window was open. Nothing was deleted — close it and open it again to review the new list.";

  type Outcome = { error: string } | { summary: Awaited<ReturnType<typeof meetingDeletionSummary>>; payments: PaymentSnapshot[] };
  type PaymentSnapshot = { member: string; type: string; status: string; method: string; amountInr: string; invoice: string | null };

  let outcome: Outcome;
  try {
    outcome = await db.$transaction(
      async (tx): Promise<Outcome> => {
        // Lock the meeting row: a payment/attendance referencing it can't be added until we commit (it would then fail
        // its foreign key instead of being silently deleted with the meeting).
        await tx.$queryRaw`SELECT id FROM meetings WHERE id = ${meetingId} FOR UPDATE`;
        const summary = await meetingDeletionSummary(meetingId, tx);
        if (summary.fingerprint !== expectedFingerprint) return { error: STALE };
        if (summary.crossCoveringPayments > 0) {
          return {
            error: `${summary.crossCoveringPayments} payment${summary.crossCoveringPayments === 1 ? "" : "s"} recorded at this meeting also cover other meetings. Deleting it would remove that paid coverage, so it isn't allowed here — review those payments on the Payments pages first (or cancel this meeting instead).`,
          };
        }
        if (summary.needsPaymentsPermission && !canDeletePayments) {
          return {
            error:
              "This meeting has approved, invoiced or Accounts-recorded payments (or visitor payments) attached. Deleting it would delete them, which needs the Payments approval permission — ask Accounts or a Super Admin, or handle those payments on the Payments pages first.",
          };
        }

        const payments = await tx.payment.findMany({
          where: { meetingId },
          select: { id: true, type: true, status: true, method: true, amountPaidInr: true, member: { select: { name: true } }, invoice: { select: { number: true } } },
        });
        // Invoices keep their number: void them (the payment FK would otherwise just go null, leaving a live-looking invoice).
        for (const p of payments.filter((x) => x.invoice)) {
          await tx.invoice.update({
            where: { paymentId: p.id },
            data: {
              voidedAt: now,
              voidReason: reason,
              voidedByUserId: session.user.id,
              voidSnapshot: { member: p.member.name, type: p.type, method: p.method, amountInr: p.amountPaidInr.toString(), meeting: meeting.title },
            },
          });
        }
        await tx.meeting.delete({ where: { id: meetingId } });
        return {
          summary,
          payments: payments.slice(0, 100).map((p) => ({
            member: p.member.name,
            type: p.type,
            status: p.status,
            method: p.method,
            amountInr: p.amountPaidInr.toString(),
            invoice: p.invoice?.number ?? null,
          })),
        };
      },
      { timeout: 20_000 },
    );
  } catch (err) {
    console.error("deleteMeeting failed", err);
    return { error: "Couldn't delete the meeting — nothing was changed. Please try again." };
  }
  if ("error" in outcome) return { error: outcome.error };

  // The meeting is already gone: an audit-log failure must not turn a successful delete into an error page.
  try {
    await logActivity({
      userId: session.user.id,
      action: "meeting.deleted",
      entity: "Meeting",
      entityId: meetingId,
      metadata: {
        title: meeting.title,
        chapter: meeting.chapter.name,
        chapterId: meeting.chapterId,
        startsAt: meeting.startsAt.toISOString(),
        status: meeting.status,
        removed: { ...outcome.summary, fingerprint: undefined },
        payments: outcome.payments,
      },
    });
  } catch (err) {
    console.error("deleteMeeting: audit log failed (meeting was deleted)", err);
  }

  for (const path of [
    "/admin/meetings",
    "/admin/payments",
    "/admin/payments/members",
    "/admin/accounts",
    "/admin/accounts/unpaid",
    "/admin/attendance",
    "/admin/visitors-attendance",
    "/admin/visitors-payment",
    "/admin/visitors",
    "/admin/calendar",
    "/admin/roster",
    "/admin/invitations",
    "/member/meetings",
    "/member/payments",
    "/chapters",
    "/",
  ]) {
    revalidatePath(path);
  }
  revalidatePath("/chapters/[slug]", "page");
  redirect(`/admin/meetings?deleted=${encodeURIComponent(meeting.title)}`);
}

export type GeneratedMeetingResult = {
  error?: string;
  created?: { id: string; chapterName: string; startsAt: string }[];
  skipped?: { chapterName: string; startsAt: string; reason: string }[];
};

/**
 * "Create Next Month's Meetings" confirm step. Re-plans server-side (never
 * trusts the preview the browser saw) and re-checks for an existing
 * meeting inside the transaction, under a Postgres advisory lock, so a
 * double-click or two admins confirming at once can't create duplicates.
 */
export async function createNextMonthMeetings(target: { year: number; month: number }): Promise<GeneratedMeetingResult> {
  const scope = await getChapterScope("meetings:manage");
  const session = await requireAdminSession();
  const expected = nextMonthOf(new Date());
  if (target.year !== expected.year || target.month !== expected.month) {
    return { error: "The month changed since this preview was opened — reload the page and review again." };
  }

  const plan = await planMonthMeetings(target, scope);
  const created: NonNullable<GeneratedMeetingResult["created"]> = [];
  const skipped: NonNullable<GeneratedMeetingResult["skipped"]> = [];

  await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('bwf:generate-meetings'))`;
      for (const m of plan.meetings) {
        const [dayStart, dayEnd] = istDayRange(m.startsAt);
        const clash = await tx.meeting.findFirst({
          where: { chapterId: m.chapterId, startsAt: { gte: dayStart, lt: dayEnd } },
          select: { id: true },
        });
        if (clash) {
          skipped.push({ chapterName: m.chapterName, startsAt: m.startsAt.toISOString(), reason: "A meeting already exists on this date" });
          continue;
        }
        const meeting = await tx.meeting.create({
          data: {
            title: m.title,
            agenda: m.agenda,
            chapterId: m.chapterId,
            startsAt: m.startsAt,
            venue: m.venue,
            address: m.address,
            googleMapsUrl: m.googleMapsUrl,
            // Chief Guest deliberately left unassigned; reminder on by default.
            reminderEnabled: true,
          },
        });
        created.push({ id: meeting.id, chapterName: m.chapterName, startsAt: m.startsAt.toISOString() });
      }
    },
    { timeout: 20000, maxWait: 5000 },
  );

  for (const c of plan.unconfigured) {
    skipped.push({ chapterName: c.chapterName, startsAt: "", reason: `Chapter schedule incomplete (${c.missing.join(", ")})` });
  }

  await logActivity({
    userId: session.user.id,
    action: "meeting.month_generated",
    entity: "Meeting",
    metadata: { month: plan.label, created: created.length, skipped: skipped.length },
  });

  revalidatePath("/admin/meetings");
  revalidatePath("/chapters");
  revalidatePath("/");
  revalidatePath("/admin/calendar");
  revalidatePath("/chapters/[slug]", "page");
  return { created, skipped };
}
