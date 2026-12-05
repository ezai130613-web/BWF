"use client";

import { useTransition } from "react";
import { closeAttendance } from "@/app/admin/(dashboard)/attendance/[meetingId]/actions";
import { askConfirm } from "@/components/admin/dialog-host";

/** Spec: "after closure, mark expected members without check-in Absent." Backfills real Attendance rows for the chapter's expected members who never checked in. */
export function CloseAttendanceButton({ meetingId }: { meetingId: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        if (!(await askConfirm({ title: "Close attendance?", message: "Every expected member who hasn't checked in will be marked Absent.", confirmLabel: "Close attendance" }))) return;
        startTransition(() => {
          void closeAttendance(meetingId);
        });
      }}
      className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:border-neutral-400 disabled:opacity-50"
    >
      {pending ? "Closing…" : "Close Meeting & Mark Absentees"}
    </button>
  );
}
