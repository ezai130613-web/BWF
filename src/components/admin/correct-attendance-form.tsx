"use client";

import { useActionState, useState } from "react";
import { correctAttendance } from "@/app/admin/(dashboard)/attendance/[meetingId]/actions";

const initialState: { error?: string; success?: boolean; message?: string } = {};

/** Spec: corrections require a mandatory reason — collapsed by default so the table stays scannable. */
export function CorrectAttendanceForm({
  meetingId,
  memberId,
  currentStatus,
}: {
  meetingId: string;
  memberId: string;
  currentStatus: "PRESENT" | "ABSENT" | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(correctAttendance.bind(null, meetingId, memberId), initialState);

  if (state?.success && !open) {
    return (
      <div className="flex flex-col gap-0.5">
        <button type="button" onClick={() => setOpen(true)} className="text-left text-xs text-neutral-500 hover:text-emerald-800">
          Corrected — edit again
        </button>
        {state.message ? <span className="text-xs text-emerald-800">{state.message}</span> : null}
      </div>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs text-neutral-600 underline hover:text-emerald-800">
        Correct
      </button>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-2 rounded-md border border-neutral-200 bg-neutral-50 p-3">
      <select name="status" defaultValue={currentStatus ?? "PRESENT"} className="rounded-lg border border-neutral-300 px-2 py-1 text-xs">
        <option value="PRESENT">Present</option>
        <option value="ABSENT">Absent</option>
      </select>
      <input
        name="reason"
        required
        placeholder="Reason for correction (required)"
        className="rounded-lg border border-neutral-300 px-2 py-1 text-xs"
      />
      {state?.error ? <p className="text-xs text-red-600">{state.error}</p> : null}
      {state?.success && state.message ? <p className="text-xs text-emerald-800">Saved. {state.message}</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="rounded-lg bg-emerald-800 px-2 py-1 text-xs font-semibold text-white shadow-sm disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-neutral-500 hover:text-emerald-800">
          Cancel
        </button>
      </div>
    </form>
  );
}
