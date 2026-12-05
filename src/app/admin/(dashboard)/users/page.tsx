import Link from "next/link";
import { requirePermission } from "@/lib/auth/rbac";
import { ADMIN_ROLE_KEYS } from "@/lib/auth/constants";
import { db } from "@/lib/db";
import { CreateUserForm } from "@/components/admin/create-user-form";
import { ChangeUserRoleForm } from "@/components/admin/change-user-role-form";
import { ReauthGuard } from "@/components/admin/reauth-guard";
import { toggleUserStatus } from "./actions";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";
import { ListFilterForm } from "@/components/admin/list-filter-form";
import type { Prisma } from "@/generated/prisma/client";

/** Chapter filter value for admins who belong to no chapter (Super / Central / Accounts / ...). */
const NO_CHAPTER = "none";

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ chapterId?: string; q?: string }> }) {
  const session = await requirePermission("users:manage");
  const isSuperAdmin = session.user.roles.includes("SUPER_ADMIN");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 100);

  const chapters = await db.chapter.findMany({ orderBy: { name: "asc" } });
  // An admin's chapter lives on their UserRole row (only Chapter Admins have one).
  const chapterId = sp.chapterId === NO_CHAPTER || chapters.some((c) => c.id === sp.chapterId) ? sp.chapterId! : "";
  const adminRole: Prisma.UserRoleWhereInput = { role: { key: { in: ADMIN_ROLE_KEYS } } };
  const users = await db.user.findMany({
    where: {
      roles: chapterId
        ? { some: chapterId === NO_CHAPTER ? { ...adminRole, chapterId: null } : { ...adminRole, chapterId } }
        : { some: adminRole },
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
              { username: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: { roles: { include: { role: true, chapter: true } } },
    orderBy: { createdAt: "asc" },
  });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Users</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportButton dataset="users" />
          <Link
            href="/api/admin/exports/admin-users"
            className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 shadow-sm hover:border-emerald-800 hover:text-emerald-800"
          >
            Download list (PDF)
          </Link>
        </div>
      </div>

      <ReauthGuard>
        <div className="mb-4">
          <ListFilterForm
            resetHref="/admin/users"
            fields={[
              {
                kind: "select",
                name: "chapterId",
                label: "Chapter",
                value: chapterId,
                allLabel: "All chapters",
                options: [...chapters.map((c) => ({ value: c.id, label: c.name })), { value: NO_CHAPTER, label: "Global admins (no chapter)" }],
              },
              { kind: "search", name: "q", label: "Search", value: q, placeholder: "Name, email or username" },
            ]}
          />
        </div>
        <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Access</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Last login</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {users.map((user) => {
                const primaryRole = user.roles.find((r) => ADMIN_ROLE_KEYS.includes(r.role.key)) ?? user.roles[0];
                return (
                <tr key={user.id}>
                  <td className="px-4 py-3 text-neutral-900">{user.name}</td>
                  <td className="px-4 py-3 text-neutral-600">{[user.username?.toLowerCase(), user.email].filter(Boolean).join(" · ")}</td>
                  <td className="px-4 py-3 text-neutral-600">
                    {user.id === session.user.id ? (
                      primaryRole?.role.label ?? "—"
                    ) : (
                      <ChangeUserRoleForm
                        userId={user.id}
                        currentRoleKey={primaryRole?.role.key ?? "CENTRAL_ADMIN"}
                        currentChapterId={primaryRole?.chapter?.id ?? null}
                        chapters={chapters}
                      />
                    )}
                  </td>
                  <td className="px-4 py-3 text-neutral-600">
                    {primaryRole?.role.key === "SUPER_ADMIN" ? (
                      "Full"
                    ) : (
                      <span className="flex flex-col gap-0.5">
                        <span>{user.customAccess ? "Custom" : "Role default"}</span>
                        {isSuperAdmin && user.id !== session.user.id ? (
                          <Link href={`/admin/users/${user.id}/access`} className="whitespace-nowrap text-xs font-medium text-emerald-800 hover:underline">
                            Edit access
                          </Link>
                        ) : null}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        user.status === "ACTIVE"
                          ? "rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700"
                          : "rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700"
                      }
                    >
                      {user.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-neutral-500">
                    {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "Never"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <form action={toggleUserStatus.bind(null, user.id)}>
                      <button type="submit" className="text-sm text-neutral-500 hover:text-emerald-800">
                        {user.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                      </button>
                    </form>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </ReauthGuard>

      <div>
        <h2 className="text-sm font-semibold text-neutral-900">Create admin user</h2>
        <div className="mt-3">
          <CreateUserForm chapters={chapters} />
        </div>
      </div>
    </div>
  );
}
