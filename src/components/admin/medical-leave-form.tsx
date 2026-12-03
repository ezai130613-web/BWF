"use client";

import { useActionState, useMemo, useState } from "react";
import { createMedicalLeave, updateMedicalLeave, type MedicalLeaveState } from "@/app/admin/(dashboard)/medical-leave/actions";
import { MediaUploadField } from "@/components/ui/media-upload-field";

export type LeaveFormValues = {
  id: string;
  fromDate: string;
  toDate: string;
  /** A certificate is on file (opened through a signed link — its address is never exposed here). */
  hasCertificate: boolean;
  note: string;
  roster: "show" | "hide";
  unpaid: "show" | "hide";
};

type Choice = "show" | "hide" | "";

const input =
  "rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15";
const label = "flex flex-col gap-1.5 text-sm font-medium text-neutral-700";

/** Two big tick-boxes, exactly one of which must be chosen. */
function ChoicePair({
  name,
  legend,
  value,
  onChange,
  showLabel,
  hideLabel,
}: {
  name: string;
  legend: string;
  value: Choice;
  onChange: (v: "show" | "hide") => void;
  showLabel: string;
  hideLabel: string;
}) {
  const box = (v: "show" | "hide", text: string) => (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium transition ${
        value === v ? "border-emerald-700 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-700/20" : "border-neutral-300 bg-white text-neutral-700 hover:border-emerald-600"
      }`}
    >
      <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="h-4 w-4 accent-emerald-800" required />
      {text}
    </label>
  );
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-2 text-sm font-semibold text-neutral-900">{legend}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {box("show", showLabel)}
        {box("hide", hideLabel)}
      </div>
    </fieldset>
  );
}

export function MedicalLeaveForm({
  chapters,
  members,
  leave,
}: {
  chapters: { id: string; name: string }[];
  members: { id: string; name: string; chapterId: string }[];
  leave?: LeaveFormValues;
}) {
  const editing = Boolean(leave);
  const [resetKey, setResetKey] = useState(0);
  const [chapterId, setChapterId] = useState(chapters.length === 1 ? chapters[0].id : "");
  const [memberId, setMemberId] = useState("");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState(leave?.fromDate ?? "");
  const [to, setTo] = useState(leave?.toDate ?? "");
  const [roster, setRoster] = useState<Choice>(leave?.roster ?? "");
  const [unpaid, setUnpaid] = useState<Choice>(leave?.unpaid ?? "");

  const [state, formAction, pending] = useActionState(async (prev: MedicalLeaveState, formData: FormData): Promise<MedicalLeaveState> => {
    const result = leave ? await updateMedicalLeave(leave.id, prev, formData) : await createMedicalLeave(prev, formData);
    if (result?.ok && !leave) {
      setMemberId("");
      setQuery("");
      setFrom("");
      setTo("");
      setRoster("");
      setUnpaid("");
      setResetKey((k) => k + 1);
    }
    return result;
  }, undefined);

  const chapterMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => m.chapterId === chapterId && (!q || m.name.toLowerCase().includes(q)));
  }, [members, chapterId, query]);

  const datesOk = Boolean(from && to && to >= from);
  const detailsReady = editing || (Boolean(memberId) && datesOk);
  const showUnpaid = detailsReady && roster !== "";
  const canSave = showUnpaid && unpaid !== "";

  return (
    <form key={resetKey} action={formAction} className="grid gap-4 sm:grid-cols-2">
      {!editing ? (
        <>
          <label className={label}>
            Chapter
            <select
              value={chapterId}
              onChange={(e) => {
                setChapterId(e.target.value);
                setMemberId("");
                setQuery("");
              }}
              className={input}
              required
            >
              <option value="">Select a chapter…</option>
              {chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className={label}>
            <label htmlFor={`member-search-${resetKey}`}>Member</label>
            <input
              id={`member-search-${resetKey}`}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={chapterId ? "Type to search this chapter's members" : "Select a chapter first"}
              disabled={!chapterId}
              className={input}
            />
            <select name="memberId" value={memberId} onChange={(e) => setMemberId(e.target.value)} disabled={!chapterId} required size={chapterMembers.length > 6 ? 6 : undefined} className={input}>
              <option value="">{chapterId ? (chapterMembers.length ? "Select a member…" : "No member found") : "—"}</option>
              {chapterMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : null}

      <label className={label}>
        On leave from
        <input type="date" name="fromDate" value={from} onChange={(e) => setFrom(e.target.value)} required className={input} />
      </label>
      <label className={label}>
        On leave until
        <input type="date" name="toDate" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} required className={input} />
      </label>
      {from && to && to < from ? <p className="text-sm text-red-600 sm:col-span-2">The end date can&rsquo;t be before the start date.</p> : null}

      <div className="flex flex-col gap-2 sm:col-span-2">
        {leave?.hasCertificate ? (
          <p className="text-sm text-neutral-700">
            A certificate is on file —{" "}
            <a href={`/api/admin/medical-leave/${leave.id}/certificate`} target="_blank" rel="noopener noreferrer" className="underline hover:text-emerald-800">
              view
            </a>
            . Upload a file below to replace it, or{" "}
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" name="removeCertificate" className="h-4 w-4 accent-emerald-800" /> remove it
            </label>
            .
          </p>
        ) : null}
        <MediaUploadField label={leave?.hasCertificate ? "Replace medical certificate (optional)" : "Medical certificate (optional)"} name="certificateUrl" kind="medicalCertificate" key={`cert-${resetKey}`} />
      </div>
      <label className={`${label} sm:col-span-2`}>
        Note (optional)
        <input name="note" maxLength={500} defaultValue={leave?.note} className={input} />
      </label>

      {detailsReady ? (
        <ChoicePair
          name="roster"
          legend="Roster sheet"
          value={roster}
          onChange={(v) => setRoster(v)}
          showLabel="Show in the roster sheet"
          hideLabel="Don't show in the roster sheet"
        />
      ) : null}
      {showUnpaid ? (
        <ChoicePair
          name="unpaid"
          legend="Unpaid Members report"
          value={unpaid}
          onChange={(v) => setUnpaid(v)}
          showLabel="Show in the unpaid column"
          hideLabel="Don't show in the unpaid column"
        />
      ) : null}

      {state?.error ? <p className="text-sm text-red-600 sm:col-span-2">{state.error}</p> : null}
      {state?.ok ? <p className="text-sm text-emerald-700 sm:col-span-2">{editing ? "Saved." : "Medical leave saved."}</p> : null}

      {canSave ? (
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending ? "Saving…" : editing ? "Save changes" : "Save medical leave"}
          </button>
        </div>
      ) : null}
    </form>
  );
}
