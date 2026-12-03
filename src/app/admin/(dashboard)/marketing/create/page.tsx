import { requirePermission } from "@/lib/auth/rbac";
import { CreateMarketingContentForm } from "@/components/admin/create-marketing-content-form";
import { AdminPageIcon } from "@/components/admin/page-icon";

export default async function MarketingCreatePage() {
  await requirePermission("marketing:manage");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
          <AdminPageIcon />Content Creation</h1>
      </div>

      <CreateMarketingContentForm />
    </div>
  );
}
