import { requirePermission } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { CreateCategoryForm } from "@/components/admin/create-category-form";
import { CategoryRow } from "@/components/admin/category-row";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";

export default async function CategoriesPage() {
  await requirePermission("categories:manage");

  const categories = await db.category.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { members: true } } },
  });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Categories</h1>
        </div>
        <ExportButton dataset="categories" />
      </div>

      <div className="overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Members</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Apply Form</th>
              <th className="px-4 py-3 font-medium">Open Categories</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {categories.map((category) => (
              <CategoryRow
                key={category.id}
                category={{
                  id: category.id,
                  name: category.name,
                  slug: category.slug,
                  description: category.description,
                  isActive: category.isActive,
                  showOnApplyForm: category.showOnApplyForm,
                  showInOpenCategories: category.showInOpenCategories,
                  memberCount: category._count.members,
                }}
              />
            ))}
          </tbody>
        </table>
      </div>

      <CreateCategoryForm />
    </div>
  );
}
