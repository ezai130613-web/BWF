import { db } from "@/lib/db";
import { dbDateKey, istDateKey, keyToDbDate } from "@/lib/payments/dates";
import { isOwnStorageKey, storageKeyFromUrl } from "@/lib/storage";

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

export type LeaveWindow = { from: string; to: string };

/** Every medical-leave window (IST date keys) for the given members, whatever their roster/unpaid choices — a leave always excuses absences. */
export async function leaveWindowsByMember(memberIds: string[]): Promise<Map<string, LeaveWindow[]>> {
  const out = new Map<string, LeaveWindow[]>();
  if (memberIds.length === 0) return out;
  const leaves = await db.medicalLeave.findMany({
    where: { memberId: { in: memberIds } },
    select: { memberId: true, fromDate: true, toDate: true },
  });
  for (const l of leaves) {
    const list = out.get(l.memberId) ?? [];
    list.push({ from: dbDateKey(l.fromDate), to: dbDateKey(l.toDate) });
    out.set(l.memberId, list);
  }
  return out;
}

/** True when a meeting starting at `meetingStartsAt` falls on a day inside any of the windows (IST, inclusive). */
export function onLeaveAt(windows: LeaveWindow[] | undefined, meetingStartsAt: Date): boolean {
  if (!windows || windows.length === 0) return false;
  const key = istDateKey(meetingStartsAt);
  return windows.some((w) => leaveCovers(w.from, w.to, key));
}

/**
 * MedicalLeave.certificateUrl holds the certificate's storage KEY (not a public URL) — the file is only ever opened
 * through a short-lived signed link from /api/admin/medical-leave/[id]/certificate. A full own-bucket URL is also
 * understood (defensive), and anything else yields null.
 */
export function storedCertificateKey(value: string | null | undefined): string | null {
  if (!value) return null;
  if (isOwnStorageKey(value, "medicalCertificate")) return value;
  const key = storageKeyFromUrl(value, "medicalCertificate");
  return key && isOwnStorageKey(key, "medicalCertificate") ? key : null;
}

/** An existing leave of this member overlapping [from, to] (IST date keys, inclusive), optionally ignoring one leave id. */
export function findOverlappingLeave(memberId: string, fromKey: string, toKey: string, ignoreLeaveId?: string) {
  return db.medicalLeave.findFirst({
    where: {
      memberId,
      ...(ignoreLeaveId ? { id: { not: ignoreLeaveId } } : {}),
      fromDate: { lte: keyToDbDate(toKey) },
      toDate: { gte: keyToDbDate(fromKey) },
    },
    select: { id: true, fromDate: true, toDate: true },
  });
}
