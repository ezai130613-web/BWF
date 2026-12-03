"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/audit";
import { istToUtc } from "@/lib/ist";
import { istDateKey } from "@/lib/payments/dates";
import { addDaysKey, termYearAt } from "@/lib/payments/membership-term";
import { membershipEditScope } from "@/lib/members/membership-access";
import { getNumberSetting, setNumberSetting } from "@/lib/settings";
import { requireAdminSession } from "@/lib/auth/rbac";

export type BulkMembershipState = {
  error?: string;
  saved?: number;
  /** What is now stored for every member in the submitted table (paid years / joining date), so the screen can show exactly that. */
  applied?: Record<string, { paid: number[]; joined: string }>;
  /** Ticks the server did not keep, with the reason — shown to the admin instead of silently dropping them. */
  rejected?: string[];
};

/** Save every row of the bulk "Joining dates & paid years" table in one go. Only rows that changed are written. */
export async function saveMembershipBulk(_prev: BulkMembershipState | undefined, formData: FormData): Promise<BulkMembershipState> {
  const scope = await membershipEditScope();
  const session = await requireAdminSession();
  const ids = [...new Set(formData.getAll("memberId").map(String))];
  if (ids.length === 0) return { error: "Nothing to save." };

  const members = await db.member.findMany({
    where: { id: { in: ids }, ...(scope === "ALL" ? {} : { chapterId: scope }) },
    select: { id: true, name: true, joinedAt: true, membershipPaidTerms: true },
  });
  const names = new Map(members.map((m) => [m.id, m.name]));
  const todayKey = istDateKey(new Date());
  const dueDays = await getNumberSetting("membership.dueDaysBefore");

  const updates: { id: string; joinedAt?: Date; membershipPaidTerms: number[]; from: string; to: string }[] = [];
  const applied: Record<string, { paid: number[]; joined: string }> = {};
  const rejected: string[] = [];
  if (members.length < ids.length) rejected.push(`${ids.length - members.length} member(s) in the list couldn't be saved (not found, or outside your chapter).`);
  for (const m of members) {
    const rawJoined = String(formData.get(`joined_${m.id}`) ?? "");
    const oldKey = istDateKey(m.joinedAt);
    let joinedKey = oldKey;
    if (!rawJoined) {
      // A cleared date field renders no tick boxes, so nothing would be submitted for this row — saving it would wipe the
      // member's stored paid years. Leave the row exactly as it is and say so.
      rejected.push(`${names.get(m.id) ?? "A member"}: the joining date was blank, so this row was left unchanged.`);
      applied[m.id] = { paid: [...m.membershipPaidTerms].sort((a, b) => a - b), joined: oldKey };
      continue;
    }
    {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawJoined);
      if (!match) return { error: `A joining date isn't valid (${rawJoined}).` };
      const d = istToUtc(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      if (Number(match[1]) < 2000 || istDateKey(d) !== rawJoined) return { error: `A joining date isn't valid (${rawJoined}).` };
      if (rawJoined > todayKey) return { error: "A joining date can't be in the future." };
      joinedKey = rawJoined;
    }
    const firstYear = Number(joinedKey.slice(0, 4));
    const lastYear = termYearAt(joinedKey, addDaysKey(todayKey, dueDays));
    const requested = [...new Set(formData.getAll(`paid_${m.id}`).map(Number))].filter((y) => Number.isInteger(y));
    const paid = requested.filter((y) => y >= firstYear && y <= lastYear).sort((a, b) => a - b);
    const dropped = requested.filter((y) => y < firstYear || y > lastYear).sort((a, b) => a - b);
    if (dropped.length) {
      rejected.push(
        `${names.get(m.id) ?? "A member"}: ${dropped.join(", ")} not saved — only years from ${firstYear} to ${lastYear} can be marked paid for a joining date of ${joinedKey}.`,
      );
    }
    applied[m.id] = { paid, joined: joinedKey };
    const sameTerms = paid.length === m.membershipPaidTerms.length && paid.every((y, i) => y === [...m.membershipPaidTerms].sort((a, b) => a - b)[i]);
    if (joinedKey === oldKey && sameTerms) continue;
    const parts = joinedKey.split("-").map(Number);
    updates.push({
      id: m.id,
      joinedAt: joinedKey === oldKey ? undefined : istToUtc(parts[0], parts[1] - 1, parts[2]),
      membershipPaidTerms: paid,
      from: oldKey,
      to: joinedKey,
    });
  }

  await db.$transaction(updates.map((u) => db.member.update({ where: { id: u.id }, data: { ...(u.joinedAt ? { joinedAt: u.joinedAt } : {}), membershipPaidTerms: u.membershipPaidTerms } })));
  if (updates.length) {
    await logActivity({
      userId: session.user.id,
      action: "member.membership_bulk_updated",
      entity: "Member",
      metadata: { count: updates.length, memberIds: updates.map((u) => u.id) },
    });
  }
  revalidatePath("/admin/members/membership");
  revalidatePath("/admin/accounts/unpaid");
  revalidatePath("/admin/accounts/renewals");
  return { saved: updates.length, applied, rejected };
}

/** How many days before a member's year starts the annual fee falls due. */
export async function saveMembershipDueDays(_prev: { error?: string; saved?: boolean } | undefined, formData: FormData) {
  const scope = await membershipEditScope();
  if (scope !== "ALL") return { error: "Only Super Admin or Accounts can change the due date." };
  const days = Number(formData.get("days"));
  if (!Number.isInteger(days) || days < 0 || days > 365) return { error: "Enter a number of days between 0 and 365." };
  await setNumberSetting("membership.dueDaysBefore", days);
  const session = await requireAdminSession();
  await logActivity({ userId: session.user.id, action: "membership.due_days_changed", entity: "AppSetting", metadata: { days } });
  revalidatePath("/admin/members/membership");
  revalidatePath("/admin/accounts/unpaid");
  revalidatePath("/member/payments");
  return { saved: true };
}
