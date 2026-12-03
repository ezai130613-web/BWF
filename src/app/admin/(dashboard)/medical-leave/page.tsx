import { db } from "@/lib/db";
import { getChapterScope } from "@/lib/auth/rbac";
import { dbDateKey, formatDateKey, istDateKey } from "@/lib/payments/dates";
import { leaveStatus, type LeaveStatus } from "@/lib/medical-leave";
import { AdminPageIcon } from "@/components/admin/page-icon";
import { MedicalLeaveForm } from "@/components/admin/medical-leave-form";
import { DeleteMedicalLeaveButton } from "@/components/admin/delete-medical-leave-button";

const STATUS_STYLE: Record<LeaveStatus, string> = {
  Active: "bg-amber-50 text-amber-800",
  Upcoming: "bg-sky-50 text-sky-800",
  Ended: "bg-neutral-100 text-neutral-500",
};

export default async function MedicalLeavePage() {
  const scope = await getChapterScope("roster:manage");
  const inScope = scope === "ALL" ? {} : { chapterId: scope };

  const [chapters, members, leaves] = await Promise.all([
    db.chapter.findMany({ where: scope === "ALL" ? {} : { id: scope }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.member.findMany({ where: { status: "ACTIVE", ...inScope }, orderBy: { name: "asc" }, select: { id: true, name: true, chapterId: true } }),
    db.medicalLeave.findMany({
      where: { member: inScope },
      include: { member: { select: { name: true, chapter: { select: { name: true } } } } },
      orderBy: [{ fromDate: "desc" }, { createdAt: "desc" }],
    }),
  ]);
  const todayKey = istDateKey(new Date());

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
        <AdminPageIcon />
        Medical Leave
      </h1>

      <div className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm">
        <h2 className="text-sm font-semibold text-neutral-900">Add medical leave</h2>
        <div className="mt-4">
          <MedicalLeaveForm chapters={chapters} members={members} />
        </div>
      </div>

      <div>
        <h2 className="text-sm font-semibold text-neutral-900">Members on medical leave ({leaves.length})</h2>
        <div className="mt-3 divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
          {leaves.length === 0 ? <p className="px-4 py-8 text-center text-sm text-neutral-400">No medical leave recorded yet.</p> : null}
          {leaves.map((l) => {
            const from = dbDateKey(l.fromDate);
            const to = dbDateKey(l.toDate);
            const status = leaveStatus(from, to, todayKey);
            return (
              <details key={l.id} className="group px-4 py-3">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 text-sm">
                  <span className="flex flex-col">
                    <span className="font-medium text-neutral-900">{l.member.name}</span>
                    <span className="text-neutral-500">
                      {l.member.chapter.name} · {formatDateKey(from)} → {formatDateKey(to)}
                    </span>
                    <span className="mt-1 text-xs text-neutral-500">
                      Roster: {l.showInRoster ? "shown" : "hidden"} · Unpaid report: {l.showInUnpaid ? "shown" : "hidden"}
                      {l.certificateUrl ? (
                        <>
                          {" · "}
                          <a href={`/api/admin/medical-leave/${l.id}/certificate`} target="_blank" rel="noopener noreferrer" className="underline hover:text-emerald-800" onClick={(e) => e.stopPropagation()}>
                            Medical certificate
                          </a>
                        </>
                      ) : null}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>{status}</span>
                    <span className="text-neutral-500 group-open:hidden">Edit →</span>
                    <span className="hidden text-neutral-500 group-open:inline">Close</span>
                  </span>
                </summary>
                <div className="mt-4 flex flex-col gap-4">
                  <MedicalLeaveForm
                    chapters={chapters}
                    members={members}
                    leave={{
                      id: l.id,
                      fromDate: from,
                      toDate: to,
                      hasCertificate: Boolean(l.certificateUrl),
                      note: l.note ?? "",
                      roster: l.showInRoster ? "show" : "hide",
                      unpaid: l.showInUnpaid ? "show" : "hide",
                    }}
                  />
                  <div>
                    <DeleteMedicalLeaveButton id={l.id} memberName={l.member.name} />
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      </div>
    </div>
  );
}
