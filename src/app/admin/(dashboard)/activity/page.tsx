import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";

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

export default async function ActivityLogPage() {
  await requirePermission("audit_log:view");

  const logs = await db.auditLog.findMany({
    include: { user: { select: { name: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Activity Log</h1>
          <p className="mt-1 text-sm text-neutral-600">Most recent 100 entries.</p>
        </div>
        <ExportButton dataset="activity-log" />
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">When</th>
              <th className="px-4 py-3 font-medium">Who</th>
              <th className="px-4 py-3 font-medium">Action</th>
              <th className="px-4 py-3 font-medium">Entity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {logs.map((log) => (
              <tr key={log.id}>
                <td className="whitespace-nowrap px-4 py-3 text-neutral-500">
                  {log.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                </td>
                <td className="px-4 py-3 text-neutral-600">{log.user?.name ?? "System"}</td>
                <td className="px-4 py-3 text-xs text-neutral-900">
                  {ACTION_LABELS[log.action] ? (
                    <>
                      <span className="font-medium">{ACTION_LABELS[log.action]}</span>
                      <span className="block font-mono text-[11px] text-neutral-400">{log.action}</span>
                      {detail(log.metadata) ? <span className="block text-neutral-600">{detail(log.metadata)}</span> : null}
                    </>
                  ) : (
                    <span className="font-mono">{log.action}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-neutral-500">
                  {log.entity ? `${log.entity}${log.entityId ? ` (${log.entityId})` : ""}` : "—"}
                </td>
              </tr>
            ))}
            {logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-neutral-400">
                  No activity yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
