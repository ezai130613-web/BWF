import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { getContent } from "@/lib/content";
import { SITE_URL } from "@/lib/site";
import { MEMBERSHIP_GST_PERCENT } from "@/lib/format";
import { Prisma } from "@/generated/prisma/client";
import { isRazorpayConfigured, razorpay, type RazorpayLink } from "@/lib/payments/razorpay";
import { parseFee } from "@/lib/payments/fees";
import { istDateKey, loadMemberForCoverage, membershipStanding } from "@/lib/payments/coverage";
import { formatTerm, termFor, termYearAt } from "@/lib/payments/membership-term";

/**
 * Part-term membership links (2026-12-03, client request). Membership is
 * normally 12 months; for the rare member Accounts agrees a 6-month fee with,
 * an admin creates a one-off Razorpay Payment Link here with an amount THEY
 * set. This file is deliberately separate from createRazorpayCheckout() —
 * the member-facing checkout must never accept an amount from the client.
 * Only called from admin server actions gated on payments:approve.
 *
 * Paying the link records an APPROVED MEMBERSHIP Payment (membershipMonths = 6)
 * through the normal finalizeRazorpayCheckout() path (webhook / return /
 * reconcile). That marks the member's membership TERM as paid; the system does
 * not track the second half — Accounts must follow up when the 6 months end.
 */

/** Months an admin may issue a part-term link for. Add values here to offer more. */
export const PART_TERM_MONTHS = [6] as const;
export type PartTermMonths = (typeof PART_TERM_MONTHS)[number];

const MAX_AMOUNT_INR = 1_000_000;
/** An admin-sent link needs longer than a member's 24h to be paid. */
const LINK_LIFETIME_DAYS = 7;

/** Annual fee (before GST) × months/12, plus GST, rounded to whole rupees — the suggested amount (the admin may edit it). */
export function suggestPartTermAmount(annualFee: number, months: number): number {
  return Math.round(((annualFee * months) / 12) * (1 + MEMBERSHIP_GST_PERCENT / 100));
}

export type PartTermOptions = {
  memberId: string;
  name: string;
  email: string | null;
  /** The member's current term and its neighbours. */
  terms: { year: number; label: string; status: "APPROVED" | "PENDING" | null }[];
  defaultYear: number;
  /** Suggested total (incl. GST) per allowed month count; null if the annual fee isn't set. */
  suggested: Record<number, number | null>;
};

export async function getPartTermOptions(memberId: string): Promise<PartTermOptions | { error: string }> {
  const profile = await db.member.findUnique({ where: { id: memberId }, select: { name: true, email: true, status: true } });
  if (!profile || profile.status !== "ACTIVE") return { error: "Member not found." };
  const member = await loadMemberForCoverage(memberId);
  const joinedKey = istDateKey(member.joinedAt);
  const year = termYearAt(joinedKey, istDateKey(new Date()));
  const years = [year - 1, year, year + 1];
  const [content, ...statuses] = await Promise.all([
    getContent(["fees.annualMembership"]),
    ...years.map((y) => membershipStanding(memberId, y, member.membershipPaidTerms)),
  ]);
  const annual = parseFee(content["fees.annualMembership"]);
  return {
    memberId,
    name: profile.name,
    email: profile.email?.trim() || null,
    terms: years.map((y, i) => ({ year: y, label: formatTerm(termFor(joinedKey, y)), status: statuses[i] })),
    defaultYear: year,
    suggested: Object.fromEntries(PART_TERM_MONTHS.map((m) => [m, annual ? suggestPartTermAmount(annual, m) : null])),
  };
}

export type PartTermLink = {
  checkoutId: string;
  url: string;
  memberName: string;
  memberEmail: string | null;
  amountInr: number;
  months: number;
  term: string;
};

export async function createPartTermLink(input: {
  memberId: string;
  membershipYear: number;
  months: number;
  amountInr: number;
  note?: string;
  createdByUserId: string;
}): Promise<{ link: PartTermLink; error?: undefined } | { link?: undefined; error: string }> {
  if (!isRazorpayConfigured()) return { error: "Razorpay isn't configured yet (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET)." };
  if (!(PART_TERM_MONTHS as readonly number[]).includes(input.months)) return { error: "Choose a valid number of months." };
  const amount = Math.round(input.amountInr * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Enter the amount to charge." };
  if (amount > MAX_AMOUNT_INR) return { error: "That amount looks too large — check it." };

  const profile = await db.member.findUnique({ where: { id: input.memberId }, select: { name: true, email: true, phone: true, status: true } });
  if (!profile || profile.status !== "ACTIVE") return { error: "Member not found." };
  const member = await loadMemberForCoverage(input.memberId);
  const joinedKey = istDateKey(member.joinedAt);
  const thisYear = termYearAt(joinedKey, istDateKey(new Date()));
  if (!Number.isInteger(input.membershipYear) || input.membershipYear < thisYear - 1 || input.membershipYear > thisYear + 1) {
    return { error: "Select the membership term." };
  }
  if ((await membershipStanding(input.memberId, input.membershipYear, member.membershipPaidTerms)) === "APPROVED") {
    return { error: "This member already has an approved membership payment for that term." };
  }

  // An unpaid link for this member + term is still open → don't make a second one (both could be paid). Admin links stay open
  // LINK_LIFETIME_DAYS; a member's own 12-month link only 24h.
  const openFor = await db.razorpayCheckout.findMany({
    where: {
      memberId: input.memberId,
      type: "MEMBERSHIP",
      membershipYear: input.membershipYear,
      status: "CREATED",
      createdAt: { gte: new Date(Date.now() - LINK_LIFETIME_DAYS * 24 * 60 * 60 * 1000) },
    },
    select: { createdAt: true, membershipMonths: true },
  });
  const stillOpen = openFor.some((c) => Date.now() - c.createdAt.getTime() < (c.membershipMonths ? LINK_LIFETIME_DAYS * 24 : 24) * 60 * 60 * 1000);
  if (stillOpen) {
    return { error: "There is already an open payment link for this member and term. Re-send that one from “Special links” below — or wait until it expires — so they can't end up paying twice." };
  }

  const term = formatTerm(termFor(joinedKey, input.membershipYear));
  const id = randomUUID().replace(/-/g, "");
  const contact = profile.phone?.replace(/[^\d+]/g, "") ?? "";
  const description = `BWF membership — ${input.months} months (${term})`;
  const link = await razorpay<RazorpayLink>("/payment_links", {
    method: "POST",
    body: JSON.stringify({
      amount: Math.round(amount * 100),
      currency: "INR",
      accept_partial: false,
      reference_id: id,
      description: description.slice(0, 2048),
      customer: {
        name: profile.name,
        ...(profile.email ? { email: profile.email } : {}),
        ...(contact.length >= 8 && contact.length <= 14 ? { contact } : {}),
      },
      notify: { sms: false, email: false },
      reminder_enable: false,
      expire_by: Math.floor(Date.now() / 1000) + LINK_LIFETIME_DAYS * 24 * 60 * 60,
      callback_url: `${SITE_URL}/api/payments/razorpay/return`,
      callback_method: "get",
      notes: { memberId: input.memberId, type: "MEMBERSHIP", months: String(input.months) },
    }),
  });

  await db.razorpayCheckout.create({
    data: {
      id,
      memberId: input.memberId,
      type: "MEMBERSHIP",
      membershipYear: input.membershipYear,
      membershipMonths: input.months,
      createdByUserId: input.createdByUserId,
      adminNote: input.note?.trim() || null,
      meetingDates: [],
      numberOfMonths: 0,
      amountInr: new Prisma.Decimal(amount),
      linkId: link.id,
      linkUrl: link.short_url,
    },
  });

  return {
    link: {
      checkoutId: id,
      url: link.short_url,
      memberName: profile.name,
      memberEmail: profile.email?.trim() || null,
      amountInr: amount,
      months: input.months,
      term,
    },
  };
}
