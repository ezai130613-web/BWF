import { CredentialsSignin } from "next-auth";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/audit";
import { ADMIN_ROLE_KEYS, MEMBER_ROLE_KEYS } from "@/lib/auth/constants";
import type { LoginResult } from "@/lib/auth/login";
import { hubConfigured, redeemHubToken, verifyHubToken } from "@/lib/auth/vayrahh-sso";

/** Carries a short reason (`invalid`, `used`, `noaccount`, `off`) back to the landing route; never shown with more detail than that. */
function reject(code: string): never {
  const e = new CredentialsSignin();
  e.code = code;
  throw e;
}

/**
 * Sign-in through the VAYRAHH hub (the NextAuth "vayrahh-hub" provider). Only an EXISTING, ACTIVE, unlocked account with an
 * admin or member role is signed in — matched by email, nobody is created — so BWF's own roles and chapter scoping still decide
 * what the person can open. Members get a standard (8-hour idle) session.
 */
export async function authorizeHubLogin(tokenInput: unknown): Promise<LoginResult> {
  if (!hubConfigured()) reject("off");
  if (typeof tokenInput !== "string") reject("invalid");
  const claims = await verifyHubToken(tokenInput);
  if (!claims) reject("invalid");
  // Always redeem (single use). hubConfigured() already refuses to run without the API key, so this can never be skipped.
  if (!(await redeemHubToken(tokenInput))) reject("used");

  const user = await db.user.findUnique({
    where: { email: claims.email.trim().toLowerCase() },
    include: { roles: { include: { role: true } } },
  });
  const roleKeys = user?.roles.map((r) => r.role.key) ?? [];
  const allowed = roleKeys.some((k) => ADMIN_ROLE_KEYS.includes(k) || MEMBER_ROLE_KEYS.includes(k));
  if (!user || user.status !== "ACTIVE" || (user.lockedUntil && user.lockedUntil > new Date()) || !allowed) reject("noaccount");

  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), failedLoginCount: 0 } });
  await logActivity({ userId: user.id, action: "user.login_success", metadata: { via: "vayrahh-hub" } });

  const chapterAdmin = user.roles.find((r) => r.role.key === "CHAPTER_ADMIN");
  return { id: user.id, email: user.email, name: user.name, roles: roleKeys, chapterId: chapterAdmin?.chapterId ?? null, sessionVersion: user.sessionVersion, longLived: false };
}
