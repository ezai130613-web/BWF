import type { Prisma } from "@/generated/prisma/client";
import { ADMIN_ROLE_KEYS } from "@/lib/auth/constants";

/**
 * Shared rules for the admin Activity Log page, its Excel export and the
 * dashboard's "Recent admin activity" widget.
 *
 * The AuditLog table also records member / mobile-app events (a member's own
 * login, payment submission, profile revision ...) under the member's User
 * row, plus system entries with no user at all. The Activity Log is for
 * admin-panel staff only, so every reader filters by the actor's roles.
 */

/** AuditLog rows whose actor holds at least one admin-panel role. System rows (no user) and member-only users are excluded. */
export const ADMIN_ACTOR_WHERE: Prisma.AuditLogWhereInput = {
  user: { is: { roles: { some: { role: { key: { in: ADMIN_ROLE_KEYS } } } } } },
};

/** Same rule for picking users out of the User table (filter dropdown / legend). */
export const ADMIN_USER_WHERE: Prisma.UserWhereInput = {
  roles: { some: { role: { key: { in: ADMIN_ROLE_KEYS } } } },
};

/**
 * Anything touching money. Matched as case-insensitive fragments of the
 * action string ("payment.deleted", "visitor_payment.approval_undone",
 * "payment_follow_up.created", "invoice.sent", "razorpay.synced",
 * "visitor.paid_online", "visitor.marked_unpaid",
 * "attendance.payment_required_on" ...) or of the entity name ("Payment",
 * "VisitorPayment"). Membership payment links and fee-term edits count too.
 */
const PAYMENT_FRAGMENTS = [
  "payment",
  "invoice",
  "razorpay",
  "refund",
  "paid",
  "membership_link",
  "membership_term",
  "membership_bulk",
  "membership.due",
];
const PAYMENT_ENTITY_FRAGMENTS = ["payment", "invoice"];

export function isPaymentActivity(action: string, entity?: string | null): boolean {
  const a = action.toLowerCase();
  const e = (entity ?? "").toLowerCase();
  return PAYMENT_FRAGMENTS.some((f) => a.includes(f)) || PAYMENT_ENTITY_FRAGMENTS.some((f) => e.includes(f));
}

/** Prisma equivalent of isPaymentActivity, for the "Payments only" filter. */
export const PAYMENT_ACTIVITY_WHERE: Prisma.AuditLogWhereInput = {
  OR: [
    ...PAYMENT_FRAGMENTS.map((f) => ({ action: { contains: f, mode: "insensitive" as const } })),
    ...PAYMENT_ENTITY_FRAGMENTS.map((f) => ({ entity: { contains: f, mode: "insensitive" as const } })),
  ],
};

export type UserTint = {
  /** Solid dot. */
  dot: string;
  /** Name chip (soft fill + text + ring). */
  chip: string;
  /** Left rule on the row. */
  border: string;
};

/**
 * Fixed palette (all Tailwind classes spelled out so the compiler keeps
 * them). Red/rose are deliberately absent — red is reserved for payment
 * rows. Chips use -50 fill with -800 text (>= 7:1 contrast).
 */
export const USER_TINTS: UserTint[] = [
  { dot: "bg-sky-500", chip: "bg-sky-50 text-sky-800 ring-sky-200", border: "border-l-sky-400" },
  { dot: "bg-violet-500", chip: "bg-violet-50 text-violet-800 ring-violet-200", border: "border-l-violet-400" },
  { dot: "bg-amber-500", chip: "bg-amber-50 text-amber-900 ring-amber-200", border: "border-l-amber-400" },
  { dot: "bg-teal-500", chip: "bg-teal-50 text-teal-800 ring-teal-200", border: "border-l-teal-400" },
  { dot: "bg-fuchsia-500", chip: "bg-fuchsia-50 text-fuchsia-800 ring-fuchsia-200", border: "border-l-fuchsia-400" },
  { dot: "bg-indigo-500", chip: "bg-indigo-50 text-indigo-800 ring-indigo-200", border: "border-l-indigo-400" },
  { dot: "bg-lime-600", chip: "bg-lime-50 text-lime-900 ring-lime-200", border: "border-l-lime-500" },
  { dot: "bg-orange-500", chip: "bg-orange-50 text-orange-900 ring-orange-200", border: "border-l-orange-400" },
  { dot: "bg-cyan-600", chip: "bg-cyan-50 text-cyan-900 ring-cyan-200", border: "border-l-cyan-500" },
  { dot: "bg-slate-500", chip: "bg-slate-100 text-slate-800 ring-slate-300", border: "border-l-slate-400" },
];

/** Deterministic (FNV-1a) user id -> palette slot: the same admin always gets the same colour. */
export function tintForUser(userId: string): UserTint {
  let h = 0x811c9dc5;
  for (let i = 0; i < userId.length; i++) {
    h ^= userId.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return USER_TINTS[h % USER_TINTS.length];
}
