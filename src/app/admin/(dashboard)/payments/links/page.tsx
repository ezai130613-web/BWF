import Link from "next/link";
import { getPaymentsScope, getUserPermissionKeys, requireAdminSession } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { formatTerm, termFor } from "@/lib/payments/membership-term";
import { istDateKey } from "@/lib/payments/coverage";
import { getContent } from "@/lib/content";
import { formatAnnualMembershipFee } from "@/lib/format";
import { packagesSummary } from "@/lib/payments/fees";
import { getMeetingPackages } from "@/lib/payments/packages";
import { SITE_URL } from "@/lib/site";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { PaymentLinkCard } from "@/components/admin/payment-link-card";
import { SpecialMembershipLinkCard } from "@/components/admin/special-membership-link-card";
import { SpecialLinksList } from "@/components/admin/special-links-list";

/**
 * Payment Links (2026-10-21) — direct links to the member portal's Payments
 * page, for sending to members outside of meeting check-in. Members sign in
 * (or are sent through login) and pay from their own account, so the link
 * itself carries nothing member-specific and is safe to broadcast.
 */
export default async function PaymentLinksPage() {
  await getPaymentsScope();
  const session = await requireAdminSession();
  const canApprove = (await getUserPermissionKeys(session.user.id)).has("payments:approve");
  const content = await getContent(["fees.annualMembership"]);
  const annual = formatAnnualMembershipFee(content["fees.annualMembership"]);

  // Special part-term membership links (2026-12-03) — Accounts / Super Admin only.
  const [specialMembers, specialLinks] = canApprove
    ? await Promise.all([
        db.member.findMany({
          where: { status: "ACTIVE" },
          select: { id: true, name: true, chapter: { select: { name: true } }, company: { select: { name: true } } },
          orderBy: { name: "asc" },
        }),
        db.razorpayCheckout.findMany({
          where: { membershipMonths: { not: null } },
          include: { member: { select: { name: true, joinedAt: true } } },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
      ])
    : [[], []];
  const creatorIds = [...new Set(specialLinks.map((l) => l.createdByUserId).filter((id): id is string => !!id))];
  const creators = creatorIds.length ? await db.user.findMany({ where: { id: { in: creatorIds } }, select: { id: true, name: true, email: true } }) : [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Payment Links</h1>
          <p className="mt-1 max-w-2xl text-sm text-neutral-600">
            Send members a direct link to pay. Members pay only here (website or app) — meeting check-in no longer takes payments. The link opens the Payments
            page in their member login; submissions arrive in Payments as Pending Approval like any other.
          </p>
        </div>
        <Link href="/admin/payments" className="text-sm text-neutral-600 underline hover:text-emerald-800">
          ← Payments
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <PaymentLinkCard
          title="Meeting payment"
          description={`Meeting fee packages — ${packagesSummary(await getMeetingPackages())}. Members pick a package and the meetings it covers are shown; each approved meeting gets a tick on their Payments page.`}
          url={`${SITE_URL}/member/payments?type=meeting`}
          defaultMessage="Dear BWF member, please pay your meeting fee using the link below. Sign in to your member account, pay via the QR/bank details shown, and upload your payment screenshot."
          qrFilename="BWF_Meeting_Payment_QR.png"
        />
        <PaymentLinkCard
          title="Annual membership (BWF subscription)"
          description={`Yearly BWF membership${annual ? ` — ${annual.base} + GST per year` : ""}.`}
          url={`${SITE_URL}/member/payments?type=membership`}
          defaultMessage="Dear BWF member, your annual BWF membership subscription is due. Please sign in using the link below, pay via the QR/bank details shown, and upload your payment screenshot."
          qrFilename="BWF_Membership_Payment_QR.png"
        />
      </div>

      {canApprove ? (
        <div className="flex flex-col gap-4">
          <SpecialMembershipLinkCard
            members={specialMembers.map((m) => ({ id: m.id, label: `${m.name} — ${m.chapter.name}${m.company?.name ? ` · ${m.company.name}` : ""}` }))}
          />
          <div>
            <h2 className="text-sm font-semibold text-neutral-900">Special membership links ({specialLinks.length})</h2>
            <div className="mt-3">
              <SpecialLinksList
                rows={specialLinks.map((l) => {
                  const by = creators.find((u) => u.id === l.createdByUserId);
                  return {
                    id: l.id,
                    member: l.member.name,
                    term: formatTerm(termFor(istDateKey(l.member.joinedAt), l.membershipYear ?? 0)),
                    months: l.membershipMonths ?? 0,
                    amountInr: Number(l.amountInr),
                    status: l.status,
                    createdAt: l.createdAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }),
                    createdBy: (by ? by.name || by.email : null) ?? "—",
                    note: l.adminNote,
                    url: l.linkUrl,
                  };
                })}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
