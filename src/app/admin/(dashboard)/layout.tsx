import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { availableWorkspaces } from "@/components/admin/nav-config";
import { requireAdminSession, getUserPermissionKeys } from "@/lib/auth/rbac";
import { Sidebar } from "@/components/admin/sidebar";
import { FilterMemory } from "@/components/admin/filter-memory";
import { MARKETING_ENABLED } from "@/lib/marketing/enabled";
import { fixedWorkspaceFor, type AdminWorkspace } from "@/lib/auth/constants";

const ADMIN_WORKSPACES: AdminWorkspace[] = ["website", "performance", "marketing", "accounts"];

export default async function AdminDashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdminSession();
  const permissions = await getUserPermissionKeys(session.user.id);
  const cookieStore = await cookies();
  const workspaceCookie = cookieStore.get("bwf_admin_workspace")?.value;
  // Single-workspace roles (Accounts, Website/Membership/Marketing Admin)
  // have exactly one workspace regardless of cookie.
  const fixedWorkspace = fixedWorkspaceFor(session.user.roles);
  // Marketing Admin is switched off (src/lib/marketing/enabled.ts): a
  // Marketing-only login has no workspace to show, so it goes to the static
  // "currently disabled" page (outside this layout, so no redirect loop).
  if (!MARKETING_ENABLED && fixedWorkspace === "marketing") redirect("/admin/disabled");
  const workspace: AdminWorkspace | null = fixedWorkspace
    ? fixedWorkspace
    : ADMIN_WORKSPACES.includes(workspaceCookie as AdminWorkspace)
      ? (workspaceCookie as AdminWorkspace)
      : null;
  // A remembered workspace this admin no longer has access to (Super Admin
  // changed their role's permissions) — send them back to choose again.
  if (!fixedWorkspace && workspace && !session.user.roles.includes("CHAPTER_ADMIN") && !availableWorkspaces(permissions).includes(workspace)) {
    redirect("/admin/workspace");
  }

  return (
    <div className="min-h-screen bg-[#f5f7f4] print:bg-white">
      <Sidebar
        userName={session.user.name ?? session.user.email ?? "Admin"}
        permissions={permissions}
        isChapterAdmin={session.user.roles.includes("CHAPTER_ADMIN")}
        // A stale "marketing" cookie only matters to Chapter Admin here (everyone else was redirected above).
        workspace={!MARKETING_ENABLED && workspace === "marketing" ? null : workspace}
        canSwitchWorkspace={!fixedWorkspace}
      />
      <div className="lg:pl-64 print:pl-0">
        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
          {/* Remembers/restores list-page filters (see filter-memory.tsx). */}
          <Suspense fallback={children}>
            <FilterMemory userId={session.user.id}>{children}</FilterMemory>
          </Suspense>
        </main>
      </div>
    </div>
  );
}
