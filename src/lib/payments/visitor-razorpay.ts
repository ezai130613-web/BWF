import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getContent } from "@/lib/content";
import { logActivity } from "@/lib/audit";
import { SITE_URL } from "@/lib/site";
import { Prisma } from "@/generated/prisma/client";
import { parseFee } from "@/lib/payments/fees";
import { visitorFeeBreakdown, visitorFeeTotals } from "@/lib/visitors/pricing";
import { finalizeRazorpayCheckout, isRazorpayConfigured, razorpay, reconcileRazorpayCheckouts, type FinalizeOutcome, type RazorpayLink } from "@/lib/payments/razorpay";

/**
 * Razorpay for public visitors (/visit) — 2026-12-03. Same Payment Link flow
 * as members (razorpay.ts) but the result is stamped on the Visitor row
 * (paidOnlineAt / razorpayPaymentId) instead of creating a member Payment.
 * The amount is always worked out here from the admin-set fee settings — the
 * browser never supplies it — and equals what the /visit page shows
 * ("₹944 × 2 = ₹1,888": per-person fee + GST, times the number of visitors stored on the Visitor row — see lib/visitors/pricing.ts).
 */

type MeetingOption = "MEETING_ONLY" | "MEETING_BREAKFAST";

const FEE_KEYS: Record<MeetingOption, "fees.visitorPrebookMeetingOnly" | "fees.visitorPrebookMeetingBreakfast"> = {
  MEETING_ONLY: "fees.visitorPrebookMeetingOnly",
  MEETING_BREAKFAST: "fees.visitorPrebookMeetingBreakfast",
};

export type VisitorCheckoutResult = { url: string; error?: undefined } | { url?: undefined; error: string };

export async function createVisitorCheckout(visitorId: string, meetingOption: MeetingOption): Promise<VisitorCheckoutResult> {
  if (!isRazorpayConfigured()) return { error: "Online payment isn't available right now." };

  const content = await getContent([FEE_KEYS[meetingOption]]);
  const base = parseFee(content[FEE_KEYS[meetingOption]]);
  if (!base) return { error: "The visitor fee hasn't been set yet." };

  const visitorRow = await db.visitor.findUniqueOrThrow({ where: { id: visitorId }, select: { visitorCount: true } });
  const amountInr = visitorFeeTotals(base, visitorRow.visitorCount).total;

  // Same visitor, same amount, link still open (links last 24h) → hand back that link rather than a second one that could also be paid.
  const open = await db.visitorCheckout.findFirst({
    where: { visitorId, status: "CREATED", amountInr: new Prisma.Decimal(amountInr), createdAt: { gte: new Date(Date.now() - 23 * 60 * 60 * 1000) } },
    orderBy: { createdAt: "desc" },
    select: { linkUrl: true },
  });
  if (open) return { url: open.linkUrl };

  const visitor = await db.visitor.findUniqueOrThrow({
    where: { id: visitorId },
    select: { name: true, email: true, phone: true, chapter: { select: { name: true } } },
  });

  const id = randomUUID().replace(/-/g, "");
  const contact = visitor.phone.replace(/[^\d+]/g, "");
  const label = meetingOption === "MEETING_BREAKFAST" ? "Meeting + networking breakfast" : "Meeting only";
  const link = await razorpay<RazorpayLink>("/payment_links", {
    method: "POST",
    body: JSON.stringify({
      amount: Math.round(amountInr * 100),
      currency: "INR",
      accept_partial: false,
      reference_id: id,
      description: `BWF visitor fee — ${label} (${visitor.chapter.name}) — ${visitorFeeBreakdown(base, visitorRow.visitorCount)}`.slice(0, 2048),
      customer: {
        name: visitor.name,
        email: visitor.email,
        ...(contact.length >= 8 && contact.length <= 14 ? { contact } : {}),
      },
      notify: { sms: false, email: false },
      reminder_enable: false,
      expire_by: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
      callback_url: `${SITE_URL}/api/payments/razorpay/return`,
      callback_method: "get",
      notes: { visitorId, type: "VISITOR", visitorCount: String(visitorRow.visitorCount) },
    }),
  });

  await db.visitorCheckout.create({
    data: { id, visitorId, amountInr: new Prisma.Decimal(amountInr), linkId: link.id, linkUrl: link.short_url },
  });
  return { url: link.short_url };
}

/** Whether this Razorpay link belongs to a visitor registration. */
export async function isVisitorLink(linkId: string): Promise<boolean> {
  return Boolean(await db.visitorCheckout.findUnique({ where: { linkId }, select: { id: true } }));
}

/** Idempotent; only Razorpay's own API decides "paid". Safe from return route, webhook and cron. */
export async function finalizeVisitorCheckout(linkId: string): Promise<FinalizeOutcome> {
  const checkout = await db.visitorCheckout.findUnique({ where: { linkId } });
  if (!checkout) return "UNKNOWN";
  if (checkout.status === "PAID") return "ALREADY_PAID";

  const link = await razorpay<RazorpayLink>(`/payment_links/${encodeURIComponent(linkId)}`);
  if (link.status === "expired" || link.status === "cancelled") {
    await db.visitorCheckout.updateMany({ where: { id: checkout.id, status: "CREATED" }, data: { status: link.status.toUpperCase() } });
    return "EXPIRED";
  }
  if (link.status !== "paid") return "NOT_PAID";

  const captured = link.payments?.find((p) => p.status === "captured") ?? link.payments?.[0];
  const claimed = await db.$transaction(async (tx) => {
    const res = await tx.visitorCheckout.updateMany({
      where: { id: checkout.id, status: { not: "PAID" } },
      data: { status: "PAID", razorpayPaymentId: captured?.payment_id ?? null },
    });
    if (res.count === 0) return false;
    await tx.visitor.update({
      where: { id: checkout.visitorId },
      data: {
        paidOnlineAt: new Date(),
        paidOnlineAmountInr: new Prisma.Decimal(link.amount_paid / 100),
        razorpayPaymentId: captured?.payment_id ?? null,
      },
    });
    return true;
  });
  if (!claimed) return "ALREADY_PAID";

  await logActivity({
    action: "visitor.paid_online",
    entity: "Visitor",
    entityId: checkout.visitorId,
    metadata: { amountInr: link.amount_paid / 100, razorpayPaymentId: captured?.payment_id ?? null, linkId },
  });
  revalidatePath("/admin/visitors");
  revalidatePath(`/admin/visitors/${checkout.visitorId}`);
  return "PAID";
}

/** Visitor link first, otherwise the member flow. */
export async function finalizeAnyCheckout(linkId: string): Promise<FinalizeOutcome> {
  if (await isVisitorLink(linkId)) return finalizeVisitorCheckout(linkId);
  return finalizeRazorpayCheckout(linkId);
}

/** Cron safety net for visitors who paid (e.g. by UPI) but never came back to the site. */
export async function reconcileVisitorCheckouts(): Promise<{ checked: number; recorded: number; failed: number }> {
  if (!isRazorpayConfigured()) return { checked: 0, recorded: 0, failed: 0 };
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const open = await db.visitorCheckout.findMany({
    where: { status: "CREATED", createdAt: { gte: since } },
    select: { linkId: true },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  let recorded = 0;
  let failed = 0;
  for (const { linkId } of open) {
    try {
      if ((await finalizeVisitorCheckout(linkId)) === "PAID") recorded++;
    } catch (err) {
      failed++;
      console.error(`[razorpay] visitor reconcile ${linkId} failed`, err);
    }
  }
  return { checked: open.length, recorded, failed };
}

/** Member + visitor reconcile together — what the cron calls. */
export async function reconcileAllCheckouts() {
  const [members, visitors] = await Promise.all([reconcileRazorpayCheckouts(), reconcileVisitorCheckouts()]);
  return { ...members, visitors };
}
