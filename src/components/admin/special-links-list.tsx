"use client";

import { useState, useTransition } from "react";
import { emailPartTermLink, refreshPartTermLink } from "@/app/admin/(dashboard)/payments/links/actions";
import { showCopyDialog } from "@/components/admin/dialog-host";

export type SpecialLinkRow = {
  id: string;
  member: string;
  term: string;
  months: number;
  amountInr: number;
  status: string;
  createdAt: string;
  createdBy: string;
  note: string | null;
  url: string;
};

const STATUS_TONE: Record<string, string> = {
  CREATED: "bg-amber-50 text-amber-800",
  PAID: "bg-emerald-50 text-emerald-700",
  EXPIRED: "bg-neutral-100 text-neutral-500",
  CANCELLED: "bg-neutral-100 text-neutral-500",
};

/** Recent special (part-term) membership links, newest first, with per-row Copy / Email / Check status. */
export function SpecialLinksList({ rows }: { rows: SpecialLinkRow[] }) {
  if (rows.length === 0) {
    return <p className="rounded-2xl border border-neutral-200/80 bg-white px-4 py-6 text-center text-sm text-neutral-400 shadow-sm">No special membership links created yet.</p>;
  }
  return (
    <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200/80 bg-white shadow-sm">
      {rows.map((r) => (
        <Row key={r.id} row={r} />
      ))}
    </div>
  );
}

function Row({ row }: { row: SpecialLinkRow }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const open = row.status === "CREATED";
  return (
    <div className="flex flex-col gap-2 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-neutral-900">
          {row.member} <span className="font-normal text-neutral-500">· {row.months} months · {row.term}</span>
        </p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[row.status] ?? "bg-neutral-100 text-neutral-500"}`}>{row.status}</span>
      </div>
      <p className="text-neutral-600">
        ₹{row.amountInr.toLocaleString("en-IN")} · created {row.createdAt} by {row.createdBy}
        {row.note ? ` · ${row.note}` : ""}
      </p>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <button type="button" onClick={() => navigator.clipboard.writeText(row.url).then(() => setMsg("Link copied."), () => showCopyDialog(row.url, "Copy link"))} className="font-medium text-emerald-800 underline">
          Copy link
        </button>
        {open ? (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await emailPartTermLink(row.id);
                setMsg(res.sentTo ? `Emailed to ${res.sentTo}.` : (res.error ?? "Couldn't send."));
              })
            }
            className="font-medium text-emerald-800 underline disabled:opacity-50"
          >
            Email to member
          </button>
        ) : null}
        {open ? (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await refreshPartTermLink(row.id);
                setMsg(res.error ?? (res.outcome === "PAID" || res.outcome === "ALREADY_PAID" ? "Paid — recorded." : res.outcome === "EXPIRED" ? "Link expired." : "Not paid yet."));
              })
            }
            className="font-medium text-emerald-800 underline disabled:opacity-50"
          >
            {pending ? "Checking…" : "Check status"}
          </button>
        ) : null}
        {msg ? <span className="text-neutral-500">{msg}</span> : null}
      </div>
    </div>
  );
}
