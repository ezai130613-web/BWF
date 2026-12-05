"use client";

import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";

/**
 * Themed replacements for the browser's confirm() / prompt("Copy this:", …).
 * Mount <AdminDialogHost /> once (the admin layout does) and call:
 *
 *   if (!(await askConfirm("Delete this thing?"))) return;
 *   if (!(await askConfirm({ title: "Delete?", message: "…", confirmLabel: "Delete", tone: "danger" }))) return;
 *   showCopyDialog(text);   // when the clipboard isn't available
 *
 * Without a mounted host it falls back to the native dialogs so nothing silently breaks.
 */
export type ConfirmOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" (red button) for deletes/removals; "default" (emerald) otherwise. Guessed from the text when omitted. */
  tone?: "default" | "danger";
};

type Request =
  | { kind: "confirm"; options: ConfirmOptions; resolve: (ok: boolean) => void }
  | { kind: "copy"; text: string; title: string };

let enqueue: ((req: Request) => void) | null = null;

const DANGER = /\b(delete|remove|cancel this|deactivat|undone)/i;

export function askConfirm(input: string | ConfirmOptions): Promise<boolean> {
  const options = typeof input === "string" ? { message: input } : input;
  if (!enqueue) return Promise.resolve(window.confirm(options.message));
  return new Promise<boolean>((resolve) => enqueue!({ kind: "confirm", options, resolve }));
}

export function showCopyDialog(text: string, title = "Copy this") {
  if (!enqueue) {
    window.prompt(`${title}:`, text);
    return;
  }
  enqueue({ kind: "copy", text, title });
}

export function AdminDialogHost() {
  const [queue, setQueue] = useState<Request[]>([]);
  const current = queue[0] ?? null;

  useEffect(() => {
    enqueue = (req) => setQueue((q) => [...q, req]);
    return () => {
      enqueue = null;
    };
  }, []);

  function finish(ok: boolean) {
    if (current?.kind === "confirm") current.resolve(ok);
    setQueue((q) => q.slice(1));
  }

  if (!current) return null;

  if (current.kind === "copy") {
    return (
      <ConfirmDialog open onClose={() => finish(false)} title={current.title}>
        <p className="text-sm text-neutral-600">Your browser blocked copying automatically. Select the text below and copy it.</p>
        <textarea
          readOnly
          autoFocus
          rows={4}
          value={current.text}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
        />
        <div className="flex justify-end">
          <button type="button" onClick={() => finish(true)} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
            Done
          </button>
        </div>
      </ConfirmDialog>
    );
  }

  const { title, message, confirmLabel, cancelLabel, tone } = current.options;
  const danger = (tone ?? (DANGER.test(message) ? "danger" : "default")) === "danger";
  return (
    <ConfirmDialog open onClose={() => finish(false)} title={title ?? "Are you sure?"}>
      <p className="whitespace-pre-line text-sm text-neutral-600">{message}</p>
      <div className="flex justify-end gap-3">
        <button type="button" onClick={() => finish(false)} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700 hover:border-neutral-400">
          {cancelLabel ?? "Cancel"}
        </button>
        <button
          type="button"
          onClick={() => finish(true)}
          className={`rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm ${danger ? "bg-red-700 hover:bg-red-600" : "bg-emerald-800 hover:bg-emerald-700"}`}
        >
          {confirmLabel ?? (danger ? "Yes, continue" : "Continue")}
        </button>
      </div>
    </ConfirmDialog>
  );
}
