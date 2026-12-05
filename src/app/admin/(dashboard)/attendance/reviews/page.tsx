import Link from "next/link";
import { getChapterScope } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { formatIst, formatIstDateTime } from "@/lib/ist";
import {
  getAbsenceRuns,
  getAbsenceTrackingFrom,
  getMeetingsAwaitingManualClose,
  REVIEW_STREAK,
  WARNING_STREAK,
} from "@/lib/attendance/absences";
import { AbsenceReviewActions } from "@/components/admin/absence-review-actions";
import { AdminPageIcon } from "@/components/admin/page-icon";
import type { Prisma } from "@/generated/prisma/client";

type StatusKey = "open" | "courtesy" | "removed" | "closed" | "none";

const STATUS_FROM_DB: Record<string, StatusKey> = {
  OPEN: "open",
  COURTESY_GRANTED: "courtesy",
  MEMBER_REMOVED: "removed",
  DISMISSED: "closed",
};

const STATUS_BADGE: Record<StatusKey, { label: string; className: string }> = {
  open: { label: "Needs attention", className: "bg-red-100 text-red-700" },
  courtesy: { label: "Extended courtesy", className: "bg-emerald-100 text-emerald-800" },
  removed: { label: "Member removed", className: "bg-neutral-800 text-white" },
  closed: { label: "Closed automatically", className: "bg-neutral-100 text-neutral-600" },
  none: { label: "No review raised", className: "bg-neutral-100 text-neutral-500" },
};

/** Order of the status filter / chips. */
const FILTER_ORDER: { key: "all" | Exclude<StatusKey, "none">; label: string }[] = [
  { key: "all", label: "All" },
  { key: "open", label: "Needs attention" },
  { key: "courtesy", label: "Extended courtesy" },
  { key: "removed", label: "Removed" },
  { key: "closed", label: "Closed automatically" },
];

const CHANNEL_STYLES: Record<string, string> = {
  SENT: "text-emerald-700",
  FAILED: "text-red-700",
  SKIPPED: "text-neutral-400",
  PENDING: "text-amber-700",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROWS = 500;

function shortDate(date: Date) {
  return formatIst(date, { day: "numeric", month: "short", year: "numeric" });
}

type ReviewInfo = {
  id: string;
  status: string;
  createdAt: Date;
  decidedAt: Date | null;
  decidedByName: string | null;
  note: string | null;
  excusedUntil: Date | null;
};

type Row = {
  key: string;
  memberId: string;
  name: string;
  categoryName: string;
  chapterName: string;
  phone: string | null;
  streak: number;
  /** Missed meetings, oldest first. */
  dates: Date[];
  status: StatusKey;
  review: ReviewInfo | null;
  /** Sort key: newest missed meeting. */
  lastAt: number;
};

const memberSelect = {
  id: true,
  name: true,
  phone: true,
  chapter: { select: { name: true } },
  category: { select: { name: true } },
} satisfies Prisma.MemberSelect;

const reviewSelect = {
  id: true,
  status: true,
  memberId: true,
  streak: true,
  absentMeetingIds: true,
  createdAt: true,
  decidedAt: true,
  decisionNote: true,
  excusedUntil: true,
  decidedBy: { select: { name: true } },
} as const;

function toReviewInfo(r: {
  id: string;
  status: string;
  createdAt: Date;
  decidedAt: Date | null;
  decisionNote: string | null;
  excusedUntil: Date | null;
  decidedBy: { name: string | null } | null;
}): ReviewInfo {
  return {
    id: r.id,
    status: r.status,
    createdAt: r.createdAt,
    decidedAt: r.decidedAt,
    decidedByName: r.decidedBy?.name ?? null,
    note: r.decisionNote,
    excusedUntil: r.excusedUntil,
  };
}

function idsOf(value: unknown): string[] {
  return Array.isArray(value) ? (value as string[]) : [];
}

type Params = { decided?: string; chapterId?: string; status?: string; from?: string; to?: string; min?: string };

/**
 * Phase 39 — consecutive absences. Members with 3+ absences in a row wait
 * here for an admin decision: extend courtesy (e.g. medical approval, with a
 * required reason) or remove the member. A decided review stays on the page
 * under its status (Extended courtesy / Removed / Closed automatically), so
 * the history is always visible. Also lists the automatic 2-in-a-row
 * warnings and any meeting that ended with no check-ins (never auto-closed).
 *
 * Filters (2026-12-05): chapter, status, date range and minimum streak.
 * With no range and a minimum of 3 the list is the stored reviews. With a
 * range (or a minimum below 3) it is computed from attendance instead — runs
 * of consecutive missed meetings held inside the range — and each run is
 * labelled with the status of the review it belongs to, if one was raised.
 */
export default async function AbsenceReviewsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const scope = await getChapterScope("attendance:manage");
  const params = await searchParams;

  const chapters = await db.chapter.findMany({
    where: scope === "ALL" ? {} : { id: scope },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const chapterId = scope === "ALL" ? (chapters.some((c) => c.id === params.chapterId) ? params.chapterId : undefined) : scope;
  const statusFilter = FILTER_ORDER.some((f) => f.key === params.status) ? (params.status as (typeof FILTER_ORDER)[number]["key"]) : "all";
  let fromKey = params.from && DATE_RE.test(params.from) ? params.from : undefined;
  let toKey = params.to && DATE_RE.test(params.to) ? params.to : undefined;
  if (fromKey && toKey && fromKey > toKey) [fromKey, toKey] = [toKey, fromKey];
  const minParsed = Number.parseInt(params.min ?? "", 10);
  const minStreak = Number.isFinite(minParsed) ? Math.min(Math.max(minParsed, 1), 20) : REVIEW_STREAK;
  const computed = Boolean(fromKey || toKey) || minStreak < REVIEW_STREAK;
  const fromDate = fromKey ? new Date(`${fromKey}T00:00:00+05:30`) : undefined;
  const toDate = toKey ? new Date(`${toKey}T23:59:59.999+05:30`) : undefined;

  const memberScope: Prisma.MemberWhereInput = chapterId ? { chapterId } : {};
  const filtered = Boolean(params.chapterId || params.status || fromKey || toKey || params.min);
  const returnQuery = new URLSearchParams(
    Object.entries({ chapterId: scope === "ALL" ? chapterId : undefined, status: params.status && statusFilter !== "all" ? statusFilter : undefined, from: fromKey, to: toKey, min: params.min && minStreak !== REVIEW_STREAK ? String(minStreak) : undefined }).filter(
      (entry): entry is [string, string] => Boolean(entry[1]),
    ),
  ).toString();

  const [trackingFrom, warnings, awaitingClose] = await Promise.all([
    getAbsenceTrackingFrom(),
    db.absenceWarning.findMany({
      where: { member: memberScope, ...(fromDate || toDate ? { meeting: { startsAt: { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) } } } : {}) },
      include: { member: { include: { chapter: true } }, meeting: { select: { title: true, startsAt: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    getMeetingsAwaitingManualClose(chapterId),
  ]);

  // ---- Build the rows ----
  const rows: Row[] = [];
  if (!computed) {
    const reviews = await db.absenceReview.findMany({
      where: { member: memberScope, streak: { gte: minStreak } },
      select: { ...reviewSelect, member: { select: memberSelect } },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    });
    const meetings = await db.meeting.findMany({
      where: { id: { in: [...new Set(reviews.flatMap((r) => idsOf(r.absentMeetingIds)))] } },
      select: { id: true, startsAt: true },
    });
    const meetingDate = new Map(meetings.map((m) => [m.id, m.startsAt]));
    for (const r of reviews) {
      const dates = idsOf(r.absentMeetingIds)
        .map((id) => meetingDate.get(id))
        .filter((d): d is Date => Boolean(d))
        .sort((a, b) => a.getTime() - b.getTime());
      rows.push({
        key: r.id,
        memberId: r.memberId,
        name: r.member.name,
        categoryName: r.member.category.name,
        chapterName: r.member.chapter.name,
        phone: r.member.phone,
        streak: r.streak,
        dates,
        status: STATUS_FROM_DB[r.status] ?? "closed",
        review: toReviewInfo(r),
        lastAt: (dates[dates.length - 1] ?? r.createdAt).getTime(),
      });
    }
  } else {
    const runs = await getAbsenceRuns({ chapterIds: chapterId ? [chapterId] : undefined, from: fromDate, to: toDate, minStreak });
    const memberIds = [...new Set(runs.map((r) => r.memberId))];
    const [members, reviews] = await Promise.all([
      db.member.findMany({ where: { id: { in: memberIds } }, select: memberSelect }),
      db.absenceReview.findMany({ where: { memberId: { in: memberIds } }, select: reviewSelect, orderBy: { createdAt: "desc" } }),
    ]);
    const memberById = new Map(members.map((m) => [m.id, m]));
    for (const run of runs.slice(0, MAX_ROWS)) {
      const member = memberById.get(run.memberId);
      if (!member) continue;
      const runIds = new Set(run.meetings.map((m) => m.id));
      // The newest review (reviews are newest first) that was raised for these very meetings.
      const review = reviews.find((r) => r.memberId === run.memberId && idsOf(r.absentMeetingIds).some((id) => runIds.has(id)));
      rows.push({
        key: `${run.memberId}:${run.meetings[0].id}`,
        memberId: run.memberId,
        name: member.name,
        categoryName: member.category.name,
        chapterName: member.chapter.name,
        phone: member.phone,
        streak: run.meetings.length,
        dates: run.meetings.map((m) => m.startsAt),
        status: review ? (STATUS_FROM_DB[review.status] ?? "closed") : "none",
        review: review ? toReviewInfo(review) : null,
        lastAt: run.meetings[run.meetings.length - 1].startsAt.getTime(),
      });
    }
  }
  // Needs attention first (longest streak first), then newest.
  rows.sort((a, b) => Number(b.status === "open") - Number(a.status === "open") || (a.status === "open" ? b.streak - a.streak : 0) || b.lastAt - a.lastAt);

  const counts: Record<string, number> = { all: rows.length, open: 0, courtesy: 0, removed: 0, closed: 0 };
  for (const r of rows) if (r.status !== "none") counts[r.status]++;
  const visible = statusFilter === "all" ? rows : rows.filter((r) => r.status === statusFilter);
  const justDecided = params.decided ? rows.find((r) => r.review?.id === params.decided) : undefined;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  function chipHref(status: string) {
    const q = new URLSearchParams(returnQuery);
    if (status === "all") q.delete("status");
    else q.set("status", status);
    const text = q.toString();
    return text ? `/admin/attendance/reviews?${text}` : "/admin/attendance/reviews";
  }

  const selectClass = "rounded-lg border border-neutral-300 px-2 py-1.5 text-sm text-neutral-900";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Absence Reviews</h1>
          <p className="mt-2 text-xs text-neutral-500">
            {trackingFrom
              ? `Counting meetings from ${formatIstDateTime(trackingFrom)} IST.`
              : "Automatic absence tracking is switched off (Settings)."}
          </p>
        </div>
        <Link href="/admin/attendance" className="text-sm text-neutral-600 underline hover:text-emerald-800">
          ← Attendance
        </Link>
      </div>

      {justDecided?.review ? (
        <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-900">
          {justDecided.review.status === "MEMBER_REMOVED"
            ? `${justDecided.name} has been removed — deactivated and signed out everywhere. Restore them from Members if needed.`
            : `Courtesy extended for ${justDecided.name}${justDecided.review.excusedUntil ? ` — absences up to ${shortDate(justDecided.review.excusedUntil)} won't count` : ""}. They stay on this page under Extended courtesy.`}
        </p>
      ) : null}

      {awaitingClose.length > 0 ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
          <h2 className="text-sm font-semibold text-amber-950">Meetings with no check-ins</h2>
          <p className="mt-1 text-sm text-amber-900">
            These meetings ended without a single QR check-in, so nobody was marked absent automatically. If the meeting
            took place, mark attendance and close it by hand.
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {awaitingClose.map((m) => (
              <li key={m.id}>
                <Link href={`/admin/attendance/${m.id}`} className="font-medium text-amber-950 underline">
                  {m.title}
                </Link>{" "}
                <span className="text-amber-900">
                  · {m.chapter.name} · {shortDate(m.startsAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <section className="flex flex-col gap-3">
        <form action="/admin/attendance/reviews" method="GET" className="flex flex-wrap items-end gap-3 rounded-2xl border border-neutral-200/80 bg-white p-3 shadow-sm">
          {scope === "ALL" ? (
            <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
              Chapter
              <select name="chapterId" defaultValue={chapterId ?? ""} className={selectClass}>
                <option value="">All chapters</option>
                {chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
            Status
            <select name="status" defaultValue={statusFilter} className={selectClass}>
              {FILTER_ORDER.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                  {` (${counts[f.key]})`}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
            Meetings from
            <input type="date" name="from" defaultValue={fromKey ?? ""} className={selectClass} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
            to
            <input type="date" name="to" defaultValue={toKey ?? ""} className={selectClass} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
            Missed in a row (min)
            <select name="min" defaultValue={String(minStreak)} className={selectClass}>
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n}+
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="rounded-lg bg-emerald-800 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
            Apply
          </button>
          {filtered ? (
            <Link href="/admin/attendance/reviews" className="py-1.5 text-sm text-neutral-600 underline hover:text-emerald-800">
              Reset
            </Link>
          ) : null}
        </form>

        <nav aria-label="Status" className="flex flex-wrap items-center gap-1.5 text-xs">
          {FILTER_ORDER.map((f) => {
            const active = statusFilter === f.key;
            return (
              <Link
                key={f.key}
                href={chipHref(f.key)}
                aria-current={active ? "page" : undefined}
                className={`rounded-full border px-3 py-1 font-medium ${
                  active
                    ? "border-emerald-800 bg-emerald-800 text-white"
                    : f.key === "open" && counts.open > 0
                      ? "border-red-200 bg-red-50 text-red-700 hover:border-red-300"
                      : "border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300"
                }`}
              >
                {f.label} · {counts[f.key]}
              </Link>
            );
          })}
        </nav>

        {computed ? (
          <p className="text-xs text-neutral-500">
            Showing runs of {minStreak}+ consecutive missed meetings
            {fromKey || toKey ? ` among meetings held ${fromKey ? `from ${shortDate(new Date(`${fromKey}T12:00:00+05:30`))} ` : ""}${toKey ? `to ${shortDate(new Date(`${toKey}T12:00:00+05:30`))}` : ""}` : ""}
            {" "}— worked out from attendance, so a member can appear more than once. Each run shows the review raised for it, if any.
          </p>
        ) : null}

        {visible.length === 0 ? (
          <p className="rounded-2xl border border-neutral-200/80 bg-white p-5 text-center text-sm text-neutral-400 shadow-sm">
            {rows.length === 0
              ? computed
                ? "No members matched these filters."
                : `No members with ${REVIEW_STREAK} absences in a row.`
              : "Nothing under this status."}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {visible.map((r) => (
              <ReviewRow key={r.key} row={r} today={today} returnQuery={returnQuery} />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-neutral-900">Automatic warnings sent ({WARNING_STREAK} in a row)</h2>
        <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Member</th>
                <th className="px-4 py-2.5 font-medium">Chapter</th>
                <th className="px-4 py-2.5 font-medium">After meeting</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
                <th className="px-4 py-2.5 font-medium">WhatsApp</th>
                <th className="px-4 py-2.5 font-medium">Sent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {warnings.map((w) => (
                <tr key={w.id}>
                  <td className="px-4 py-2.5 text-neutral-900">{w.member.name}</td>
                  <td className="px-4 py-2.5 text-neutral-600">{w.member.chapter.name}</td>
                  <td className="px-4 py-2.5 text-neutral-600">{shortDate(w.meeting.startsAt)}</td>
                  <td className={`px-4 py-2.5 ${CHANNEL_STYLES[w.emailStatus] ?? ""}`} title={w.emailError ?? undefined}>
                    {w.emailStatus.toLowerCase()}
                  </td>
                  <td className={`px-4 py-2.5 ${CHANNEL_STYLES[w.whatsappStatus] ?? ""}`} title={w.whatsappError ?? undefined}>
                    {w.whatsappStatus.toLowerCase()}
                    {w.whatsappStatus === "SKIPPED" && w.whatsappError ? <span className="text-neutral-400"> — {w.whatsappError}</span> : null}
                  </td>
                  <td className="px-4 py-2.5 text-neutral-500">{formatIstDateTime(w.createdAt)}</td>
                </tr>
              ))}
              {warnings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-5 text-center text-neutral-400">
                    No warnings sent{filtered ? " for these filters" : " yet"}.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function ReviewRow({ row: r, today, returnQuery }: { row: Row; today: string; returnQuery: string }) {
  const badge = STATUS_BADGE[r.status];
  const crossed = r.streak >= REVIEW_STREAK;
  const open = r.status === "open";
  const review = r.review;
  return (
    <article
      className={`flex flex-col gap-3 rounded-xl border p-4 shadow-sm lg:flex-row lg:items-start lg:justify-between ${
        open ? "border-red-300 bg-red-50/60" : "border-neutral-200/80 bg-white"
      } ${crossed ? "border-l-4 border-l-red-500" : ""}`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="font-semibold text-neutral-900">
            <Link href={`/admin/members/${r.memberId}`} className="hover:underline">
              {r.name}
            </Link>
          </h3>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
              crossed ? "bg-red-600 text-white" : r.streak >= WARNING_STREAK ? "bg-amber-100 text-amber-800" : "bg-neutral-100 text-neutral-600"
            }`}
          >
            {r.streak} missed in a row
          </span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>{badge.label}</span>
        </div>
        <p className="text-sm text-neutral-600">
          {r.categoryName} · {r.chapterName}
          {r.phone ? ` · ${r.phone}` : ""}
        </p>
        <p className={`mt-1 text-sm ${crossed ? "font-medium text-red-700" : "text-neutral-700"}`}>
          Missed: {r.dates.length > 0 ? r.dates.map(shortDate).join(", ") : "—"}
        </p>
        {review && open ? <p className="mt-0.5 text-xs text-neutral-500">Flagged {formatIstDateTime(review.createdAt)} IST</p> : null}
        {review && !open ? (
          <div className="mt-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-700">
            {r.status === "courtesy" && review.excusedUntil ? (
              <p className="text-xs font-medium text-emerald-800">Absences up to {shortDate(review.excusedUntil)} don&rsquo;t count</p>
            ) : null}
            <p>
              <span className="text-neutral-500">{r.status === "courtesy" ? "Reason: " : r.status === "removed" ? "Removed because: " : "Note: "}</span>
              {review.note ?? "—"}
            </p>
            <p className="mt-0.5 text-xs text-neutral-500">
              {r.status === "courtesy" ? "Extended by " : r.status === "removed" ? "Removed by " : "Closed by "}
              {review.decidedByName ?? (r.status === "closed" ? "System" : "—")}
              {review.decidedAt ? ` · ${formatIstDateTime(review.decidedAt)} IST` : ""}
            </p>
          </div>
        ) : null}
      </div>
      {open && review ? (
        <div className="lg:flex-shrink-0">
          <AbsenceReviewActions reviewId={review.id} memberName={r.name} today={today} returnQuery={returnQuery} />
        </div>
      ) : null}
    </article>
  );
}
