import { cache } from "react";
import { redirect, forbidden } from "next/navigation";
import { auth } from "@/lib/auth/config";
import { db } from "@/lib/db";
import { ADMIN_ROLE_KEYS } from "@/lib/auth/constants";
import { MARKETING_ENABLED, MARKETING_PERMISSION } from "@/lib/marketing/enabled";
import type { Session } from "next-auth";

/**
 * Access-denied checks throw via next/navigation's forbidden() (backlog
 * #14, requires experimental.authInterrupts — see next.config.ts) instead
 * of a custom ForbiddenError class. The previous approach relied on
 * src/app/admin/(dashboard)/error.tsx reading error.name/error.message to
 * show a friendly screen — works in dev, but Next redacts both on errors
 * thrown from a Server Component in production (only a generic message +
 * digest survive), so every real out-of-scope-URL visit still fell through
 * to the generic crash page. forbidden() is Next's own first-class
 * navigation interrupt (same mechanism as notFound()), so it isn't subject
 * to that redaction — see src/app/admin/(dashboard)/forbidden.tsx for the UI.
 */

/**
 * Cached per-request so repeated checks in one render don't repeat the query.
 *
 * 2026-11-03 — per-person access: a user with `customAccess` holds exactly
 * their own UserPermission rows instead of their role's. Super Admin always
 * gets their role's (complete) set, so nobody can lock a Super Admin out.
 */
export const getUserPermissionKeys = cache(async (userId: string) => {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      customAccess: true,
      roles: { select: { role: { select: { key: true } } } },
      customPermissions: { select: { permission: { select: { key: true } } } },
    },
  });
  const isSuperAdmin = user?.roles.some((r) => r.role.key === "SUPER_ADMIN") ?? false;
  let keys: Set<string>;
  if (user?.customAccess && !isSuperAdmin) {
    keys = new Set(user.customPermissions.map((p) => p.permission.key));
  } else {
    const rows = await db.rolePermission.findMany({
      where: { role: { users: { some: { userId } } } },
      select: { permission: { select: { key: true } } },
    });
    keys = new Set(rows.map((r) => r.permission.key));
  }
  // Marketing Admin is switched off (src/lib/marketing/enabled.ts): nobody
  // holds its permission, so every guard/nav check/export built on this set
  // treats it as absent. The DB grants are left untouched.
  if (!MARKETING_ENABLED) keys.delete(MARKETING_PERMISSION);
  return keys;
});

/**
 * Use in a Server Component/layout to gate an entire admin page on being
 * signed in AND holding an admin role. The role check matters as of Phase
 * 11: the same NextAuth session/JWT mechanism is now also used for member
 * logins, so "some session exists" alone is no longer sufficient — without
 * this, a signed-in Member could load any /admin page (blocked later by
 * requirePermission()/requireChapterAccess() for anything permission-gated,
 * but the plain dashboard has no such check and would otherwise render).
 */
export async function requireAdminSession() {
  const session = await auth();
  if (!session?.user || !session.user.roles.some((role) => ADMIN_ROLE_KEYS.includes(role))) {
    redirect("/admin/login");
  }
  // 2026-10-03 — admin logins issued with a temporary password must set
  // their own (and verify an email) before using the admin panel.
  if (session.user.mustActivate) redirect("/admin/activate");
  return session as Session & { user: NonNullable<Session["user"]> };
}

/**
 * Member-portal equivalent of requireAdminSession() (Phase 11, brief §12).
 * Requires the MEMBER role specifically — an admin who happens to be signed
 * in elsewhere doesn't get member-portal access just by being authenticated,
 * same as a Member holds no admin permissions.
 */
export async function requireMemberSession() {
  const session = await auth();
  if (!session?.user || !session.user.roles.includes("MEMBER")) redirect("/member/login");
  return session as Session & { user: NonNullable<Session["user"]> };
}

/** requireMemberSession() plus the Member row their login is linked to — the shape every /member/(portal) page actually needs. */
export async function requireMemberProfile() {
  const session = await requireMemberSession();
  // Temporary bulk-issued credentials: nothing in the portal (pages or
  // Server Actions) is usable until /member/activate is finished.
  if (session.user.mustActivate) redirect("/member/activate");
  const member = await db.member.findUnique({ where: { userId: session.user.id } });
  // Login exists but its Member link was removed (e.g. admin revoked
  // access) — treat as signed out rather than crashing on a null profile.
  if (!member) redirect("/member/login");
  return { session, member };
}

export async function requirePermission(permissionKey: string) {
  const session = await requireAdminSession();
  const permissions = await getUserPermissionKeys(session.user.id);
  if (!permissions.has(permissionKey)) {
    forbidden();
  }
  return session;
}

export async function requireRole(roleKeys: string[]) {
  const session = await requireAdminSession();
  if (!session.user.roles.some((role) => roleKeys.includes(role))) {
    forbidden();
  }
  return session;
}

/**
 * Brief §56 — "recent-authentication requirement for high-risk actions"
 * (permanent delete, role changes, etc.). Call after requireAdminSession()
 * for those specific actions.
 */
export function requireRecentAuth(session: Session, maxAgeMinutes = 15) {
  const authTime = session.user?.authTime ?? 0;
  if (Date.now() - authTime > maxAgeMinutes * 60 * 1000) {
    forbidden();
  }
}

/**
 * Chapter-scoped access (brief §11: "Chapter Admin can only access their
 * assigned chapter"). Unlike requirePermission(), this does NOT go through
 * RolePermission — Chapter Admin intentionally holds no global permissions
 * (see prisma/seed.ts) because their access is scoped by chapter, not by a
 * blanket grant. Returns "ALL" for Super/Central Admin (who bypass scoping
 * entirely via their global manage permission) or the specific chapterId a
 * Chapter Admin is confirmed to have access to; throws otherwise.
 */
export async function requireChapterAccess(
  chapterId: string,
  globalPermissionKey: string,
): Promise<"ALL" | string> {
  const session = await requireAdminSession();
  const permissions = await getUserPermissionKeys(session.user.id);

  if (permissions.has(globalPermissionKey)) return "ALL";

  if (session.user.roles.includes("CHAPTER_ADMIN") && session.user.chapterId === chapterId) {
    return chapterId;
  }

  forbidden();
}

/** Chapter id a Chapter Admin is scoped to, or "ALL" for Super/Central Admin — for filtering a list view rather than a single-record check. */
export async function getChapterScope(globalPermissionKey: string): Promise<"ALL" | string> {
  const session = await requireAdminSession();
  const permissions = await getUserPermissionKeys(session.user.id);

  if (permissions.has(globalPermissionKey)) return "ALL";
  if (session.user.roles.includes("CHAPTER_ADMIN") && session.user.chapterId) {
    return session.user.chapterId;
  }

  forbidden();
}

/**
 * Payment records (2026-10-03 client decisions): Accounts Department and
 * Super Admin by default; Super Admin can grant `payments:view` to any other
 * role from Roles & Permissions. Unlike getChapterScope(), a Chapter Admin
 * gets nothing without that explicit grant — and with it, only their own
 * chapter. Same return shape as getChapterScope().
 */
export async function getPaymentsScope(): Promise<"ALL" | string> {
  const session = await requirePermission("payments:view");
  const roles = session.user.roles;
  const globalRole = roles.some((r) => ["SUPER_ADMIN", "CENTRAL_ADMIN", "ACCOUNTS"].includes(r));
  if (!globalRole && roles.includes("CHAPTER_ADMIN") && session.user.chapterId) return session.user.chapterId;
  if (!globalRole) forbidden();
  return "ALL";
}
