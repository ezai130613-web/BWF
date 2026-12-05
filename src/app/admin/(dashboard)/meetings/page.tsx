import Link from "next/link";
import { getChapterScope, getUserPermissionKeys, requireAdminSession } from "@/lib/auth/rbac";
import { db } from "@/lib/db";
import { CreateMeetingForm } from "@/components/admin/create-meeting-form";
import { ReminderBadge } from "@/components/admin/reminder-badge";
import { formatIstDateTime } from "@/lib/ist";
import { reminderScheduledFor } from "@/lib/meetings/reminders";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { ExportButton } from "@/components/admin/export-button";
import { ListFilterForm } from "@/components/admin/list-filter-form";
import type { MeetingStatus } from "@/generated/prisma/client";

const STATUS_STYLES: Record<string, string> = {
  SCHEDULED: "bg-emerald-50 text-emerald-700",
  COMPLETED: "bg-neutral-100 text-neutral-500",
  CANCELLED: "bg-red-50 text-red-700",
};

export default async function MeetingsPage({
  searchParams,
}: {
  searchParams: Promise<{ chapterId?: string; deleted?: string; status?: string; q?: string }>;
}) {
  const scope = await getChapterScope("meetings:manage");
  const chapterFilter = scope === "ALL" ? {} : { chapterId: scope };
  // Roster Sheets' "+ Create a new meeting" link (src/app/admin/(dashboard)/roster/page.tsx)
  // passes ?chapterId= so the create form below starts pre-scoped to that
  // chapter instead of asking the admin to pick it again.
  const { chapterId: preselectChapterId, deleted: deletedTitle, status: rawStatus, q: rawQ } = await searchParams;
  const q = (rawQ ?? "").trim().slice(0, 100);
  const status = rawStatus && rawStatus in STATUS_STYLES ? rawStatus : "";

  const session = await requireAdminSession();
  const now = new Date();
  const permissions = await getUserPermissionKeys(session.user.id);
  const canManageChiefGuests = permissions.has("chief_guests:manage");

  const chapters = await db.chapter.findMany({ where: scope === "ALL" ? {} : { id: scope }, orderBy: { name: "asc" } });
  // ?chapterId= also preselects the create form below (Roster's "+ Create a new meeting" link),
  // so it doubles as the list's chapter filter. A Chapter Admin is always pinned to their own chapter.
  const filterChapterId = scope === "ALL" && chapters.some((c) => c.id === preselectChapterId) ? preselectChapterId! : "";
  const [meetings, chiefGuests] = await Promise.all([
    db.meeting.findMany({
      where: {
        ...chapterFilter,
        ...(filterChapterId ? { chapterId: filterChapterId } : {}),
        ...(status ? { status: status as MeetingStatus } : {}),
        ...(q ? { title: { contains: q, mode: "insensitive" } } : {}),
      },
      include: { chapter: true, _count: { select: { visitors: true } } },
      orderBy: { startsAt: "desc" },
    }),
    db.chiefGuest.findMany({
      where: scope === "ALL" ? {} : { chapterId: scope },
      select: { id: true, name: true, chapterId: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return (
    <div className="flex flex-col gap-8">
      {deletedTitle ? (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Meeting &ldquo;{deletedTitle.slice(0, 200)}&rdquo; was deleted, along with its attendance, payments and visitor check-ins.
        </p>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
            <AdminPageIcon />Meetings</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportButton dataset="meetings" />
          <Link
            href="/admin/meetings/generate"
            className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            Create Next Month&rsquo;s Meetings
          </Link>
        </div>
      </div>

      <ListFilterForm
        resetHref="/admin/meetings"
        fields={[
          ...(scope === "ALL"
            ? [{ kind: "select" as const, name: "chapterId", label: "Chapter", value: filterChapterId, allLabel: "All chapters", options: chapters.map((c) => ({ value: c.id, label: c.name })) }]
            : []),
          { kind: "select", name: "status", label: "Status", value: status, allLabel: "All statuses", options: Object.keys(STATUS_STYLES).map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() })) },
          { kind: "search", name: "q", label: "Search", value: q, placeholder: "Meeting title" },
        ]}
      />

      <div className="overflow-x-auto rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-4 py-3 font-medium">Title</th>
              <th className="px-4 py-3 font-medium">Chapter</th>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Visitors</th>
              <th className="px-4 py-3 font-medium">Member reminder</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {meetings.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 text-neutral-900">{m.title}</td>
                <td className="px-4 py-3 text-neutral-600">{m.chapter.name}</td>
                <td className="px-4 py-3 text-neutral-600">{formatIstDateTime(m.startsAt)}</td>
                <td className="px-4 py-3 text-neutral-600">{m._count.visitors}</td>
                <td className="px-4 py-3">
                  <ReminderBadge
                    enabled={m.reminderEnabled}
                    status={m.reminderStatus}
                    scheduledFor={formatIstDateTime(reminderScheduledFor(m.startsAt))}
                    meetingStatus={m.status}
                    isPast={m.startsAt < now}
                  />
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[m.status]}`}>
                    {m.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/admin/meetings/${m.id}`} className="text-sm text-neutral-500 hover:text-emerald-800">
                    Edit →
                  </Link>
                </td>
              </tr>
            ))}
            {meetings.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-neutral-400">
                  {filterChapterId || status || q ? "No meetings match these filters." : "No meetings yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <CreateMeetingForm
        chapters={chapters}
        chiefGuests={chiefGuests}
        canManageChiefGuests={canManageChiefGuests}
        defaultChapterId={filterChapterId || (preselectChapterId && chapters.some((c) => c.id === preselectChapterId) ? preselectChapterId : undefined)}
      />
    </div>
  );
}
