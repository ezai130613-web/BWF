import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { CompanyRow } from "@/components/admin/company-row";
import { CreateCompanyForm } from "@/components/admin/create-company-form";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";

export default async function CompaniesPage() {
  await requirePermission("companies:manage");

  const companies = await db.company.findMany({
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
