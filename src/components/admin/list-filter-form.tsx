import Link from "next/link";

const field = "rounded-lg border border-neutral-300 px-2 py-2 text-sm text-neutral-900";

export type ListFilterField =
  | { kind: "select"; name: string; label: string; value: string; options: { value: string; label: string }[]; allLabel: string }
  | { kind: "search"; name: string; label: string; value: string; placeholder?: string };

/**
 * Standard GET filter row for admin list pages (2026-12-05): chapter / status
 * selects and a search box, an Apply button and a bare-href Reset link (that
 * link is what clears the remembered filters - see filter-memory.tsx).
 * `hidden` carries state that must survive an Apply (e.g. the active tab).
 * Server component: plain uncontrolled controls, values come from the URL.
 */
export function ListFilterForm({
  fields,
  resetHref,
  hidden,
}: {
  fields: ListFilterField[];
  resetHref: string;
  hidden?: Record<string, string>;
}) {
  return (
    <form method="GET" className="flex flex-wrap items-end gap-3">
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {fields.map((f) => (
        <label key={f.name} className="flex flex-col gap-1 text-xs font-medium text-neutral-600">
          {f.label}
          {f.kind === "select" ? (
            <select name={f.name} defaultValue={f.value} className={field}>
              <option value="">{f.allLabel}</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <input type="search" name={f.name} defaultValue={f.value} placeholder={f.placeholder} className={`${field} w-56`} />
          )}
        </label>
      ))}
      <button type="submit" className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
        Apply
      </button>
      <Link href={resetHref} data-clear-filters className="pb-2 text-sm text-neutral-500 underline hover:text-emerald-800">
        Reset
      </Link>
    </form>
  );
}
