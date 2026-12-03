"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/audit";
import { canDeletePayment, canUndoApproval } from "@/lib/payments/manual";

export type DeletePaymentState = { error?: string; deleted?: boolean };
export type UndoApprovalState = { error?: string; done?: boolean };

function refresh() {
  revalidatePath("/admin/payments");
  revalidatePath("/admin/payments/members");
  revalidatePath("/admin/visitors-payment");
  revalidatePath("/admin/accounts");
  revalidatePath("/admin/accounts/unpaid");
  revalidatePath("/member/payments");
}

const BLOCKED_HINT = "If it's approved/matched, try “Undo approval” first, then delete.";

/**
 * 2026-11-18 — delete a payment Accounts recorded by hand (cash / UPI / bank
 * transfer / cheque) — e.g. entered against the wrong member or amount.
 * 2026-12-03 — also a member-submitted screenshot payment once REJECTED, and the
 * button now shows on the Payments queue and the Accounts ledger too (not just
 * the per-member page). Razorpay payments are never deleted. A payment that
 * already has an invoice is deleted together with VOIDING the invoice (its
 * number stays, marked VOID, so numbers never leave a gap). Every delete needs
 * a reason and is written to the activity log with a full snapshot. Failures
 * come back as a readable message instead of an error page.
 */
export async function deleteRecordedPayment(kind: "member" | "visitor", id: string, _prev: DeletePaymentState | undefined, formData: FormData): Promise<DeletePaymentState> {
  const session = await requirePermission("payments:approve");
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 3) return { error: "Enter a reason for deleting." };

  try {
    if (kind === "member") {
      const p = await db.payment.findUnique({ where: { id }, include: { invoice: { select: { number: true, sentTo: true } }, member: { select: { name: true } } } });
      if (!p) return { error: "Payment not found (it may already be deleted)." };
      if (!canDeletePayment(p.method, p.status)) {
        return {
          error:
            p.method === "RAZORPAY"
              ? "Razorpay payments can't be deleted — the money was received online."
              : "Member-submitted payments can't be deleted until they are rejected. Reject it first (use “Undo approval” if it was approved).",
        };
      }
      // An invoice number can't be erased (numbers must run without gaps): it is voided — kept on record, marked VOID — and the payment is deleted.
      if (p.invoice && formData.get("voidInvoice") !== "on") {
        return { error: `Invoice ${p.invoice.number} was issued for this payment. Tick "Void the invoice" to cancel it and delete the payment.` };
      }
      const snapshot = {
        member: p.member.name,
        memberId: p.memberId,
        type: p.type,
        membershipYear: p.membershipYear,
        meetingDates: p.meetingDates.map((d) => d.toISOString().slice(0, 10)),
        method: p.method,
        amountInr: p.amountPaidInr.toString(),
        paymentDate: p.actualPaymentDate.toISOString(),
      };
      await db.$transaction([
        ...(p.invoice
          ? [db.invoice.update({ where: { paymentId: id }, data: { voidedAt: new Date(), voidReason: reason, voidedByUserId: session.user.id, voidSnapshot: snapshot } })]
          : []),
        db.payment.delete({ where: { id } }),
      ]);
      await logActivity({
        userId: session.user.id,
        action: "payment.deleted",
        entity: "Payment",
        entityId: id,
        metadata: {
          reason,
          member: p.member.name,
          memberId: p.memberId,
          type: p.type,
          method: p.method,
          statusAtDelete: p.status,
          amountInr: p.amountPaidInr.toString(),
          paymentDate: p.actualPaymentDate.toISOString(),
          membershipYear: p.membershipYear,
          meetingDates: p.meetingDates.map((d) => d.toISOString().slice(0, 10)),
          reference: p.reference,
          reviewRemarks: p.reviewRemarks,
          voidedInvoice: p.invoice?.number ?? null,
        },
      });
      refresh();
      return { deleted: true };
    }

    const v = await db.visitorPayment.findUnique({
      where: { id },
      include: { visitorAttendance: { select: { visitorProfile: { select: { name: true } }, meetingId: true } } },
    });
    if (!v) return { error: "Payment not found (it may already be deleted)." };
    if (!canDeletePayment(v.method, v.status)) {
      return { error: "Visitor-submitted payments can't be deleted until they are rejected. Reject it first (use “Undo approval” if it was approved)." };
    }
    await db.visitorPayment.delete({ where: { id } });
    await logActivity({
      userId: session.user.id,
      action: "visitor_payment.deleted",
      entity: "VisitorPayment",
      entityId: id,
      metadata: {
        reason,
        visitor: v.visitorAttendance.visitorProfile.name,
        meetingId: v.visitorAttendance.meetingId,
        method: v.method,
        statusAtDelete: v.status,
        amountInr: v.amountInr.toString(),
        paymentDate: v.actualPaymentDate.toISOString(),
        reference: v.reference,
        reviewRemarks: v.reviewRemarks,
      },
    });
    refresh();
    return { deleted: true };
  } catch (err) {
    console.error("deleteRecordedPayment failed", err);
    return { error: `Couldn't delete this payment (${err instanceof Error ? err.message.split("\n").pop() : "unknown error"}). ${BLOCKED_HINT}` };
  }
}

/**
 * 2026-12-03 — "Undo approval" (unmatch): puts an APPROVED payment back to
 * Pending so it can be re-reviewed, rejected or deleted. A required reason is
 * kept in the activity log together with the previous reviewer and remarks.
 * Not for Razorpay payments, and refused when an invoice was issued (delete the
 * payment and void the invoice instead).
 */
export async function undoPaymentApproval(kind: "member" | "visitor", id: string, _prev: UndoApprovalState | undefined, formData: FormData): Promise<UndoApprovalState> {
  const session = await requirePermission("payments:approve");
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 3) return { error: "Enter a reason for undoing the approval." };

  try {
    if (kind === "member") {
      const p = await db.payment.findUnique({ where: { id }, include: { invoice: { select: { number: true } }, member: { select: { name: true } } } });
      if (!p) return { error: "Payment not found (it may have been deleted)." };
      if (p.status !== "APPROVED") return { error: "This payment isn't approved, so there is nothing to undo." };
      if (!canUndoApproval(p.method, p.status)) return { error: "Razorpay payments can't be un-approved — the money was received online." };
      if (p.invoice) {
        return { error: `Invoice ${p.invoice.number} was issued for this payment. Delete the payment and void the invoice instead of undoing the approval.` };
      }
      // Compare-and-set: only if it is still APPROVED and still has no invoice — a concurrent reject / invoice must not be overwritten.
      const undone = await db.payment.updateMany({
        where: { id, status: "APPROVED", invoice: { is: null } },
        data: { status: "PENDING_APPROVAL", reviewedAt: null, reviewedByUserId: null, reviewRemarks: null },
      });
      if (undone.count === 0) return { error: "This payment was just changed by someone else (or an invoice was issued). Refresh the page and check its status." };
      await logActivity({
        userId: session.user.id,
        action: "payment.approval_undone",
        entity: "Payment",
        entityId: id,
        metadata: {
          reason,
          member: p.member.name,
          memberId: p.memberId,
          type: p.type,
          method: p.method,
          amountInr: p.amountPaidInr.toString(),
          previousStatus: p.status,
          previousReviewedByUserId: p.reviewedByUserId,
          previousReviewedAt: p.reviewedAt?.toISOString() ?? null,
          previousReviewRemarks: p.reviewRemarks,
        },
      });
    } else {
      const v = await db.visitorPayment.findUnique({ where: { id }, include: { visitorAttendance: { select: { visitorProfile: { select: { name: true } } } } } });
      if (!v) return { error: "Payment not found (it may have been deleted)." };
      if (v.status !== "APPROVED") return { error: "This payment isn't approved, so there is nothing to undo." };
      const undone = await db.visitorPayment.updateMany({
        where: { id, status: "APPROVED" },
        data: { status: "PENDING_APPROVAL", reviewedAt: null, reviewedByUserId: null, reviewRemarks: null },
      });
      if (undone.count === 0) return { error: "This payment was just changed by someone else. Refresh the page and check its status." };
      await logActivity({
        userId: session.user.id,
        action: "visitor_payment.approval_undone",
        entity: "VisitorPayment",
        entityId: id,
        metadata: {
          reason,
          visitor: v.visitorAttendance.visitorProfile.name,
          method: v.method,
          amountInr: v.amountInr.toString(),
          previousStatus: v.status,
          previousReviewedByUserId: v.reviewedByUserId,
          previousReviewedAt: v.reviewedAt?.toISOString() ?? null,
          previousReviewRemarks: v.reviewRemarks,
        },
      });
    }
    refresh();
    return { done: true };
  } catch (err) {
    console.error("undoPaymentApproval failed", err);
    return { error: `Couldn't undo the approval (${err instanceof Error ? err.message.split("\n").pop() : "unknown error"}).` };
  }
}
