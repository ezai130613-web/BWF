import Link from "next/link";
import type { Prisma } from "@/generated/prisma/client";
import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { istDayEnd, istDayStart } from "@/lib/exports/access";
import {
  ADMIN_ACTOR_WHERE,
  ADMIN_USER_WHERE,
  PAYMENT_ACTIVITY_WHERE,
  isPaymentActivity,
  tintForUser,
} from "@/lib/activity-log";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";

const PAGE_SIZE = 100;

/** Plain-English names for the payment actions Accounts is most likely to look for. */
const ACTION_LABELS: Record<string, string> = {
  "payment.deleted": "Payment deleted",
  "visitor_payment.deleted": "Visitor payment deleted",
  "payment.approval_undone": "Payment approval undone (unmatched)",
  "visitor_payment.approval_undone": "Visitor payment approval undone (unmatched)",
};

function detail(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const m = metadata as Record<string, unknown>;
  const who = typeof m.member === "string" ? m.member : typeof m.visitor === "string" ? m.visitor : null;
  const amount = typeof m.amountInr === "string" ? `₹${m.amountInr}` : null;
  const reason = typeof m.reason === "string" ? `Reason: ${m.reason}` : null;
  return [who, amount, reason].filter(Boolean).join(" · ") || null;
}

type Params = {
  userId?: string;
  chapterId?: string;
  from?: string;
  to?: string;
  entity?: string;
  q?: string;
  payments?: string;
  page?: string;
};

const fieldClass = "rounded-lg border border-neutral-300 px-2 py-1.5 text-sm text-neutral-900";
const labelClass = "flex flex-col gap-1 text-xs font-medium text-neutral-600";

/**
 * Admin-panel activity only: AuditLog rows whose actor holds an admin role
 * (see ADMIN_ACTOR_WHERE). Member / mobile-app / system entries never show.
 * Each admin gets a stable colour; payment-related entries get a mild red row.
 */
export default async function ActivityLogPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requirePermission("audit_log:view");
  const params = await searchParams;

  const [adminUsers, chapters, entityRows] = await Promise.all([
    db.user.findMany({
      where: ADMIN_USER_WHERE,
      select: {
        id: true,
        name: true,
        email: true,
        roles: { select: { role: { select: { key: true, label: true } }, chapter: { select: { name: true } } } },
      },
      orderBy: { name: "asc" },
    }),
    db.chapter.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.auditLog.groupBy({ by: ["entity"], where: { AND: [ADMIN_ACTOR_WHERE, { entity: { not: null } }] } }),
  ]);
  const entities = entityRows.map((r) => r.entity).filter((e): e is string => !!e).sort();

  const userId = adminUsers.some((u) => u.id === params.userId) ? params.userId : undefined;
  const chapterId = chapters.some((c) => c.id === params.chapterId) ? params.chapterId : undefined;
  const entity = entities.includes(params.entity ?? "") ? params.entity : undefined;
  const q = params.q?.trim() || undefined;
  const paymentsOnly = params.payments === "1";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(params.from ?? "") ? params.from : undefined;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(params.to ?? "") ? params.to : undefined;
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);

  const and: Prisma.AuditLogWhereInput[] = [ADMIN_ACTOR_WHERE];
  if (userId) and.push({ userId });
  // Chapter is derived from the actor's role assignment (Chapter Admins are chapter-scoped; global admins have none).
  if (chapterId) and.push({ user: { is: { roles: { some: { chapterId } } } } });
  if (entity) and.push({ entity });
  if (q) and.push({ action: { contains: q, mode: "insensitive" } });
  if (paymentsOnly) and.push(PAYMENT_ACTIVITY_WHERE);
  if (from || to) {
    and.push({
      createdAt: { ...(from ? { gte: istDayStart(from) } : {}), ...(to ? { lte: istDayEnd(to) } : {}) },
    });
  }

  const rows = await db.auditLog.findMany({
    where: { AND: and },
    include: { user: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });
  const hasNext = rows.length > PAGE_SIZE;
  const logs = rows.slice(0, PAGE_SIZE);

  const pageHref = (target: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries({ userId, chapterId, from, to, entity, q, payments: paymentsOnly ? "1" : undefined })) {
      if (v) sp.set(k, v);
    }
    if (target > 1) sp.set("page", String(target));
    const qs = sp.toString();
    return `/admin/activity${qs ? `?${qs}` : ""}`;
  };
  const filtered = Boolean(userId || chapterId || entity || q || paymentsOnly || from || to);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Activity Log</h1>
          <p className="mt-1 text-sm text-neutral-500">Actions taken by admin-panel users only.</p>
        </div>
        <ExportButton dataset="activity-log" />
      </div>

      {/* Legend: one colour per admin (stable, derived from their id) + the payment highlight. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl border border-neutral-200/80 bg-white px-4 py-2.5 text-xs shadow-sm">
        <span className="font-medium uppercase tracking-wide text-neutral-500">Admins</span>
        {adminUsers.map((u) => {
          const tint = tintForUser(u.id);
          return (
            <Link
              key={u.id}
              href={`/admin/activity?userId=${u.id}`}
              title={u.roles.map((r) => (r.chapter ? `${r.role.label} · ${r.chapter.name}` : r.role.label)).join(", ")}
              className="inline-flex items-center gap-1.5 text-neutral-700 hover:text-neutral-900"
            >
              <span className={`h-2.5 w-2.5 rounded-full ${tint.dot}`} aria-hidden />
              {u.name}
            </Link>
          );
        })}
        {adminUsers.length === 0 ? <span className="text-neutral-400">No admin users.</span> : null}
        <span className="ml-auto inline-flex items-center gap-1.5 rounded border border-red-200 bg-red-50/60 px-2 py-0.5 text-neutral-700">
          <span className="h-2.5 w-2.5 rounded-sm bg-red-300" aria-hidden />
          Payment-related
        </span>
      </div>

      <form action="/admin/activity" method="GET" className="flex flex-wrap items-end gap-3 rounded-2xl border border-neutral-200/80 bg-white p-3 shadow-sm">
        <label className={labelClass}>
          User
          <select name="userId" defaultValue={userId ?? ""} className={fieldClass}>
            <option value="">All admins</option>
            {adminUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Chapter
          <select name="chapterId" defaultValue={chapterId ?? ""} className={fieldClass}>
            <option value="">All chapters</option>
            {chapters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Entity type
          <select name="entity" defaultValue={entity ?? ""} className={fieldClass}>
            <option value="">All</option>
            {entities.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Action contains
          <input name="q" defaultValue={q} placeholder="e.g. payment.deleted" className={`${fieldClass} w-44`} />
        </label>
        <label className={labelClass}>
          From
          <input type="date" name="from" defaultValue={from} className={fieldClass} />
        </label>
        <label className={labelClass}>
          To
          <input type="date" name="to" defaultValue={to} className={fieldClass} />
        </label>
        <label className="flex items-center gap-1.5 pb-2 text-xs font-medium text-neutral-600">
          <input type="checkbox" name="payments" value="1" defaultChecked={paymentsOnly} className="h-3.5 w-3.5 accent-emerald-700" />
          Payments only
        </label>
        <button type="submit" className="rounded-lg bg-emerald-800 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
          Apply
        </button>
        {filtered ? (
          <Link href="/admin/activity" className="pb-2 text-xs font-medium text-neutral-500 hover:text-neutral-800 hover:underline">
            Clear
          </Link>
        ) : null}
      </form>

      <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">When</th>
              <th className="px-4 py-2.5 font-medium">Who</th>
              <th className="px-4 py-2.5 font-medium">Action</th>
              <th className="px-4 py-2.5 font-medium">Entity</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => {
              const tint = log.user ? tintForUser(log.user.id) : null;
              const payment = isPaymentActivity(log.action, log.entity);
              const rule = payment ? "border-y border-red-200" : "border-b border-neutral-100";
              return (
                <tr key={log.id} className={payment ? "bg-red-50/60" : undefined}>
                  <td className={`whitespace-nowrap border-l-4 px-4 py-2 text-neutral-500 ${rule} ${tint?.border ?? "border-l-transparent"}`}>
                    {log.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                  </td>
                  <td className={`px-4 py-2 ${rule}`}>
                    {log.user && tint ? (
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tint.chip}`}>
                        <span className={`h-2 w-2 rounded-full ${tint.dot}`} aria-hidden />
                        {log.user.name}
                      </span>
                    ) : null}
                  </td>
                  <td className={`px-4 py-2 text-xs text-neutral-900 ${rule}`}>
                    {ACTION_LABELS[log.action] ? (
                      <>
                        <span className="font-medium">{ACTION_LABELS[log.action]}</span>
                        <span className="block font-mono text-[11px] text-neutral-400">{log.action}</span>
                      </>
                    ) : (
                      <span className="font-mono">{log.action}</span>
                    )}
                    {detail(log.metadata) ? <span className="block text-neutral-600">{detail(log.metadata)}</span> : null}
                  </td>
                  <td className={`px-4 py-2 text-neutral-500 ${rule}`}>
                    {log.entity ? `${log.entity}${log.entityId ? ` (${log.entityId})` : ""}` : "—"}
                  </td>
                </tr>
              );
            })}
            {logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-neutral-400">
                  {filtered ? "No admin activity matches these filters." : "No activity yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {page > 1 || hasNext ? (
        <div className="flex items-center justify-between text-xs text-neutral-500">
          <span>
            Page {page} · {PAGE_SIZE} per page
          </span>
          <span className="flex gap-3">
            {page > 1 ? (
              <Link href={pageHref(page - 1)} className="font-medium text-emerald-800 hover:underline">
                ← Newer
              </Link>
            ) : null}
            {hasNext ? (
              <Link href={pageHref(page + 1)} className="font-medium text-emerald-800 hover:underline">
                Older →
              </Link>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}
