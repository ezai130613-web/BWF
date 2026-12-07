import { db } from "@/lib/db";
import { formatIst } from "@/lib/ist";
import { istDayKey } from "@/lib/calendar/items";

/**
 * The dates a visitor can pick on /visit (2026-12-07) — the same chapter meetings the BWF calendar shows, read live from the
 * backend: real `Meeting` rows plus the calendar entries the admin team adds as kind MEETING (`CalendarEvent`, which have no
 * Meeting row). Where both exist for the same chapter on the same IST day, the Meeting row wins (it carries the registration
 * switch and the QR check-in). Cancelled / hidden / past entries and inactive chapters never appear.
 */

export type VisitDateOption = {
  /** "meeting:<id>" or "event:<id>" — what the form posts. */
  key: string;
  label: string;
  chapterId: string;
  chapterName: string;
  startsAt: Date;
  /** Null for a calendar entry that has no Meeting row. */
  meetingId: string | null;
  title: string;
  venue: string | null;
};

/** How far ahead the dropdown reaches. */
const HORIZON_DAYS = 180;

const dateLabel = (d: Date) => formatIst(d, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeLabel = (d: Date) => formatIst(d, { hour: "numeric", minute: "2-digit", hour12: true });

export async function getVisitDateOptions(): Promise<VisitDateOption[]> {
  const now = new Date();
  const to = new Date(now.getTime() + HORIZON_DAYS * 24 * 60 * 60 * 1000);
  const activeChapter = { status: "ACTIVE" as const };

  const [meetings, events] = await Promise.all([
    // Every Meeting in the window (any status) so a cancelled / registration-closed one also hides its calendar twin.
    db.meeting.findMany({
      where: { startsAt: { gt: now, lt: to }, chapter: activeChapter },
      select: { id: true, title: true, startsAt: true, venue: true, status: true, visitorRegistrationEnabled: true, chapter: { select: { id: true, name: true } } },
    }),
    db.calendarEvent.findMany({
      where: { kind: "MEETING", isPublished: true, startsAt: { gt: now, lt: to }, chapterId: { not: null }, chapter: activeChapter },
      select: { id: true, title: true, startsAt: true, location: true, chapter: { select: { id: true, name: true } } },
    }),
  ]);

  const covered = new Set(meetings.map((m) => `${m.chapter.id}|${istDayKey(m.startsAt)}`));
  const options: VisitDateOption[] = [
    ...meetings
      .filter((m) => m.status === "SCHEDULED" && m.visitorRegistrationEnabled)
      .map((m) => ({ key: `meeting:${m.id}`, chapterId: m.chapter.id, chapterName: m.chapter.name, startsAt: m.startsAt, meetingId: m.id, title: m.title, venue: m.venue })),
    ...events
      .filter((e) => e.chapter && !covered.has(`${e.chapter.id}|${istDayKey(e.startsAt)}`))
      .map((e) => ({ key: `event:${e.id}`, chapterId: e.chapter!.id, chapterName: e.chapter!.name, startsAt: e.startsAt, meetingId: null, title: e.title, venue: e.location })),
  ]
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.chapterName.localeCompare(b.chapterName))
    .map((o) => ({ ...o, label: `${dateLabel(o.startsAt)} · ${timeLabel(o.startsAt)} · ${o.chapterName}` }));

  return options;
}

/** Server-side re-check of the key the browser posted: still open, still upcoming, chapter still active. */
export async function resolveVisitDate(key: string): Promise<VisitDateOption | null> {
  return (await getVisitDateOptions()).find((o) => o.key === key) ?? null;
}
