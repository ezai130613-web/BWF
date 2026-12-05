"use client";

import { useState, useTransition } from "react";
import { deleteMedicalLeave } from "@/app/admin/(dashboard)/medical-leave/actions";
import { askConfirm } from "@/components/admin/dialog-host";

export function DeleteMedicalLeaveButton({ id, memberName }: { id: string; memberName: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          if (!(await askConfirm({ title: "Remove medical leave?", message: `Remove ${memberName}'s medical leave? They will show on the roster and unpaid report as normal again.`, confirmLabel: "Remove", tone: "danger" }))) return;
          start(async () => {
            const result = await deleteMedicalLeave(id);
            setError(result.error ?? null);
          });
        }}
        className="text-sm text-red-600 hover:text-red-800 disabled:opacity-50"
      >
        {pending ? "Removing…" : "Delete"}
      </button>
      {error ? <span className="text-xs text-red-600">{error}</span> : null}
    </span>
  );
}
