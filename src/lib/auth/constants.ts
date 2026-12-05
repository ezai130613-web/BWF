import { MARKETING_ENABLED } from "@/lib/marketing/enabled";

/** Roles allowed through the admin login flow — kept in one place since
 * both the OTP-request route and the NextAuth authorize() callback need it. */
export const ADMIN_ROLE_KEYS: string[] = [
  "SUPER_ADMIN",
  "CENTRAL_ADMIN",
  "CHAPTER_ADMIN",
  "ACCOUNTS",
  "WEBSITE_ADMIN",
  "MEMBERSHIP_ADMIN",
  "MARKETING_ADMIN",
];

export type AdminWorkspace = "website" | "performance" | "marketing" | "accounts";

/** Where each admin workspace lands. Marketing Admin is switched off
 * (src/lib/marketing/enabled.ts): its logins land on a "currently disabled"
 * page instead of the module. */
export const WORKSPACE_HOME: Record<AdminWorkspace, string> = {
  website: "/admin",
  performance: "/admin/app-activity",
  marketing: MARKETING_ENABLED ? "/admin/marketing" : "/admin/disabled",
  accounts: "/admin/accounts",
};

/** Roles confined to exactly one workspace (Phase 29 Accounts; 2026-10-03
 * Website/Membership/Marketing Admin). Such a login never sees the
 * workspace picker — they land straight in their workspace. */
const SINGLE_WORKSPACE_ROLES: Record<string, AdminWorkspace> = {
  ACCOUNTS: "accounts",
  WEBSITE_ADMIN: "website",
  MEMBERSHIP_ADMIN: "performance",
  MARKETING_ADMIN: "marketing",
};

/** The one workspace this login is confined to, or null for Super/Central/
 * Chapter Admin (who see everything their permissions allow). Pure role
 * check so proxy.ts can call it straight off the JWT. */
export function fixedWorkspaceFor(roles: string[]): AdminWorkspace | null {
  if (roles.some((role) => ["SUPER_ADMIN", "CENTRAL_ADMIN", "CHAPTER_ADMIN"].includes(role))) return null;
  const singles = roles.map((role) => SINGLE_WORKSPACE_ROLES[role]).filter(Boolean);
  // With Marketing switched off, prefer any other single-workspace role the
  // login also holds; a Marketing-only login stays "marketing" so it is
  // routed to the disabled page rather than treated as a full admin.
  const single = MARKETING_ENABLED ? singles[0] : (singles.find((ws) => ws !== "marketing") ?? singles[0]);
  return single ?? null;
}

export function isAccountsOnly(roles: string[]): boolean {
  return fixedWorkspaceFor(roles) === "accounts";
}

/** Roles allowed through the member login flow (brief §12) — deliberately
 * disjoint from ADMIN_ROLE_KEYS, mirroring how Chapter Admin holds no
 * blanket permission: a Member login can never authenticate into /admin,
 * and vice versa, purely because neither role list contains the other's key. */
export const MEMBER_ROLE_KEYS: string[] = ["MEMBER"];

/** OtpChallenge.purpose values (Phase 13) — the field has been a plain
 * string since Phase 2 ("room for PASSWORD_RESET etc. later"); named here
 * so call sites never spell the raw string out themselves. */
export const OTP_PURPOSE = {
  LOGIN: "LOGIN",
  PASSWORD_RESET: "PASSWORD_RESET",
  /** First-login email verification for bulk-credentialed members (2026-10-03). */
  EMAIL_VERIFY: "EMAIL_VERIFY",
} as const;
