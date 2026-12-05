"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/rbac";
import { logActivity } from "@/lib/audit";
import { InvoiceError, sendInvoice, setInvoiceGst } from "@/lib/invoices";
import { reconcileAllCheckouts } from "@/lib/payments/visitor-razorpay";

/**
 * Applies the "Include GST in invoice" tick to the payment's invoice (creating
 * it on first use, keeping the number if it exists). Audit-logged when it
 * actually changes an existing invoice.
 */
async function applyGst(userId: string, paymentId: string, includeGst: boolean) {
  const { invoice, changed, previous } = await setInvoiceGst(paymentId, includeGst);
  if (changed) {
    await logActivity({
      userId,
      action: "invoice.gst_changed",
      entity: "Payment",
      entityId: paymentId,
      metadata: { invoice: invoice.number, from: previous ? "with GST" : "without GST", to: includeGst ? "with GST" : "without GST" },
    });
  }
  return changed;
}

/**
 * "Send invoice" button — one click emails the PDF to the member (Super Admin / Accounts).
 * `includeGst` is the tick (default on); if it differs from the stored invoice, the invoice
 * is regenerated first (same number) and the email is marked as a revised copy.
 */
export async function sendInvoiceAction(paymentId: string, includeGst = true): Promise<{ ok: boolean; message: string }> {
  const session = await requirePermission("payments:approve");
  try {
    const changed = await applyGst(session.user.id, paymentId, includeGst);
    const result = await sendInvoice(paymentId, { revised: changed });
    if (!result.ok) return { ok: false, message: result.error };
    await logActivity({ userId: session.user.id, action: "invoice.sent", entity: "Payment", entityId: paymentId, metadata: { to: result.sentTo, includeGst } });
    revalidatePath("/admin/payments");
    revalidatePath("/admin/accounts");
    return { ok: true, message: result.message };
  } catch (err) {
    if (err instanceof InvoiceError) return { ok: false, message: err.message };
    throw err;
  }
}

/** Saves the GST tick on the invoice (same number) without emailing anyone. */
export async function updateInvoiceGstAction(paymentId: string, includeGst: boolean): Promise<{ ok: boolean; message: string }> {
  const session = await requirePermission("payments:approve");
  try {
    const changed = await applyGst(session.user.id, paymentId, includeGst);
    revalidatePath("/admin/payments");
    revalidatePath("/admin/accounts");
    return { ok: true, message: changed ? `Invoice updated — now ${includeGst ? "with" : "without"} GST. Not emailed.` : "Nothing to change." };
  } catch (err) {
    if (err instanceof InvoiceError) return { ok: false, message: err.message };
    throw err;
  }
}

/** "Sync with Razorpay" — records any online payment the website missed (Super Admin / Accounts). */
export async function syncRazorpayPaymentsAction(): Promise<{ ok: boolean; message: string }> {
  const session = await requirePermission("payments:approve");
  const r = await reconcileAllCheckouts();
  await logActivity({ userId: session.user.id, action: "razorpay.synced", entity: "Payment", metadata: r });
  revalidatePath("/admin/payments");
  revalidatePath("/admin/accounts");
  revalidatePath("/admin/visitors");
  const checked = r.checked + r.visitors.checked;
  const recorded = r.recorded + r.visitors.recorded;
  const failed = r.failed + r.visitors.failed;
  const msg =
    checked === 0
      ? "Nothing waiting — every online checkout is already recorded."
      : `Checked ${checked} open checkout(s) (${r.checked} member, ${r.visitors.checked} visitor): ${recorded} payment(s) recorded${failed ? `, ${failed} failed (see logs)` : ""}.`;
  return { ok: failed === 0, message: msg };
}
