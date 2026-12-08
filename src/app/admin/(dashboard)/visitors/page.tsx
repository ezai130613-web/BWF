import Link from "next/link";
import { getChapterScope, getUserPermissionKeys, requireAdminSession } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";
import { VisitorPaidToggle } from "@/components/admin/visitor-paid-toggle";
import { PAYMENT_RELEVANT_STATUSES, visitorPaidWhere, visitorPaymentState } from "@/lib/visitors/payment";
import type { $Enums, Prisma } from "@/generated/prisma/client";

const STATUS_STYLES: Record<string, string> = {
  REGISTERED: "bg-blue-50 text-blue-700",
  ATTENDED: "bg-amber-50 text-amber-700",
  FOLLOW_UP_REQUIRED: "bg-amber-50 text-amber-700",
  INTERESTED_IN_MEMBERSHIP: "bg-emerald-50 text-emerald-700",
  APPLICATION_SUBMITTED: "bg-emerald-50 text-emerald-700",
  CONVERTED: "bg-emerald-50 text-emerald-700",
  NOT_INTERESTED: "bg-neutral-100 text-neutral-500",
};

const STATUS_OPTIONS = Object.keys(STATUS_STYLES);
const PAYMENT_OPTIONS = [
  { value: "", label: "All" },
  { value: "paid", label: "Paid" },
  { value: "unpaid", label: "Not paid" },
];
const filterControl = "rounded-lg border border-neutral-300 px-2 py-1.5 text-sm text-neutral-900";

export default async function VisitorsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; chapterId?: string; status?: string; payment?: string }>;
}) {
  const scope = await getChapterScope("visitors:manage");
  const filters = await searchParams;
  const session = await requireAdminSession();
  const canMarkPaid = (await getUserPermissionKeys(session.user.id)).has("payments:approve");

  const chapters = scope === "ALL" ? await db.chapter.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const chapterId = scope === "ALL" ? filters.chapterId || undefined : scope;
  const status = STATUS_OPTIONS.includes(filters.status ?? "") ? (filters.status as $Enums.VisitorStatus) : undefined;
  const payment = filters.payment === "paid" || filters.payment === "unpaid" ? filters.payment : "";
  const q = filters.q?.trim();
  const isFiltered = Boolean(q || status || payment || (scope === "ALL" && chapterId));

  const where: Prisma.VisitorWhereInput = {
    AND: [
      chapterId ? { chapterId } : {},
      status ? { status } : {},
      // "Not paid" only means something for people who registered or turned up — not for e.g. Not interested.
      payment === "paid" ? visitorPaidWhere(true) : {},
      // Chief Guests attend free, so they are never "not paid".
      payment === "unpaid" ? { ...visitorPaidWhere(false), status: { in: [...PAYMENT_RELEVANT_STATUSES] }, purposeOfVisit: { not: "CHIEF_GUEST" } } : {},
      q
        ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] }
        : {},
    ],
  };

  const visitors = await db.visitor.findMany({
    where,
    include: { category: true, chapter: true, meeting: true },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Visitors</h1>
        </div>
        <ExportButton dataset="visitors" />
      </div>

      <form method="GET" action="/admin/visitors" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
          Search
          <input name="q" defaultValue={filters.q ?? ""} placeholder="Name, email or phone…" className={filterControl} />
        </label>
        {scope === "ALL" ? (
          <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
            Chapter
            <select name="chapterId" defaultValue={chapterId ?? ""} className={filterControl}>
              <option value="">All chapters</option>
              {chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
          Status
          <select name="status" defaultValue={status ?? ""} className={filterControl}>
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
          Payment
          <select name="payment" defaultValue={payment} className={filterControl}>
            {PAYMENT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:border-neutral-400">
          Apply filters
        </button>
        {isFiltered ? (
          <Link href="/admin/visitors" className="py-1.5 text-sm text-neutral-500 underline hover:text-emerald-800">
            Clear
          </Link>
        ) : null}
        <span className="ml-auto py-1.5 text-xs text-neutral-500">{visitors.length} visitor{visitors.length === 1 ? "" : "s"}</span>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Chapter</th>
              <th className="px-4 py-3 font-medium">Registered for</th>
              <th className="px-4 py-3 font-medium">Payment</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Registered</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {visitors.map((v) => (
              <tr key={v.id}>
                <td className="px-4 py-3 text-neutral-900">
                  {v.name}
                  {v.visitorCount > 1 ? <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-800">×{v.visitorCount} people</span> : null}
                </td>
                <td className="px-4 py-3 text-neutral-600">{v.category.name}</td>
                <td className="px-4 py-3 text-neutral-600">{v.chapter.name}</td>
                <td className="px-4 py-3 text-neutral-600">
                  {v.meeting?.title ?? "—"}
                  {v.visitDate ? <span className="block text-xs text-neutral-500">{v.visitDate.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span> : null}
                </td>
                <td className="px-4 py-3 text-xs text-neutral-600">
                  <VisitorPaymentCell visitor={v} canMarkPaid={canMarkPaid} />
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[v.status]}`}>
                    {v.status.replace(/_/g, " ")}
                  </span>
                </td>
                <td className="px-4 py-3 text-neutral-500">{v.createdAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/admin/visitors/${v.id}`} className="text-sm text-neutral-500 hover:text-emerald-800">
                    View →
                  </Link>
                </td>
              </tr>
            ))}
            {visitors.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-neutral-400">
                  {isFiltered ? "No visitors match these filters." : "No visitor registrations yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

type PaymentCellVisitor = {
  id: string;
  status: string;
  purposeOfVisit: string | null;
  paidOnlineAt: Date | null;
  paidOnlineAmountInr: Prisma.Decimal | null;
  markedPaidAt: Date | null;
  paymentScreenshotUrl: string | null;
};

/** Paid / Not paid indicator (one definition: src/lib/visitors/payment.ts) plus the one-click toggle for payments:approve holders. */
function VisitorPaymentCell({ visitor, canMarkPaid }: { visitor: PaymentCellVisitor; canMarkPaid: boolean }) {
  const state = visitorPaymentState(visitor);
  const date = (d: Date) => d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
  const relevant = (PAYMENT_RELEVANT_STATUSES as readonly string[]).includes(visitor.status);

  if (state === "RAZORPAY" && visitor.paidOnlineAt) {
    return (
      <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
        Paid ₹{Number(visitor.paidOnlineAmountInr ?? 0).toLocaleString("en-IN")} (Razorpay) · {date(visitor.paidOnlineAt)}
      </span>
    );
  }
  if (state === "MANUAL" && visitor.markedPaidAt) {
    return (
      <span className="flex flex-col items-start gap-0.5">
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">Paid (marked) · {date(visitor.markedPaidAt)}</span>
        {canMarkPaid ? <VisitorPaidToggle visitorId={visitor.id} markedPaid compact /> : null}
      </span>
    );
  }
  if (visitor.purposeOfVisit === "CHIEF_GUEST") return <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600">Free · Chief Guest</span>;
  if (!relevant && state !== "SCREENSHOT") return <span className="text-neutral-400">—</span>;
  return (
    <span className="flex flex-col items-start gap-0.5">
      <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700">
        Not paid{state === "SCREENSHOT" ? " · screenshot uploaded" : ""}
      </span>
      {canMarkPaid ? <VisitorPaidToggle visitorId={visitor.id} markedPaid={false} compact /> : null}
    </span>
  );
}
