"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { updateApplicationStatus } from "@/app/admin/(dashboard)/applications/actions";
import type { $Enums } from "@/generated/prisma/client";
import { askConfirm } from "@/components/admin/dialog-host";

const STATUSES: $Enums.ApplicationStatus[] = [
  "NEW",
  "UNDER_REVIEW",
  "CONTACTED",
  "MEETING_SCHEDULED",
  "APPROVED_IN_PRINCIPLE",
  "WAITING_FOR_PAYMENT",
  "PAID",
  "REJECTED",
  "WAITLISTED",
];

type Outcome = { error: string } | { memberId: string; memberName: string; companyName: string; created: boolean } | null;

export function ApplicationStatusControl({
  applicationId,
  status,
  converted,
}: {
  applicationId: string;
  status: $Enums.ApplicationStatus;
  /** True once the application already has its member (marking PAID again then creates nothing). */
  converted: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(status);
  const [outcome, setOutcome] = useState<Outcome>(null);

  async function change(next: $Enums.ApplicationStatus) {
    if (next === "PAID" && !converted && !(await askConfirm({ title: "Mark as PAID?", message: "Marking as PAID will create the member and company from this application. Continue?", confirmLabel: "Mark as PAID" }))) return;
    const previous = value;
    setValue(next);
    setOutcome(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof updateApplicationStatus>>;
      try {
        result = await updateApplicationStatus(applicationId, next);
      } catch {
        // The server action itself failed (not a validation error) — we don't know what was saved, so say so and put the old value back.
        setValue(previous);
        setOutcome({ error: "Couldn't change the status. Refresh the page to see its current status, then try again." });
        return;
      }
      if (result.error) {
        setValue(previous);
        setOutcome({ error: result.error });
      } else if (result.converted?.created) {
        setOutcome(result.converted);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <select
        value={value}
        disabled={pending}
        onChange={(e) => change(e.target.value as $Enums.ApplicationStatus)}
        className="rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15 disabled:opacity-50"
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {s.replace(/_/g, " ")}
          </option>
        ))}
      </select>
      {pending ? <p className="text-xs text-neutral-500">Saving…</p> : null}
      {outcome && "error" in outcome ? (
        <p role="alert" className="text-sm text-red-600">
          {outcome.error}
        </p>
      ) : null}
      {outcome && "memberId" in outcome ? (
        <p className="text-sm text-emerald-700">
          Member and company created: {outcome.memberName} ({outcome.companyName}) —{" "}
          <Link href={`/admin/members/${outcome.memberId}`} className="underline">
            view member
          </Link>
        </p>
      ) : null}
    </div>
  );
}
