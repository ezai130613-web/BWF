"use client";

import { useActionState, useState } from "react";
import { undoPaymentApproval } from "@/app/admin/(dashboard)/payments/delete-actions";

/** "Undo approval" (unmatch) for an approved payment — asks for a reason, sets it back to Pending. */
export function UndoApprovalButton({ kind, id }: { kind: "member" | "visitor"; id: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(undoPaymentApproval.bind(null, kind, id), {});

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-medium text-amber-800 underline hover:text-amber-900">
        Undo approval
      </button>
    );
  }
  return (
    <form action={formAction} className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-xs font-medium text-amber-900">
        Why is the approval being undone? (required)
        <input type="text" name="reason" required minLength={3} maxLength={300} placeholder="e.g. matched by mistake" className="rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-sm font-normal text-neutral-900" />
      </label>
      <button type="submit" disabled={pending} className="rounded-lg bg-amber-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50">
        {pending ? "Saving…" : "Undo approval"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="px-2 py-1.5 text-sm text-neutral-600 underline">
        Cancel
      </button>
      {state?.error ? <p className="w-full text-sm text-red-700">{state.error}</p> : null}
      <p className="w-full text-xs text-amber-900">The payment goes back to Pending Approval. This is recorded in the activity log.</p>
    </form>
  );
}
