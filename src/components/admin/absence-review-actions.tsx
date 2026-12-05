"use client";

import { useActionState, useState } from "react";
import { decideReview, type DecideState } from "@/app/admin/(dashboard)/attendance/reviews/actions";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";

const inputClass =
  "rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15";

type Kind = "courtesy" | "remove";

/**
 * Phase 39 — "Extend courtesy" / "Remove member" for one open absence review.
 * Each opens a themed dialog; a reason is required (stored on the review with
 * who decided and when, and written to the audit log). After a decision the
 * action redirects back to the reviews page (same filters), where the row
 * stays under its new status.
 */
export function AbsenceReviewActions({
  reviewId,
  memberName,
  today,
  returnQuery,
}: {
  reviewId: string;
  memberName: string;
  today: string;
  /** The page's current filter query string, so the redirect lands on the same view. */
  returnQuery: string;
}) {
  const [kind, setKind] = useState<Kind | null>(null);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setKind("courtesy")}
          className="rounded-lg bg-emerald-800 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
        >
          Extend courtesy
        </button>
        <button
          type="button"
          onClick={() => setKind("remove")}
          className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50"
        >
          Remove member
        </button>
      </div>
      <ConfirmDialog
        open={kind !== null}
        onClose={() => setKind(null)}
        title={kind === "remove" ? `Remove ${memberName}?` : `Extend courtesy to ${memberName}`}
      >
        {/* Re-mounted per open so a previous error / typed text never leaks into the next one. */}
        {kind ? <DecisionForm key={kind} kind={kind} reviewId={reviewId} today={today} returnQuery={returnQuery} onCancel={() => setKind(null)} /> : null}
      </ConfirmDialog>
    </>
  );
}

function DecisionForm({
  kind,
  reviewId,
  today,
  returnQuery,
  onCancel,
}: {
  kind: Kind;
  reviewId: string;
  today: string;
  returnQuery: string;
  onCancel: () => void;
}) {
  const [state, formAction, pending] = useActionState<DecideState | undefined, FormData>(decideReview, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="reviewId" value={reviewId} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="returnQuery" value={returnQuery} />
      {kind === "courtesy" ? (
        <>
          <p className="text-sm text-neutral-600">
            The member stays on this page under <strong className="font-semibold text-neutral-800">Extended courtesy</strong>, with your reason, your name and today&rsquo;s date recorded.
          </p>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
            Excuse absences up to
            <input type="date" name="excusedUntil" defaultValue={today} required className={`${inputClass} w-48`} />
            <span className="text-xs font-normal text-neutral-500">
              Meetings up to this date won&rsquo;t count. Pick a later date for ongoing leave (e.g. recovery after surgery).
            </span>
          </label>
        </>
      ) : (
        <p className="text-sm text-neutral-600">
          They&rsquo;ll be deactivated and signed out of the website and app, and hidden from rosters, reminders and the public site; their category slot opens up.
          Payments, attendance and activity records are kept, and an admin can restore them from Members.
        </p>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
        {kind === "courtesy" ? "Why is courtesy being extended? (required)" : "Reason for removing (required)"}
        <textarea
          name="note"
          required
          autoFocus
          minLength={5}
          rows={3}
          maxLength={1000}
          className={inputClass}
          placeholder={kind === "courtesy" ? "e.g. Medical certificate received — hospitalised until the end of the month" : "e.g. No response after the warning and several calls"}
        />
      </label>
      {state?.error ? (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-sm text-neutral-600 hover:text-neutral-900">
          Cancel
        </button>
        <button
          type="submit"
          disabled={pending}
          className={`rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-50 ${kind === "remove" ? "bg-red-700 hover:bg-red-600" : "bg-emerald-800 hover:bg-emerald-700"}`}
        >
          {pending ? "Saving…" : kind === "remove" ? "Remove member" : "Extend courtesy"}
        </button>
      </div>
    </form>
  );
}
