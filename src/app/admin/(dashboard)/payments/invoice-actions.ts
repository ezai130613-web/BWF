"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/rbac";
import { logActivity } from "@/lib/audit";
import { sendInvoice } from "@/lib/invoices";
import { reconcileAllCheckouts } from "@/lib/payments/visitor-razorpay";
import { setBooleanSetting } from "@/lib/settings";

/** "Send invoice" button — one click emails the PDF to the member (Super Admin / Accounts). */
export async function sendInvoiceAction(paymentId: string): Promise<{ ok: boolean; message: string }> {
  const session = await requirePermission("payments:approve");
  const result = await sendInvoice(paymentId, "MANUAL");
  if (!result.ok) return { ok: false, message: result.error };
  await logActivity({ userId: session.user.id, action: "invoice.sent", entity: "Payment", entityId: paymentId, metadata: { to: result.sentTo } });
  revalidatePath("/admin/payments");
  revalidatePath("/admin/accounts");
  return { ok: true, message: result.message };
}

/** Auto-send invoices after Razorpay payments — off by default. */
export async function setInvoiceAutoSend(on: boolean) {
  const session = await requirePermission("payments:approve");
  await setBooleanSetting("invoices.autoSendRazorpay", on);
  await logActivity({ userId: session.user.id, action: on ? "invoice.auto_send_on" : "invoice.auto_send_off", entity: "AppSetting" });
  revalidatePath("/admin/accounts");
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
