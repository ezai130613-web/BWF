import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { CompanyRow } from "@/components/admin/company-row";
import { CreateCompanyForm } from "@/components/admin/create-company-form";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";
import { ListFilterForm } from "@/components/admin/list-filter-form";

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<{ chapterId?: string; q?: string }> }) {
  await requirePermission("companies:manage");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);
  const chapters = await db.chapter.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  const chapterId = chapters.some((c) => c.id === sp.chapterId) ? sp.chapterId! : "";

  const companies = await db.company.findMany({
    // A company belongs to a chapter through its members.
    where: {
      ...(chapterId ? { members: { some: { chapterId } } } : {}),
      ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
    },
    orderBy: { name: "asc" },
    include: { _count: { select: { members: true } } },
  });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Companies</h1>
        </div>
        <ExportButton dataset="companies" />
      </div>

      <ListFilterForm
        resetHref="/admin/companies"
        fields={[
          { kind: "select", name: "chapterId", label: "Chapter (by member)", value: chapterId, allLabel: "All chapters", options: chapters.map((c) => ({ value: c.id, label: c.name })) },
          { kind: "search", name: "q", label: "Search", value: q, placeholder: "Company name" },
        ]}
      />

      <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Website</th>
              <th className="px-4 py-3 font-medium">Social links</th>
              <th className="px-4 py-3 font-medium">GST</th>
              <th className="px-4 py-3 font-medium">Members</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {companies.map((company) => (
              <CompanyRow
                key={company.id}
                company={{
                  id: company.id,
                  name: company.name,
                  website: company.website,
                  instagramUrl: company.instagramUrl,
                  linkedinUrl: company.linkedinUrl,
                  youtubeUrl: company.youtubeUrl,
                  gstNumber: company.gstNumber,
                  description: company.description,
                  logoUrl: company.logoUrl,
                  memberCount: company._count.members,
                }}
              />
            ))}
            {companies.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-neutral-400">
                  No companies yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <CreateCompanyForm />
    </div>
  );
}
