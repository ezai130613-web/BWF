import Image from "next/image";
import { requireAdminSession } from "@/lib/auth/rbac";
import { SignOutButton } from "@/components/sign-out-button";

/**
 * Where a Marketing-Admin-only login lands while the Marketing module is
 * switched off (src/lib/marketing/enabled.ts). Sits outside the (dashboard)
 * layout on purpose: that layout redirects such logins here, so rendering
 * this inside it would loop. proxy.ts never redirects away from this path.
 */
export default async function AreaDisabledPage() {
  await requireAdminSession();
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f4] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200/80 bg-white p-8 shadow-sm">
        <Image src="/images/brand/bwf-logo-512.png" alt="Builders World Forum" width={48} height={48} className="h-12 w-12" priority />
        <h1 className="mt-4 text-xl font-semibold tracking-tight text-neutral-900">This area is currently disabled</h1>
        <p className="mt-2 text-sm text-neutral-600">
          Marketing Admin is switched off at the moment, so there is nothing to open with this login. Please contact a
          Builders World Forum Super Admin if you need access to anything else.
        </p>
        <div className="mt-6">
          <SignOutButton callbackUrl="/admin/login" />
        </div>
      </div>
    </main>
  );
}
