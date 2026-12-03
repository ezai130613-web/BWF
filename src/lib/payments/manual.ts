/** Payment methods Accounts enters by hand — the only payments that can be deleted (others are rejected, not deleted). */
export const MANUAL_METHODS = ["CASH", "BANK_TRANSFER", "UPI", "CHEQUE"] as const;
export const isManualMethod = (m: string) => (MANUAL_METHODS as readonly string[]).includes(m);

/**
 * Whether Accounts may delete a payment: hand-entered ones (any status), plus a
 * member-submitted proof-upload payment once it has been rejected (clearing junk).
 * Razorpay payments are never deletable — the money really arrived.
 */
export const canDeletePayment = (method: string, status: string) =>
  isManualMethod(method) || (method === "PROOF_UPLOAD" && status === "REJECTED");

/** "Undo approval" is offered for any approved payment except Razorpay ones. */
export const canUndoApproval = (method: string, status: string) => status === "APPROVED" && method !== "RAZORPAY";
