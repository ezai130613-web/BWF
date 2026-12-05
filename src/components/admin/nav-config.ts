import {
  LayoutDashboard,
  Building2,
  Briefcase,
  Tags,
  Users,
  FileText,
  KeyRound,
  CalendarDays,
  ClipboardList,
  QrCode,
  ClipboardCheck,
  UserX,
  Send,
  UserPlus,
  ScanLine,
  UserCheck,
  Wallet,
  IndianRupee,
  Receipt,
  HandCoins,
  CreditCard,
  Trophy,
  Activity,
  CalendarRange,
  CalendarClock,
  SquarePen,
  Clock,
  ScrollText,
  Library,
  History,
  Link2,
  Globe,
  Newspaper,
  Quote,
  Award,
  CircleHelp,
  MessageSquare,
  UserCog,
  Settings,
  ShieldCheck,
  HeartPulse,
  type LucideIcon,
} from "lucide-react";
import { MARKETING_ENABLED, MARKETING_PERMISSION } from "@/lib/marketing/enabled";

/**
 * Admin sidebar items, grouped like the member portal's nav (2026-10-21).
 * Shared by the sidebar and AdminPageIcon so a page's title badge always
 * matches its nav icon.
 *
 * Phase 20 Batch 4 — each item's `workspace` tag (Website Admin vs Member
 * Performance Admin, per the two-workspace split). Only applied to
 * Super/Central Admin — Chapter Admin's nav ignores this entirely (see the
 * filter in sidebar.tsx), since their access is scoped identically across
 * both workspaces already and splitting it would hide half of what they can do.
 * Phase 29 — an item may list several workspaces (the payment pages live
 * in both Member Performance Admin and the Accounts workspace).
 */
export type Workspace = "website" | "performance" | "marketing" | "accounts";

export type AdminNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  permission: string | null;
  workspace: Workspace | Workspace[];
};

const ALL_NAV_GROUPS: { title: string; items: AdminNavItem[] }[] = [
  {
    title: "Overview",
    items: [
      { href: "/admin", label: "Dashboard", icon: LayoutDashboard, permission: null, workspace: "website" },
      { href: "/admin/marketing", label: "Dashboard", icon: LayoutDashboard, permission: "marketing:manage", workspace: "marketing" },
    ],
  },
  {
    title: "Membership",
    items: [
      { href: "/admin/members", label: "Members", icon: Users, permission: "members:manage", workspace: "website" },
      { href: "/admin/members/membership", label: "Joining Dates & Paid Years", icon: CalendarRange, permission: "members:manage", workspace: "website" },
      { href: "/admin/medical-leave", label: "Medical Leave", icon: HeartPulse, permission: "roster:manage", workspace: "performance" },
      { href: "/admin/applications", label: "Applications", icon: FileText, permission: "applications:manage", workspace: "website" },
      { href: "/admin/chapters", label: "Chapters", icon: Building2, permission: "chapters:manage", workspace: "website" },
      { href: "/admin/categories", label: "Categories", icon: Tags, permission: "categories:manage", workspace: "website" },
      { href: "/admin/companies", label: "Companies", icon: Briefcase, permission: "companies:manage", workspace: "website" },
      { href: "/admin/member-credentials", label: "Member Login Credentials", icon: KeyRound, permission: "users:manage", workspace: "website" },
    ],
  },
  {
    title: "Meetings & attendance",
    items: [
      { href: "/admin/meetings", label: "Meetings", icon: CalendarDays, permission: "meetings:manage", workspace: "website" },
      { href: "/admin/roster", label: "Roster Sheets", icon: ClipboardList, permission: "roster:manage", workspace: "performance" },
      { href: "/admin/qr-codes", label: "QR Codes", icon: QrCode, permission: "attendance:manage", workspace: "performance" },
      { href: "/admin/attendance", label: "Attendance", icon: ClipboardCheck, permission: "attendance:manage", workspace: "performance" },
      { href: "/admin/attendance/reviews", label: "Absence Reviews", icon: UserX, permission: "attendance:manage", workspace: "performance" },
      { href: "/admin/invitations", label: "Meeting Invitations", icon: Send, permission: "invitations:manage", workspace: "performance" },
    ],
  },
  {
    title: "Visitors",
    items: [
      { href: "/admin/visitors", label: "Visitors", icon: UserPlus, permission: "visitors:manage", workspace: "website" },
      { href: "/admin/visitors-qr", label: "Visitors QR", icon: ScanLine, permission: "attendance:manage", workspace: "performance" },
      { href: "/admin/visitors-attendance", label: "Visitors Attendance", icon: UserCheck, permission: "attendance:manage", workspace: "performance" },
    ],
  },
  {
    title: "Payments",
    items: [
      { href: "/admin/accounts", label: "All Payments", icon: Wallet, permission: "accounts:view", workspace: "accounts" },
      // Shown only to holders of payments:view (Accounts + Super Admin by default, 2026-10-03).
      { href: "/admin/payments", label: "Payments", icon: IndianRupee, permission: "payments:view", workspace: ["performance", "accounts"] },
      { href: "/admin/payments/members", label: "Member-wise Payments", icon: Receipt, permission: "accounts:view", workspace: "accounts" },
      // 2026-11-17 — unpaid-members summary and the Pending Points tracker (both downloadable).
      { href: "/admin/accounts/unpaid", label: "Unpaid Members", icon: UserX, permission: "accounts:view", workspace: "accounts" },
      { href: "/admin/accounts/renewals", label: "Annual Renewals", icon: CalendarClock, permission: "accounts:view", workspace: "accounts" },
      { href: "/admin/accounts/pending-items", label: "Pending Points", icon: ClipboardList, permission: "accounts:view", workspace: "accounts" },
      { href: "/admin/payments/links", label: "Payment Links", icon: Link2, permission: "payments:view", workspace: ["performance", "accounts"] },
      // 2026-11-03 — cash / bank transfer entry + the "attendance requires payment" switch.
      { href: "/admin/payments/record", label: "Record Offline Payment", icon: HandCoins, permission: "payments:approve", workspace: ["accounts", "performance"] },
      { href: "/admin/visitors-payment", label: "Visitors Payment", icon: CreditCard, permission: "payments:view", workspace: ["performance", "accounts"] },
      { href: "/admin/visitors-payment/record", label: "Record Visitor Payment", icon: HandCoins, permission: "payments:approve", workspace: ["accounts", "performance"] },
    ],
  },
  {
    title: "Member performance",
    items: [
      { href: "/admin/points-config", label: "App Points & Scoring", icon: Trophy, permission: "points_config:manage", workspace: "performance" },
      { href: "/admin/app-activity", label: "BWF App Activity", icon: Activity, permission: "app_activity:view", workspace: "performance" },
    ],
  },
  {
    title: "Marketing",
    items: [
      { href: "/admin/marketing/calendar", label: "Content Calendar", icon: CalendarRange, permission: "marketing:manage", workspace: "marketing" },
      { href: "/admin/marketing/create", label: "Content Creation", icon: SquarePen, permission: "marketing:manage", workspace: "marketing" },
      { href: "/admin/marketing/schedule", label: "Scheduling", icon: Clock, permission: "marketing:manage", workspace: "marketing" },
      { href: "/admin/marketing/scripts", label: "Script Writing", icon: ScrollText, permission: "marketing:manage", workspace: "marketing" },
      { href: "/admin/marketing/library", label: "Content Library", icon: Library, permission: "marketing:manage", workspace: "marketing" },
      { href: "/admin/marketing/history", label: "Publishing History", icon: History, permission: "marketing:manage", workspace: "marketing" },
      { href: "/admin/marketing/connected-accounts", label: "Connected Accounts", icon: Link2, permission: "marketing:manage", workspace: "marketing" },
    ],
  },
  {
    title: "Website",
    items: [
      { href: "/admin/content", label: "Website Content", icon: Globe, permission: "content:manage", workspace: "website" },
      { href: "/admin/blogs", label: "Blog", icon: Newspaper, permission: "blogs:manage", workspace: "website" },
      { href: "/admin/testimonials", label: "Testimonials", icon: Quote, permission: "testimonials:manage", workspace: "website" },
      { href: "/admin/chief-guests", label: "Chief Guests", icon: Award, permission: "chief_guests:manage", workspace: "website" },
      { href: "/admin/calendar", label: "Calendar", icon: CalendarClock, permission: "content:manage", workspace: "website" },
      { href: "/admin/faqs", label: "FAQs", icon: CircleHelp, permission: "content:manage", workspace: "website" },
      { href: "/admin/feedback", label: "Feedback", icon: MessageSquare, permission: "feedback:view", workspace: "website" },
    ],
  },
  {
    title: "Administration",
    items: [
      { href: "/admin/users", label: "Users", icon: UserCog, permission: "users:manage", workspace: "website" },
      { href: "/admin/roles", label: "Roles & Permissions", icon: ShieldCheck, permission: "roles:manage", workspace: "website" },
      { href: "/admin/settings", label: "Settings", icon: Settings, permission: "users:manage", workspace: "website" },
      { href: "/admin/activity", label: "Activity Log", icon: History, permission: "audit_log:view", workspace: "website" },
    ],
  },
];

/**
 * Marketing Admin is switched off (src/lib/marketing/enabled.ts): its nav
 * items are dropped here, which also removes the Marketing workspace from
 * availableWorkspaces() / the picker / the access editor, because those all
 * derive from this list. The items stay defined above for when it returns.
 */
function isMarketingItem(item: AdminNavItem): boolean {
  return item.workspace === "marketing" || item.href === "/admin/marketing" || item.href.startsWith("/admin/marketing/");
}

export const ADMIN_NAV_GROUPS = ALL_NAV_GROUPS.map((g) => ({
  ...g,
  items: g.items.filter((item) => MARKETING_ENABLED || !isMarketingItem(item)),
})).filter((g) => g.items.length > 0);

// Chapter Admin holds no global permissions but does get scoped access
// to Members/Meetings/Visitors within their own chapter (see
// requireChapterAccess) — show those links for them. Also decides which
// chapter-scoped Excel downloads a Chapter Admin gets (src/lib/exports).
export const CHAPTER_SCOPED_PERMISSIONS = [
  "members:manage",
  "meetings:manage",
  "visitors:manage",
  "app_activity:view",
  "roster:manage",
  "attendance:manage",
  "invitations:manage",
  "contact_requests:view",
];

export const WORKSPACE_LABELS: Record<Workspace, string> = {
  website: "Website Admin",
  performance: "Member Performance Admin",
  marketing: "Marketing Admin",
  accounts: "Accounts",
};

const ALL_ITEMS = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

/**
 * Permission keys grouped by the panel their pages live in, for the
 * per-person Access editor. A key used in several panels is listed under the
 * first; keys no nav item uses go in a trailing "other" group so saving a
 * custom set never silently drops them.
 */
export function permissionPanels(allKeys: string[]): { title: string; keys: string[] }[] {
  const seen = new Set<string>();
  const groups: { title: string; keys: string[] }[] = (["website", "performance", "marketing", "accounts"] as Workspace[]).filter((ws) => MARKETING_ENABLED || ws !== "marketing").map((ws) => {
    const keys: string[] = [];
    for (const item of ALL_ITEMS) {
      const inWs = Array.isArray(item.workspace) ? item.workspace[0] === ws : item.workspace === ws;
      if (inWs && item.permission && !seen.has(item.permission) && allKeys.includes(item.permission)) {
        seen.add(item.permission);
        keys.push(item.permission);
      }
    }
    return { title: WORKSPACE_LABELS[ws], keys };
  });
  // Hidden while Marketing Admin is off, so it doesn't surface under "Other".
  const other = allKeys.filter((k) => !seen.has(k) && (MARKETING_ENABLED || k !== MARKETING_PERMISSION));
  if (other.length) groups.push({ title: "Other", keys: other });
  return groups.filter((g) => g.keys.length);
}

/**
 * Workspaces this admin can actually work in: those with at least one nav
 * item their permissions unlock (2026-11-03 — Central Admin's panels follow
 * what Super Admin grants in Roles & Permissions, e.g. Website + Membership
 * only, instead of always offering all of them).
 */
export function availableWorkspaces(permissions: Set<string>): Workspace[] {
  const order: Workspace[] = MARKETING_ENABLED ? ["website", "performance", "marketing", "accounts"] : ["website", "performance", "accounts"];
  return order.filter((ws) =>
    ALL_ITEMS.some((item) => {
      if (item.permission === null || !permissions.has(item.permission)) return false;
      // Only an item's home (first) panel counts — the shared payment pages
      // (performance + accounts) must not open the Accounts panel on their
      // own; that takes accounts:view, as it always has.
      return (Array.isArray(item.workspace) ? item.workspace[0] : item.workspace) === ws;
    }),
  );
}

/**
 * The nav item a path belongs to — longest matching href wins, so
 * /admin/payments/members picks "Member-wise Payments", not "Payments",
 * and detail pages (/admin/members/abc) light up their list's item.
 */
export function activeNavHref(pathname: string): string | null {
  let best: string | null = null;
  for (const { href } of ALL_ITEMS) {
    const matches = href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
    if (matches && (!best || href.length > best.length)) best = href;
  }
  return best;
}

export function navItemFor(pathname: string): AdminNavItem | null {
  const href = activeNavHref(pathname);
  return href ? (ALL_ITEMS.find((i) => i.href === href) ?? null) : null;
}
