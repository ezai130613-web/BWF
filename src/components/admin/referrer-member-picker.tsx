"use client";

import { useMemo, useState } from "react";

export type ReferrerOption = { id: string; label: string };

const input =
  "rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15";

/**
 * Searchable "Referred by (member)" picker for Chief Guests. A type-to-filter box
 * above a <select>, so it stays usable with hundreds of members; the chosen id is
 * submitted as `referredByMemberId` (empty = nobody).
 */
export function ReferrerMemberPicker({ members, defaultValue }: { members: ReferrerOption[]; defaultValue?: string | null }) {
  const [query, setQuery] = useState("");
  const [value, setValue] = useState(defaultValue ?? "");

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = (q ? members.filter((m) => m.label.toLowerCase().includes(q)) : members).slice(0, 80);
    // Always keep the current pick in the list so a filter never silently clears it.
    const picked = members.find((m) => m.id === value);
    return picked && !filtered.some((m) => m.id === picked.id) ? [picked, ...filtered] : filtered;
  }, [members, query, value]);

  return (
    <div className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700 sm:col-span-2">
      <label htmlFor="referrer-search">Referred by (member, optional)</label>
      <input
        id="referrer-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        // Enter in this search box must not submit (and save) the surrounding chief-guest form.
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
        placeholder="Type a member's name or company to search…"
        className={input}
      />
      <select name="referredByMemberId" value={value} onChange={(e) => setValue(e.target.value)} className={input} aria-label="Referred by member">
        <option value="">Not referred by a member</option>
        {options.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      <span className="text-xs font-normal text-neutral-500">
        Shown on the public Chief Guests carousel as a small &ldquo;Referred by&rdquo; tag, giving the member and their company visibility.
      </span>
    </div>
  );
}
