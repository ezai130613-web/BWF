"use client";

import { useState, useTransition } from "react";
import { setVisitorMarkedPaid } from "@/app/admin/(dashboard)/visitors/payment-actions";

/** One-click Mark paid / Mark not paid for a visitor registration (payments:approve — the page only renders it for holders). */
export function VisitorPaidToggle({ visitorId, markedPaid, compact }: { visitorId: string; markedPaid: boolean; compact?: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | undefined>();

  function toggle() {
    setError(undefined);
    startTransition(async () => {
      const res = await setVisitorMarkedPaid(visitorId, !markedPaid);
      if (res.error) setError(res.error);
    });
  }

  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        className={
          markedPaid
            ? "text-xs text-neutral-500 underline hover:text-red-700 disabled:opacity-50"
            : `rounded-lg bg-emerald-800 font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 ${compact ? "px-2 py-0.5 text-xs" : "px-3 py-1.5 text-sm"}`
        }
      >
        {pending ? "Saving…" : markedPaid ? "Mark not paid" : "Mark paid"}
      </button>
      {error ? <span className="text-xs text-red-600">{error}</span> : null}
    </span>
  );
}
