import { db } from "@/lib/db";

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
};

export async function meetingDeletionSummary(meetingId: string): Promise<MeetingDeletionSummary> {
  const [attendances, payments, invoices, visitorAttendances, visitorPayments, roster, invitation, reminderLogs, absenceWarnings, keptOnlineVisitors, keptFeedback] =
    await Promise.all([
      db.attendance.count({ where: { meetingId } }),
      db.payment.findMany({ where: { meetingId }, select: { status: true, amountPaidInr: true } }),
      db.invoice.count({ where: { payment: { meetingId } } }),
      db.visitorAttendance.count({ where: { meetingId } }),
      db.visitorPayment.count({ where: { visitorAttendance: { meetingId } } }),
      db.roster.count({ where: { meetingId } }),
      db.meetingInvitation.count({ where: { meetingId } }),
      db.meetingReminderLog.count({ where: { meetingId } }),
      db.absenceWarning.count({ where: { meetingId } }),
      db.visitor.count({ where: { meetingId } }),
      db.feedback.count({ where: { meetingId } }),
    ]);
  const approved = payments.filter((p) => p.status === "APPROVED");
  return {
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
  };
}
