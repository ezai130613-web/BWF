import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { istDateKey, keyToDbDate } from "@/lib/payments/dates";

/** Works with the shared client or an interactive transaction's client. */
type Client = Prisma.TransactionClient;

/** What deleting a meeting removes (cascade) and what it keeps — shown in the confirmation dialog and written to the audit log. */
export type MeetingDeletionSummary = {
  attendances: number;
  memberPayments: number;
  approvedMemberPayments: number;
  approvedMemberPaymentsInr: number;
  invoices: number;
  visitorAttendances: number;
  visitorPayments: number;
  hasRoster: boolean;
  hasInvitation: boolean;
  reminderLogs: number;
  absenceWarnings: number;
  /** Kept, only unlinked from the meeting (Visitor / Feedback FKs are SET NULL). */
  keptOnlineVisitors: number;
  keptFeedback: number;
  /**
   * Real money records are attached (approved / invoiced / Accounts-recorded member payments, or any visitor payment).
   * Deleting then needs `payments:approve` too — the same permission as deleting a payment on the Payments pages.
   */
  needsPaymentsPermission: boolean;
  /** Payments recorded AT this meeting that also cover OTHER meeting dates — deleting would wipe that coverage, so it is blocked. */
  crossCoveringPayments: number;
  /** Payments that cover this meeting's DATE but were not recorded at the meeting (portal / Accounts / Razorpay): NOT removed. */
  datePayments: number;
  /** The only Meeting row of its IST month — deleting it makes the month fall back to the chapter's regular schedule. */
  onlyMeetingInMonth: boolean;
  /** e.g. "2026-12" — for the dialog wording. */
  monthKey: string;
  /** Stable text of everything above; the server compares it at confirm time to catch changes since the dialog opened. */
  fingerprint: string;
};

export async function meetingDeletionSummary(meetingId: string, client: Client = db): Promise<MeetingDeletionSummary> {
  const meeting = await client.meeting.findUniqueOrThrow({ where: { id: meetingId }, select: { startsAt: true, chapterId: true } });
  const dateKey = istDateKey(meeting.startsAt);
  const monthKey = dateKey.slice(0, 7);
  const [y, m] = monthKey.split("-").map(Number);
  // Same widening as chapterMeetingDays: startsAt is an instant, the month is an IST month.
  const monthFrom = new Date(Date.UTC(y, m - 1, 1) - 86_400_000);
  const monthTo = new Date(Date.UTC(y, m, 1) + 86_400_000);

  const [attendances, payments, visitorAttendances, visitorPayments, roster, invitation, reminderLogs, absenceWarnings, keptOnlineVisitors, keptFeedback, monthMeetings, datePayments] =
    await Promise.all([
      client.attendance.count({ where: { meetingId } }),
      client.payment.findMany({
        where: { meetingId },
        select: { type: true, status: true, method: true, amountPaidInr: true, meetingDates: true, numberOfMonths: true, invoice: { select: { id: true } } },
      }),
      client.visitorAttendance.count({ where: { meetingId } }),
      client.visitorPayment.count({ where: { visitorAttendance: { meetingId } } }),
      client.roster.count({ where: { meetingId } }),
      client.meetingInvitation.count({ where: { meetingId } }),
      client.meetingReminderLog.count({ where: { meetingId } }),
      client.absenceWarning.count({ where: { meetingId } }),
      client.visitor.count({ where: { meetingId } }),
      client.feedback.count({ where: { meetingId } }),
      client.meeting.findMany({
        where: { chapterId: meeting.chapterId, startsAt: { gte: monthFrom, lt: monthTo } },
        select: { id: true, startsAt: true },
      }),
      client.payment.count({
        where: { meetingId: null, type: "MEETING", meetingDates: { has: keyToDbDate(dateKey) }, member: { chapterId: meeting.chapterId } },
      }),
    ]);

  const invoices = payments.filter((p) => p.invoice).length;
  const approved = payments.filter((p) => p.status === "APPROVED");
  const crossCovering = payments.filter((p) => {
    if (p.type !== "MEETING") return false;
    // Date-based coverage (meetingDates) — or, for older month-based payments, more than one month paid.
    if (p.meetingDates.length) return p.meetingDates.some((d) => d.toISOString().slice(0, 10) !== dateKey);
    return p.numberOfMonths > 1;
  }).length;
  const needsPaymentsPermission = payments.some((p) => p.status === "APPROVED" || p.invoice || p.method !== "PROOF_UPLOAD") || visitorPayments > 0;
  const onlyMeetingInMonth = monthMeetings.filter((x) => istDateKey(x.startsAt).startsWith(monthKey)).length <= 1;

  const summary = {
    attendances,
    memberPayments: payments.length,
    approvedMemberPayments: approved.length,
    approvedMemberPaymentsInr: approved.reduce((sum, p) => sum + Number(p.amountPaidInr), 0),
    invoices,
    visitorAttendances,
    visitorPayments,
    hasRoster: roster > 0,
    hasInvitation: invitation > 0,
    reminderLogs,
    absenceWarnings,
    keptOnlineVisitors,
    keptFeedback,
    needsPaymentsPermission,
    crossCoveringPayments: crossCovering,
    datePayments,
    onlyMeetingInMonth,
    monthKey,
  };
  return { ...summary, fingerprint: JSON.stringify(summary) };
}
