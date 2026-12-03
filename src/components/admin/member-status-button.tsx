"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateMemberStatus } from "@/app/admin/(dashboard)/members/actions";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";

/**
 * Deactivate / Reactivate with a typed confirmation: the action only runs once
 * the admin has typed the word. The server action re-checks the word, so it
 * can't be triggered without it.
 */
export function MemberStatusButton({ memberId, memberName, status }: { memberId: string; memberName: string; status: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const deactivating = status === "ACTIVE";
  const word = deactivating ? "deactivate" : "reactivate";
  const matches = typed.trim().toLowerCase() === word;

  function close() {
    if (pending) return;
    setOpen(false);
    setTyped("");
    setError(null);
  }

  function confirm() {
    if (!matches) return;
    setError(null);
    startTransition(async () => {
      const result = await updateMemberStatus(memberId, deactivating ? "INACTIVE" : "ACTIVE", typed);
      if (result?.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      setTyped("");
      router.refresh();
    });
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-sm text-neutral-500 hover:text-emerald-800">
        {deactivating ? "Deactivate" : "Reactivate"}
      </button>
      <ConfirmDialog open={open} onClose={close} title={`${deactivating ? "Deactivate" : "Reactivate"} ${memberName}?`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
          className="flex flex-col gap-4"
        >
          <p className="text-sm text-neutral-600">
            {deactivating
              ? "This member will be marked inactive: they leave the public directory and rosters, and their category slot in the chapter is released."
              : "This member will be marked active again and will return to the public directory. Their category slot must still be free in the chapter."}
          </p>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
            Type <span className="font-mono font-semibold text-neutral-900">{word}</span> to confirm
            <input
              autoFocus
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              className="rounded-lg border border-neutral-300 px-3 py-2 text-sm font-normal text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
            />
          </label>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={close} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700 hover:border-neutral-400">
              Cancel
            </button>
            <button
              type="submit"
              disabled={!matches || pending}
              className={`rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-40 ${deactivating ? "bg-red-700 hover:bg-red-600" : "bg-emerald-800 hover:bg-emerald-700"}`}
            >
              {pending ? "Working…" : deactivating ? "Deactivate member" : "Reactivate member"}
            </button>
          </div>
        </form>
      </ConfirmDialog>
    </>
  );
}
