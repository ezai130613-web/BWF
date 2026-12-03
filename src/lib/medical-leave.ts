import { db } from "@/lib/db";
import { dbDateKey, istDateKey, keyToDbDate } from "@/lib/payments/dates";

/**
 * Medical leave (2026-12-04) — the one place that decides who a leave hides.
 *
 * A leave covers the IST calendar dates fromDate..toDate inclusive (stored as
 * @db.Date). Two independent switches per leave:
 *  - showInRoster = false  → the member is left off the roster sheet of any
 *    meeting whose IST date falls inside the leave;
 *  - showInUnpaid = false  → the member is left off the Unpaid Members report
 *    (and Annual Renewals) while TODAY (IST) is inside the leave.
 * When the leave ends the member shows again automatically — nothing to undo.
 */

export type LeaveStatus = "Upcoming" | "Active" | "Ended";

/** "YYYY-MM-DD" strings compare correctly as text. */
export function leaveStatus(fromKey: string, toKey: string, todayKey: string): LeaveStatus {
  if (todayKey < fromKey) return "Upcoming";
  if (todayKey > toKey) return "Ended";
  return "Active";
}

/** True when `dateKey` (IST "YYYY-MM-DD") lies within [fromKey, toKey], both inclusive. */
export function leaveCovers(fromKey: string, toKey: string, dateKey: string): boolean {
  return fromKey <= dateKey && dateKey <= toKey;
}

type Hide = "roster" | "unpaid";

async function hiddenOn(dateKey: string, hide: Hide, memberIds?: string[]): Promise<Set<string>> {
  const day = keyToDbDate(dateKey);
  const leaves = await db.medicalLeave.findMany({
    where: {
      fromDate: { lte: day },
      toDate: { gte: day },
      ...(hide === "roster" ? { showInRoster: false } : { showInUnpaid: false }),
      ...(memberIds ? { memberId: { in: memberIds } } : {}),
    },
    select: { memberId: true },
  });
  return new Set(leaves.map((l) => l.memberId));
}

/** Members to leave off the roster sheet of a meeting starting at `meetingStartsAt`. */
export function membersHiddenFromRoster(meetingStartsAt: Date): Promise<Set<string>> {
  return hiddenOn(istDateKey(meetingStartsAt), "roster");
}

/** Members to leave off the Unpaid Members report / Annual Renewals today (IST). */
export function membersHiddenFromUnpaid(now: Date = new Date()): Promise<Set<string>> {
  return hiddenOn(istDateKey(now), "unpaid");
}

/**
 * For exports covering many saved rosters: loads every roster-hiding leave
 * once, then answers "hidden on this meeting's date?" in memory.
 */
export async function rosterHiddenResolver(): Promise<(meetingStartsAt: Date) => Set<string>> {
  const leaves = await db.medicalLeave.findMany({
    where: { showInRoster: false },
    select: { memberId: true, fromDate: true, toDate: true },
  });
  const windows = leaves.map((l) => ({ memberId: l.memberId, from: dbDateKey(l.fromDate), to: dbDateKey(l.toDate) }));
  return (meetingStartsAt) => {
    const key = istDateKey(meetingStartsAt);
    return new Set(windows.filter((w) => leaveCovers(w.from, w.to, key)).map((w) => w.memberId));
  };
}
