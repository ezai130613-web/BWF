"use client";

import { useState, useTransition } from "react";
import { sendInvoiceAction, updateInvoiceGstAction } from "@/app/admin/(dashboard)/payments/invoice-actions";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";

type Props = {
  paymentId: string;
  /** Existing invoice, if one was already made for this payment. */
  invoice: { number: string; sentAt: Date | null; sentTo: string | null; lastSentBy: string | null; includeGst: boolean } | null;
};

const istDate = (d: Date) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

/**
 * Approved member payments: "Include GST" tick (default on = current behaviour), one-click "Send invoice"
 * (emails the PDF) and the invoice link. Changing the tick on an existing invoice regenerates it with the
 * same number — confirmed in a dialog, then either emailed as a revised copy or just saved.
 */
export function InvoiceActions({ paymentId, invoice }: Props) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [includeGst, setIncludeGst] = useState(invoice?.includeGst ?? true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const sent = invoice?.sentAt;
  const changesExisting = !!invoice && includeGst !== invoice.includeGst;

  const send = () =>
    startTransition(async () => {
      setConfirmOpen(false);
      setResult(await sendInvoiceAction(paymentId, includeGst));
    });
  const saveOnly = () =>
    startTransition(async () => {
      setConfirmOpen(false);
      setResult(await updateInvoiceGstAction(paymentId, includeGst));
    });

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <label className="flex items-center gap-1.5 text-neutral-700">
        <input
          type="checkbox"
          checked={includeGst}
          disabled={pending}
          onChange={(e) => {
            setIncludeGst(e.target.checked);
            setResult(null);
          }}
          className="h-3.5 w-3.5 accent-emerald-800"
        />
        Include GST in invoice
      </label>
      <button
        type="button"
        disabled={pending}
        onClick={() => (changesExisting ? setConfirmOpen(true) : send())}
        className="rounded-lg bg-emerald-800 px-3 py-1.5 font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
      >
        {pending ? "Working…" : sent ? "Resend invoice" : "Send invoice"}
      </button>
      <a
        href={`/api/admin/invoices/${paymentId}?gst=${includeGst ? 1 : 0}`}
        target="_blank"
        rel="noopener noreferrer"
        className="text-neutral-600 underline hover:text-emerald-800"
      >
        {invoice ? `Invoice ${invoice.number}` : "Preview invoice"}
      </a>
      {result ? (
        <span className={result.ok ? "text-emerald-700" : "text-red-700"}>{result.message}</span>
      ) : sent ? (
        <span className="text-neutral-500">
          Sent {istDate(sent)}
          {invoice?.sentTo ? ` to ${invoice.sentTo}` : ""}
          {invoice && !invoice.includeGst ? " · no GST" : ""}
        </span>
      ) : invoice && !invoice.includeGst ? (
        <span className="text-neutral-500">No GST</span>
      ) : null}

      <ConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} title={`Change GST on invoice ${invoice?.number ?? ""}?`}>
        <p className="text-sm text-neutral-700">
          The invoice will be regenerated <strong>{includeGst ? "with" : "without"} GST</strong>. The invoice number and the amount paid stay the same.
          {sent && invoice?.sentTo ? ` The earlier copy was emailed to ${invoice.sentTo}; "Save and email" sends them a revised copy.` : ""}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setConfirmOpen(false)} className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:border-neutral-400">
            Cancel
          </button>
          <button type="button" onClick={saveOnly} className="rounded-lg border border-emerald-800 bg-white px-3 py-1.5 text-sm font-medium text-emerald-800 hover:bg-emerald-50">
            Save only
          </button>
          <button type="button" onClick={send} className="rounded-lg bg-emerald-800 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
            Save and email
          </button>
        </div>
      </ConfirmDialog>
    </div>
  );
}
