"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Modal } from "@/components/admin/modal";
import {
  addManualVisitorAttendance,
  searchManualEntryCandidates,
  type ManualCandidate,
  type ManualEntryState,
} from "@/app/admin/(dashboard)/visitors-attendance/[meetingId]/actions";

const SOURCES: Array<[string, string]> = [
  ["OTHER", "Not recorded / other"],
  ["INVITED_BY_MEMBER", "Invited by member"],
  ["INSTAGRAM", "Instagram"],
  ["FACEBOOK", "Facebook"],
  ["YOUTUBE", "YouTube"],
  ["GOOGLE_SEARCH", "Google Search"],
  ["WHATSAPP", "WhatsApp"],
  ["REFERRAL", "Referral"],
];

const field =
  "rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15";
const label = "flex flex-col gap-1 text-xs font-medium text-neutral-700";
const initial: ManualEntryState = {};

/**
 * "Add attendance" for a meeting — admin enters paper-sheet attendance without the visitor logging in. Pick an
 * existing visitor (registered for this meeting, or a profile seen in this chapter) or add a new one.
 */
export function ManualVisitorAttendance({ meetingId, members }: { meetingId: string; members: Array<{ id: string; name: string }> }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg bg-emerald-800 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
      >
        + Add attendance
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add visitor attendance manually">
        <EntryForm meetingId={meetingId} members={members} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}

function EntryForm({ meetingId, members, onDone }: { meetingId: string; members: Array<{ id: string; name: string }>; onDone: () => void }) {
  const [tab, setTab] = useState<"existing" | "new">("existing");
  const [picked, setPicked] = useState<ManualCandidate | null>(null);
  const [source, setSource] = useState("OTHER");
  const [inviter, setInviter] = useState("");
  const [formKey, setFormKey] = useState(0);
  const [state, formAction, pending] = useActionState(addManualVisitorAttendance.bind(null, meetingId), initial);
  const [added, setAdded] = useState<string[]>([]);

  // After a successful save: remember it, clear the form so the next paper row can be entered straight away.
  const lastSuccess = useRef<ManualEntryState | undefined>(undefined);
  useEffect(() => {
    if (state?.success && state !== lastSuccess.current) {
      lastSuccess.current = state;
      setAdded((a) => [...a, state.success as string]);
      setPicked(null);
      setSource("OTHER");
      setInviter("");
      setFormKey((k) => k + 1);
    }
  }, [state]);

  function pick(c: ManualCandidate) {
    setPicked(c);
    if (c.referringMemberId && members.some((m) => m.id === c.referringMemberId)) {
      setInviter(c.referringMemberId);
      setSource("INVITED_BY_MEMBER");
    }
  }

  return (
    <form key={formKey} action={formAction} className="flex flex-col gap-3">
      <div className="flex gap-1 rounded-lg bg-neutral-100 p-1 text-sm font-medium">
        {(["existing", "new"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTab(t);
              setPicked(null);
            }}
            className={`flex-1 rounded-md px-3 py-1 ${tab === t ? "bg-white text-emerald-800 shadow-sm" : "text-neutral-600 hover:text-neutral-900"}`}
          >
            {t === "existing" ? "Existing visitor" : "New visitor"}
          </button>
        ))}
      </div>

      {tab === "existing" ? (
        <>
          <CandidatePicker meetingId={meetingId} picked={picked} onPick={pick} onClear={() => setPicked(null)} />
          {picked ? <input type="hidden" name={picked.kind === "profile" ? "visitorProfileId" : "registeredVisitorId"} value={picked.id} /> : null}
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>
            Name *
            <input name="name" required className={field} autoComplete="off" />
          </label>
          <label className={label}>
            Mobile number *
            <input name="phone" required inputMode="tel" className={field} autoComplete="off" />
          </label>
          <label className={label}>
            Email
            <input name="email" type="email" className={field} autoComplete="off" />
          </label>
          <label className={label}>
            Company
            <input name="companyName" className={field} autoComplete="off" />
          </label>
          <label className={`${label} sm:col-span-2`}>
            Business category
            <input name="businessCategory" placeholder="e.g. Interior design" className={field} autoComplete="off" />
          </label>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Referring member (optional)
          <select
            name="invitingMemberId"
            value={inviter}
            onChange={(e) => {
              setInviter(e.target.value);
              if (e.target.value) setSource("INVITED_BY_MEMBER");
              else if (source === "INVITED_BY_MEMBER") setSource("OTHER");
            }}
            className={field}
          >
            <option value="">None</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          How did they hear about us?
          <select name="source" value={source} onChange={(e) => setSource(e.target.value)} className={field}>
            {SOURCES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </div>

      {state?.error ? <p className="text-sm text-red-600">{state.error}</p> : null}
      {added.length > 0 ? <p className="text-sm text-emerald-700">{added.join(" ")}</p> : null}

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-neutral-500">Marked Present and flagged as a manual entry. Payments are recorded under Visitors Payment.</p>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={onDone} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:border-neutral-400">
            {added.length > 0 ? "Done" : "Cancel"}
          </button>
          <button
            type="submit"
            disabled={pending || (tab === "existing" && !picked)}
            className="rounded-lg bg-emerald-800 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending ? "Saving…" : "Mark present"}
          </button>
        </div>
      </div>
    </form>
  );
}

function CandidatePicker({
  meetingId,
  picked,
  onPick,
  onClear,
}: {
  meetingId: string;
  picked: ManualCandidate | null;
  onPick: (c: ManualCandidate) => void;
  onClear: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ManualCandidate[] | null>(null);
  const [searching, startSearch] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(0);

  useEffect(() => {
    clearTimeout(timer.current);
    const seq = ++latest.current;
    timer.current = setTimeout(() => {
      startSearch(async () => {
        const res = await searchManualEntryCandidates(meetingId, query);
        if (seq === latest.current) setResults(res);
      });
    }, 250);
    return () => clearTimeout(timer.current);
  }, [meetingId, query]);

  if (picked) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
        <div>
          <p className="font-medium text-emerald-900">{picked.name}</p>
          <p className="text-xs text-emerald-800">
            {picked.phone}
            {picked.company ? ` · ${picked.company}` : ""}
            {picked.kind === "registered" ? " · registered for this meeting" : ""}
          </p>
        </div>
        <button type="button" onClick={onClear} className="text-xs text-neutral-600 underline hover:text-emerald-800">
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // Enter in the search box must not submit the form.
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        placeholder="Search name, phone or company…"
        className={field}
        autoFocus
      />
      <div className="max-h-56 overflow-y-auto rounded-lg border border-neutral-200">
        {results === null || (searching && results.length === 0) ? (
          <p className="px-3 py-3 text-sm text-neutral-400">Searching…</p>
        ) : results.length === 0 ? (
          <p className="px-3 py-3 text-sm text-neutral-400">
            {query.trim() ? "No matches in this chapter — use the New visitor tab." : "No one has registered for this meeting. Type to search past visitors."}
          </p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {results.map((c) => (
              <li key={`${c.kind}-${c.id}`}>
                <button
                  type="button"
                  disabled={c.alreadyRecorded}
                  onClick={() => onPick(c)}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>
                    <span className="font-medium text-neutral-900">{c.name}</span>
                    <span className="block text-xs text-neutral-500">
                      {c.phone}
                      {c.company ? ` · ${c.company}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-neutral-500">
                    {c.alreadyRecorded ? "Already marked" : c.kind === "registered" ? "Registered" : "Past visitor"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
