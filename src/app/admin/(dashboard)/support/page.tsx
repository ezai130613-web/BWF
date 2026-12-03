import type { Metadata } from "next";
import { LifeBuoy } from "lucide-react";
import { requireAdminSession } from "@/lib/auth/rbac";
import { SupportCenter } from "@/components/support/SupportCenter";

export const metadata: Metadata = { title: "Raise a Query" };

export default async function AdminSupportPage() {
  const session = await requireAdminSession();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
          <span className="mr-3 inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-emerald-800 align-middle text-gold-300 shadow-sm">
            <LifeBuoy className="h-5 w-5" aria-hidden />
          </span>
          Raise a Query
        </h1>
      </div>
      <SupportCenter who={session.user.name ?? session.user.email ?? undefined} accentClass="bg-emerald-800 text-white" />
    </div>
  );
}
