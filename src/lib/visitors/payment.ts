import type { Prisma } from "@/generated/prisma/client";

/**
 * Single source of truth for "has this visitor registration paid?" (2026-12-05).
 *
 *   paid = paidOnlineAt (set by the Razorpay finalize path — return route, webhook, cron)
 *          OR markedPaidAt (an admin with payments:approve clicked "Mark paid")
 *
 * Razorpay payments flip the state by themselves because finalizeVisitorCheckout() already
 * stamps paidOnlineAt. A QR screenshot alone does NOT count as paid — it is the cue for an
 * admin to verify it and click "Mark paid". VisitorPayment (the QR check-in payment ledger) hangs off
 * VisitorAttendance, which has no link to Visitor, so it is deliberately not part of this definition.
 */

/** Statuses where paid / not paid is meaningful (registered, or turned up — sometimes without registering first). */
export const PAYMENT_RELEVANT_STATUSES = ["REGISTERED", "ATTENDED"] as const;

export type VisitorPaymentState = "RAZORPAY" | "MANUAL" | "SCREENSHOT" | "UNPAID";

export function visitorPaymentState(v: {
  paidOnlineAt: Date | null;
  markedPaidAt: Date | null;
  paymentScreenshotUrl: string | null;
}): VisitorPaymentState {
  if (v.paidOnlineAt) return "RAZORPAY";
  if (v.markedPaidAt) return "MANUAL";
  if (v.paymentScreenshotUrl) return "SCREENSHOT";
  return "UNPAID";
}

export function isVisitorPaid(v: { paidOnlineAt: Date | null; markedPaidAt: Date | null }): boolean {
  return Boolean(v.paidOnlineAt || v.markedPaidAt);
}

/** Prisma filter matching the same definition as isVisitorPaid(). */
export function visitorPaidWhere(paid: boolean): Prisma.VisitorWhereInput {
  return paid
    ? { OR: [{ paidOnlineAt: { not: null } }, { markedPaidAt: { not: null } }] }
    : { paidOnlineAt: null, markedPaidAt: null };
}
