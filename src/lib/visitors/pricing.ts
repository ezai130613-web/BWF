import { MEETING_FEE_GST_PERCENT } from "@/lib/payments/fees";

/**
 * /visit fee maths (2026-12-07: "1,2,3,4,5 visitors — 2 visitors shows 944 x 2 = 1,888").
 * The per-person price (fee + GST) is rounded to the rupee FIRST and then multiplied, so the total is always exactly
 * "per person × people" as shown to the visitor. Client-safe (no database imports): the form, the page and the Razorpay
 * link all use these same functions.
 */

export const MAX_VISITORS_PER_BOOKING = 5;

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Clamp anything (form text, null, NaN) to a whole number of visitors, 1..5. */
export function normaliseVisitorCount(value: unknown): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.min(MAX_VISITORS_PER_BOOKING, Math.max(1, n)) : 1;
}

/** Per-person price incl. GST, and the total for `count` people. */
export function visitorFeeTotals(baseFee: number, count: number) {
  const visitors = normaliseVisitorCount(count);
  const perHead = Math.round(baseFee * (1 + MEETING_FEE_GST_PERCENT / 100));
  return { perHead, visitors, total: perHead * visitors };
}

/** "₹944" for one person, "₹944 × 2 = ₹1,888" for more. */
export function visitorFeeBreakdown(baseFee: number, count: number): string {
  const { perHead, visitors, total } = visitorFeeTotals(baseFee, count);
  return visitors === 1 ? inr(perHead) : `${inr(perHead)} × ${visitors} = ${inr(total)}`;
}
