"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/audit";
import { formatTerm, termFor } from "@/lib/payments/membership-term";
import { istDateKey } from "@/lib/payments/coverage";
import { finalizeRazorpayCheckout } from "@/lib/payments/razorpay";
import { createPartTermLink, getPartTermOptions, type PartTermLink, type PartTermOptions } from "@/lib/payments/razorpay-admin";
import { sendMembershipLinkEmail } from "@/lib/notifications";

/**
 * Special (part-term) membership links — admin only (payments:approve, the
 * same permission that records offline payments). See lib/payments/razorpay-admin.ts.
 */

export async function loadPartTermOptions(memberId: string): Promise<PartTermOptions | { error: string }> {
  await requirePermission("payments:approve");
  return getPartTermOptions(memberId);
}

export type CreatePartTermState = { error?: string; link?: PartTermLink; emailed?: string };

export async function createPartTermMembershipLink(_prev: CreatePartTermState | undefined, formData: FormData): Promise<CreatePartTermState> {
  const session = await requirePermission("payments:approve");
  const memberId = String(formData.get("memberId") ?? "");
  const membershipYear = Number(formData.get("membershipYear"));
  const months = Number(formData.get("months"));
  const amountInr = Number(formData.get("amountInr"));
  const note = String(formData.get("note") ?? "").slice(0, 500);
  if (!memberId) return { error: "Select a member." };

  let result;
  try {
    result = await createPartTermLink({ memberId, membershipYear, months, amountInr, note, createdByUserId: session.user.id });
  } catch (err) {
    console.error("part-term link", err);
    return { error: err instanceof Error ? err.message : "Couldn't create the link." };
  }
  if (result.error !== undefined) return { error: result.error };

  await logActivity({
    userId: session.user.id,
    action: "membership_link.created",
    entity: "RazorpayCheckout",
    entityId: result.link.checkoutId,
    metadata: { memberId, member: result.link.memberName, membershipYear, months, amountInr: result.link.amountInr, note: note || null },
  });
  revalidatePath("/admin/payments/links");
  return { link: result.link };
}

export async function emailPartTermLink(checkoutId: string): Promise<{ error?: string; sentTo?: string }> {
  const session = await requirePermission("payments:approve");
  const c = await db.razorpayCheckout.findUnique({ where: { id: checkoutId }, include: { member: { select: { name: true, email: true, joinedAt: true } } } });
  if (!c || !c.membershipMonths) return { error: "Link not found." };
  if (c.status !== "CREATED") return { error: `This link is ${c.status.toLowerCase()} — it can't be paid any more.` };
  const email = c.member.email?.trim();
  if (!email) return { error: `${c.member.name} has no email address on file — copy the link or use WhatsApp instead.` };
  try {
    await sendMembershipLinkEmail({
      memberName: c.member.name,
      memberEmail: email,
      months: c.membershipMonths,
      term: formatTerm(termFor(istDateKey(c.member.joinedAt), c.membershipYear ?? 0)),
      amountInr: Number(c.amountInr),
      url: c.linkUrl,
    });
  } catch (err) {
    console.error("part-term link email", err);
    return { error: "The email couldn't be sent. Copy the link instead." };
  }
  await logActivity({ userId: session.user.id, action: "membership_link.emailed", entity: "RazorpayCheckout", entityId: c.id, metadata: { to: email } });
  return { sentTo: email };
}

export async function refreshPartTermLink(checkoutId: string): Promise<{ error?: string; outcome?: string }> {
  await requirePermission("payments:approve");
  const c = await db.razorpayCheckout.findUnique({ where: { id: checkoutId }, select: { linkId: true, membershipMonths: true } });
  if (!c || !c.membershipMonths) return { error: "Link not found." };
  try {
    const outcome = await finalizeRazorpayCheckout(c.linkId);
    revalidatePath("/admin/payments/links");
    return { outcome };
  } catch (err) {
    console.error("part-term link refresh", err);
    return { error: "Couldn't reach Razorpay — try again shortly." };
  }
}
