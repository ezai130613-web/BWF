import Link from "next/link";
import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";
import { ListFilterForm } from "@/components/admin/list-filter-form";
import type { ApplicationStatus, Prisma } from "@/generated/prisma/client";

const STATUS_STYLES: Record<string, string> = {
  NEW: "bg-blue-50 text-blue-700",
  UNDER_REVIEW: "bg-amber-50 text-amber-700",
  CONTACTED: "bg-amber-50 text-amber-700",
  MEETING_SCHEDULED: "bg-amber-50 text-amber-700",
  APPROVED_IN_PRINCIPLE: "bg-emerald-50 text-emerald-700",
  WAITING_FOR_PAYMENT: "bg-amber-50 text-amber-700",
  PAID: "bg-emerald-50 text-emerald-700",
  REJECTED: "bg-red-50 text-red-700",
  WAITLISTED: "bg-neutral-100 text-neutral-600",
};

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ chapterId?: string; status?: string; q?: string }>;
}) {
  await requirePermission("applications:manage");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const chapters = await db.chapter.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const chapterId = chapters.some((c) => c.id === sp.chapterId) ? sp.chapterId! : "";
  const status = sp.status && sp.status in STATUS_STYLES ? sp.status : "";

  const where: Prisma.MembershipApplicationWhereInput = {
    ...(chapterId ? { chapterId } : {}),
    ...(status ? { status: status as ApplicationStatus } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { companyName: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } },
          ],
        }
      : {}),
  };
  const applications = await db.membershipApplication.findMany({
    where,
    include: { category: true, chapter: true },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Membership Applications</h1>
        </div>
        <ExportButton dataset="applications" />
      </div>

      <ListFilterForm
        resetHref="/admin/applications"
        fields={[
          { kind: "select", name: "chapterId", label: "Chapter", value: chapterId, allLabel: "All chapters", options: chapters.map((c) => ({ value: c.id, label: c.name })) },
          { kind: "select", name: "status", label: "Status", value: status, allLabel: "All statuses", options: Object.keys(STATUS_STYLES).map((s) => ({ value: s, label: s.replace(/_/g, " ") })) },
          { kind: "search", name: "q", label: "Search", value: q, placeholder: "Name, company, email or phone" },
        ]}
      />

      <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Chapter</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Submitted</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {applications.map((app) => (
              <tr key={app.id}>
                <td className="px-4 py-3 text-neutral-900">{app.name}</td>
                <td className="px-4 py-3 text-neutral-600">{app.category.name}</td>
                <td className="px-4 py-3 text-neutral-600">{app.chapter?.name ?? "—"}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[app.status]}`}>
                    {app.status.replace(/_/g, " ")}
                  </span>
                </td>
                <td className="px-4 py-3 text-neutral-500">{app.createdAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/admin/applications/${app.id}`} className="text-sm text-neutral-500 hover:text-emerald-800">
                    View →
                  </Link>
                </td>
              </tr>
            ))}
            {applications.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-neutral-400">
                  {chapterId || status || q ? "No applications match these filters." : "No applications yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
