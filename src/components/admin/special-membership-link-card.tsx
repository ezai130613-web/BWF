"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import {
  createPartTermMembershipLink,
  emailPartTermLink,
  loadPartTermOptions,
  type CreatePartTermState,
} from "@/app/admin/(dashboard)/payments/links/actions";
import type { PartTermOptions } from "@/lib/payments/razorpay-admin";
import { showCopyDialog } from "@/components/admin/dialog-host";

const input =
  "w-full min-w-0 rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15";
const label = "flex flex-col gap-1.5 text-sm font-medium text-neutral-700";

/** Month counts offered (server allowlist is PART_TERM_MONTHS in lib/payments/razorpay-admin.ts). */
const MONTH_CHOICES = [6];

/**
 * Admin-only: create a one-off Razorpay link for a part-term (6-month)
 * membership fee for a specific member. The amount is suggested (annual fee ×
 * months/12 + GST) but editable. Not shown to members; never automatic.
 */
export function SpecialMembershipLinkCard({ members }: { members: { id: string; label: string }[] }) {
  const [query, setQuery] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [memberId, setMemberId] = useState("");
  const [options, setOptions] = useState<PartTermOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, startLoading] = useTransition();
  const [months, setMonths] = useState(MONTH_CHOICES[0]);
  const [year, setYear] = useState<number | null>(null);
  const [typedAmount, setTypedAmount] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState<CreatePartTermState | undefined, FormData>(createPartTermMembershipLink, undefined);
  const [copied, setCopied] = useState(false);
  const [emailing, startEmail] = useTransition();
  const [emailMsg, setEmailMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const picked = members.find((m) => m.id === memberId) ?? null;
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? members.filter((m) => m.label.toLowerCase().includes(q)) : members).slice(0, 80);
  }, [members, query]);

  function pickMember(id: string) {
    setMemberId(id);
    setListOpen(false);
    setQuery("");
    setOptions(null);
    setLoadError(null);
    setTypedAmount(null);
    setEmailMsg(null);
    startLoading(async () => {
      const res = await loadPartTermOptions(id);
      if ("error" in res) setLoadError(res.error);
      else {
        setOptions(res);
        setYear(res.defaultYear);
      }
    });
  }

  const suggested = options?.suggested[months] ?? null;
  const amount = typedAmount ?? (suggested ? String(suggested) : "");
  const yearStatus = options?.terms.find((t) => t.year === year)?.status ?? null;
  const link = state?.link;
  const message = link
    ? `Dear ${link.memberName}, please pay your BWF membership fee for ${link.months} months (${link.term}) — ₹${link.amountInr.toLocaleString("en-IN")} — using this secure link:\n\n${link.url}`
    : "";

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showCopyDialog(text);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
      <div>
        <h2 className="text-base font-semibold text-neutral-900">Special membership fee link (part-term)</h2>
        <p className="mt-1 text-sm text-neutral-600">
          For the few members approved by the authority to pay for fewer than 12 months. Not offered to members and never created automatically.
          Pick the member, check the amount (you can raise or lower it), and a Razorpay link is created for you to send. The link stays open for 7 days.
        </p>
      </div>

      {link ? (
        <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-white p-4">
          <p className="text-sm font-medium text-emerald-900">
            Link created for {link.memberName} — {link.months} months, ₹{link.amountInr.toLocaleString("en-IN")} ({link.term})
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-800">{link.url}</code>
            <button type="button" onClick={() => copy(link.url)} className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
              {copied ? "Copied!" : "Copy link"}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={emailing || !link.memberEmail}
              onClick={() =>
                startEmail(async () => {
                  const res = await emailPartTermLink(link.checkoutId);
                  setEmailMsg(res.sentTo ? { ok: true, text: `Emailed to ${res.sentTo}.` } : { ok: false, text: res.error ?? "Couldn't send." });
                })
              }
              className="rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium text-neutral-800 hover:border-emerald-700 disabled:opacity-50"
            >
              {emailing ? "Sending…" : link.memberEmail ? `Send by email (${link.memberEmail})` : "No email on file"}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium text-neutral-800 hover:border-emerald-700"
            >
              Share on WhatsApp
            </a>
          </div>
          {emailMsg ? <p className={`text-sm ${emailMsg.ok ? "text-emerald-700" : "text-red-600"}`}>{emailMsg.text}</p> : null}
          <p className="text-xs text-neutral-500">Track it in the list below. When it is paid, a 6-month membership payment is recorded automatically.</p>
        </div>
      ) : null}

      <form action={formAction} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="memberId" value={memberId} />
        <div className={`${label} relative sm:col-span-2`}>
          Member
          {picked && !listOpen ? (
            <button type="button" onClick={() => setListOpen(true)} className={`${input} flex items-center justify-between bg-white text-left`}>
              <span>{picked.label}</span>
              <span className="text-xs font-normal text-neutral-500">change</span>
            </button>
          ) : (
            <>
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setListOpen(true);
                }}
                onFocus={() => setListOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (matches[0]) pickMember(matches[0].id);
                  }
                }}
                placeholder="Search a member by name…"
                className={input}
                autoComplete="off"
              />
              {listOpen ? (
                <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-auto rounded-lg border border-neutral-200 bg-white shadow-lg">
                  {matches.map((m) => (
                    <li key={m.id}>
                      <button type="button" onClick={() => pickMember(m.id)} className="w-full px-3 py-2 text-left text-sm font-normal text-neutral-800 hover:bg-emerald-50">
                        {m.label}
                      </button>
                    </li>
                  ))}
                  {matches.length === 0 ? <li className="px-3 py-2 text-sm font-normal text-neutral-500">No member found.</li> : null}
                </ul>
              ) : null}
            </>
          )}
        </div>
        {loading ? <p className="text-sm text-neutral-500 sm:col-span-2">Loading…</p> : null}
        {loadError ? <p className="text-sm text-red-600 sm:col-span-2">{loadError}</p> : null}

        {options ? (
          <>
            <label className={label}>
              Membership term
              <select name="membershipYear" value={year ?? ""} onChange={(e) => setYear(Number(e.target.value))} className={input}>
                {options.terms.map((t) => (
                  <option key={t.year} value={t.year}>
                    {t.label}
                    {t.status === "APPROVED" ? " — already paid" : t.status === "PENDING" ? " — payment pending" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Months to pay for
              <select
                name="months"
                value={months}
                onChange={(e) => {
                  setMonths(Number(e.target.value));
                  setTypedAmount(null);
                }}
                className={input}
              >
                {MONTH_CHOICES.map((m) => (
                  <option key={m} value={m}>
                    {m} months
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              Amount to charge, incl. GST (₹)
              <input
                name="amountInr"
                type="number"
                min={1}
                step="1"
                required
                value={amount}
                onChange={(e) => setTypedAmount(e.target.value)}
                className={input}
              />
              <span className="text-xs font-normal text-neutral-500">
                {suggested
                  ? `Suggested: annual fee × ${months}/12 + GST = ₹${suggested.toLocaleString("en-IN")}. Edit to add extra charges or give a reduction.`
                  : "The annual membership fee isn't set (Website Content → Fees), so there's no suggestion — type the amount."}
              </span>
            </label>
            <label className={label}>
              Internal note (optional)
              <input name="note" maxLength={500} className={input} placeholder="e.g. approved by Head Table, 6-month request" />
            </label>
            {yearStatus === "APPROVED" ? <p className="text-sm text-red-600 sm:col-span-2">This term is already paid for this member — pick another term.</p> : null}
            {state?.error ? <p className="text-sm text-red-600 sm:col-span-2">{state.error}</p> : null}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={pending || yearStatus === "APPROVED"}
                className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {pending ? "Creating link…" : "Create Razorpay link"}
              </button>
            </div>
          </>
        ) : null}
      </form>
    </div>
  );
}
