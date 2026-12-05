import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/rbac";
import { MARKETING_ENABLED, MARKETING_PERMISSION } from "@/lib/marketing/enabled";

/** Server Action / page guard for the Marketing module: 404 while it is
 * switched off (src/lib/marketing/enabled.ts), else the normal permission check. */
export async function requireMarketing() {
  if (!MARKETING_ENABLED) notFound();
  return requirePermission(MARKETING_PERMISSION);
}
