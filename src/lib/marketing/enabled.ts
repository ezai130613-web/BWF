/**
 * Single kill-switch for the Marketing Admin module (2026-12-05).
 *
 * The client does not want Marketing Admin live right now, so it is hidden
 * in view AND in action. Nothing is deleted (code, tables and data stay) —
 * to bring it back, change this to `true` and redeploy. Everything below
 * keys off this one constant; it is a plain constant (no server-only
 * imports) so proxy.ts, client components and server code can all read it.
 *
 * What it gates when `false`:
 *  - sidebar items + the "Marketing" workspace choice (nav-config.ts)
 *  - the Marketing Admin role's workspace -> /admin/disabled page
 *    (auth/constants.ts, proxy.ts, dashboard layout)
 *  - every /admin/marketing/** URL (proxy.ts 404 + marketing/layout.tsx notFound())
 *  - every marketing Server Action (the "marketing:manage" permission is
 *    stripped in getUserPermissionKeys, so requirePermission() rejects it)
 *  - the "marketingVideo" upload kind (api/uploads), the Marketing sheet of
 *    "Download all data", the OpenAI script-chat helper
 *  - offering "Marketing Admin" when creating / changing a user's role
 * There are no cron jobs or API routes for marketing (nothing publishes in
 * the background); `ScheduledPost` rows were only ever records.
 */
export const MARKETING_ENABLED = false;

/** Permission key that unlocks everything under /admin/marketing. */
export const MARKETING_PERMISSION = "marketing:manage";
