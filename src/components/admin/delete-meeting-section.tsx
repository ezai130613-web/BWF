"use client";

import { useState, useTransition } from "react";
import { deleteMeeting } from "@/app/admin/(dashboard)/meetings/actions";
import type { MeetingDeletionSummary } from "@/app/admin/(dashboard)/meetings/deletion";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** Danger zone at the bottom of the meeting page: counts of what goes, then a type-DELETE confirmation. */
export function DeleteMeetingSection({
  meetingId,
  meetingTitle,
  summary,
  canDeletePayments,
}: {
  meetingId: string;
  meetingTitle: string;
  summary: MeetingDeletionSummary;
  /** The signed-in admin holds payments:approve (needed when real payment records are attached). */
  canDeletePayments: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const removed: string[] = [
    summary.attendances ? `${summary.attendances} member attendance record${summary.attendances === 1 ? "" : "s"}` : "",
    summary.memberPayments ? `${summary.memberPayments} member payment${summary.memberPayments === 1 ? "" : "s"} recorded at this meeting` : "",
    summary.invoices ? `${summary.invoices} invoice${summary.invoices === 1 ? "" : "s"} (voided — the numbers stay on record)` : "",
    summary.visitorAttendances ? `${summary.visitorAttendances} visitor check-in${summary.visitorAttendances === 1 ? "" : "s"}` : "",
    summary.visitorPayments ? `${summary.visitorPayments} visitor payment${summary.visitorPayments === 1 ? "" : "s"}` : "",
    summary.hasRoster ? "its roster sheet" : "",
    summary.hasInvitation ? "its invitation" : "",
    summary.reminderLogs ? `${summary.reminderLogs} reminder log entr${summary.reminderLogs === 1 ? "y" : "ies"}` : "",
    summary.absenceWarnings ? `${summary.absenceWarnings} absence warning${summary.absenceWarnings === 1 ? "" : "s"}` : "",
  ].filter(Boolean);

  const [monthYear, monthNo] = summary.monthKey.split("-").map(Number);
  const monthLabel = new Date(Date.UTC(monthYear, monthNo - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  const blockedByCoverage = summary.crossCoveringPayments > 0;
  const blockedByPermission = summary.needsPaymentsPermission && !canDeletePayments;
  const blocked = blockedByCoverage || blockedByPermission;

  function close() {
    setOpen(false);
    setTyped("");
    setError(null);
  }

  function confirmDelete() {
    setError(null);
    startTransition(async () => {
      // On success the action redirects to the meetings list; it only returns when something went wrong.
      const result = await deleteMeeting(meetingId, typed, summary.fingerprint);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div className="rounded-2xl border border-red-200 bg-red-50/40 p-6">
      <h2 className="text-sm font-semibold text-red-900">Delete this meeting</h2>
      <p className="mt-1 text-sm text-red-900/80">For sample or test meetings. This removes the meeting everywhere, including Payments and Accounts.</p>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
      >
        Delete meeting…
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-meeting-title">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 id="delete-meeting-title" className="text-lg font-semibold text-neutral-900">
              Are you sure you want to delete this meeting?
            </h3>
            <p className="mt-1 text-sm text-neutral-600">
              &ldquo;{meetingTitle}&rdquo; — this also removes its attendance, payments and visitor records and cannot be undone.
            </p>

            <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm">
              <p className="font-medium text-neutral-900">This will permanently delete:</p>
              {removed.length ? (
                <ul className="mt-1 list-disc pl-5 text-neutral-700">
                  {removed.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-neutral-600">Just the meeting itself — nothing else is attached to it.</p>
              )}
              {summary.keptOnlineVisitors || summary.keptFeedback ? (
                <p className="mt-2 text-xs text-neutral-500">
                  Kept (only unlinked from the meeting):
                  {summary.keptOnlineVisitors ? ` ${summary.keptOnlineVisitors} online visitor registration${summary.keptOnlineVisitors === 1 ? "" : "s"}` : ""}
                  {summary.keptOnlineVisitors && summary.keptFeedback ? "," : ""}
                  {summary.keptFeedback ? ` ${summary.keptFeedback} feedback entr${summary.keptFeedback === 1 ? "y" : "ies"}` : ""}.
                </p>
              ) : null}
            </div>

            {blockedByCoverage ? (
              <p className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
                Can&rsquo;t delete: {summary.crossCoveringPayments} payment{summary.crossCoveringPayments === 1 ? "" : "s"} recorded at this meeting also cover other meeting dates, so
                deleting it would remove that paid coverage. Review {summary.crossCoveringPayments === 1 ? "it" : "them"} on the Payments pages first, or cancel this meeting instead.
              </p>
            ) : null}
            {blockedByPermission && !blockedByCoverage ? (
              <p className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
                Can&rsquo;t delete: payment records are attached (approved, invoiced, entered by Accounts, or visitor payments) and deleting them needs the Payments approval permission. Ask
                Accounts or a Super Admin, or handle those payments on the Payments pages first.
              </p>
            ) : null}
            {summary.datePayments > 0 ? (
              <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {summary.datePayments} payment{summary.datePayments === 1 ? "" : "s"} (made from the member portal, by Accounts or via Razorpay) cover this meeting&rsquo;s date but aren&rsquo;t
                tied to the meeting itself, so {summary.datePayments === 1 ? "it stays" : "they stay"} in Payments and Accounts.
              </p>
            ) : null}
            {summary.onlyMeetingInMonth ? (
              <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                This is the only meeting listed for {monthLabel}. Without it, that month falls back to the chapter&rsquo;s regular schedule, so the usual meeting dates for {monthLabel} will
                show as payable again. To just drop this date, <strong>cancel the meeting instead</strong> of deleting it.
              </p>
            ) : null}
            {summary.approvedMemberPayments > 0 && !blocked ? (
              <p className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
                Warning: {summary.approvedMemberPayments} approved payment{summary.approvedMemberPayments === 1 ? "" : "s"} totalling{" "}
                {money.format(summary.approvedMemberPaymentsInr)} {summary.approvedMemberPayments === 1 ? "is" : "are"} linked to this meeting and will be deleted. Don&rsquo;t continue if
                real money was received.
              </p>
            ) : null}

            <label className="mt-4 flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
              Type <span className="font-mono font-semibold">DELETE</span> to confirm
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                autoFocus
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-red-600 focus:outline-none"
              />
            </label>
            {error ? <p className="mt-2 text-sm text-red-700">{error}</p> : null}

            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={close} disabled={pending} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={typed !== "DELETE" || pending || blocked}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {pending ? "Deleting…" : "Delete meeting"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
