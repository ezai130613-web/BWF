"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/audit";

/**
 * Manually flip a visitor registration between Paid / Not paid. Same permission as the Visitors
 * Payment approve/reject actions (payments:approve — Super Admin + Accounts). Only touches
 * markedPaidAt: a Razorpay payment (paidOnlineAt) is real money recorded by Razorpay's own API
 * and can't be overridden from here. No amount is stored, so this never counts as revenue in the ledger.
 */
export async function setVisitorMarkedPaid(visitorId: string, paid: boolean): Promise<{ error?: string }> {
  const session = await requirePermission("payments:approve");

  const visitor = await db.visitor.findUnique({
    where: { id: visitorId },
    select: { id: true, name: true, paidOnlineAt: true, markedPaidAt: true },
  });
  if (!visitor) return { error: "Visitor not found." };
  if (visitor.paidOnlineAt) return { error: "Already paid online (Razorpay) — nothing to change." };

  if (paid !== Boolean(visitor.markedPaidAt)) {
    await db.visitor.update({
      where: { id: visitorId },
      data: paid ? { markedPaidAt: new Date(), markedPaidByUserId: session.user.id } : { markedPaidAt: null, markedPaidByUserId: null },
    });
    await logActivity({
      userId: session.user.id,
      action: paid ? "visitor.marked_paid" : "visitor.marked_unpaid",
      entity: "Visitor",
      entityId: visitorId,
      metadata: { visitor: visitor.name },
    });
  }

  revalidatePath("/admin/visitors");
  revalidatePath(`/admin/visitors/${visitorId}`);
  return {};
}
