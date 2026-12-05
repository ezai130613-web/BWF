"use client";

import { useEffect, useId, useRef, useState } from "react";

export type ThemedSelectOption = { value: string; label: string };

/**
 * Admin-themed single-select dropdown (a custom listbox, not a native <select>), styled like the
 * rest of the admin: rounded-lg, neutral border, emerald focus ring, emerald highlight.
 * Optionally submits its value with a form through a hidden input (`name`).
 */
export function ThemedSelect({
  value,
  onChange,
  options,
  placeholder = "Select…",
  name,
  disabled,
  id,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: ThemedSelectOption[];
  placeholder?: string;
  name?: string;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
}) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function show() {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  }

  function pick(v: string) {
    onChange(v);
    setOpen(false);
  }

  return (
    <div ref={rootRef} className="relative">
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <button
        type="button"
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
          } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) show();
            else setActive((a) => Math.min(options.length - 1, Math.max(0, a + (e.key === "ArrowDown" ? 1 : -1))));
          } else if (e.key === "Enter" && open && active >= 0 && options[active]) {
            e.preventDefault();
            pick(options[active].value);
          }
        }}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-left text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15 disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-neutral-400"
      >
        <span className={`truncate ${selected ? "" : "text-neutral-400"}`}>{selected ? selected.label : placeholder}</span>
        <svg viewBox="0 0 20 20" aria-hidden="true" className={`h-4 w-4 flex-shrink-0 text-neutral-500 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-neutral-200 bg-white py-1 shadow-lg">
          {options.map((o, i) => (
            <li key={o.value} role="option" aria-selected={o.value === value}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o.value)}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-normal text-neutral-900 ${i === active ? "bg-emerald-50" : ""} ${
                  o.value === value ? "font-medium text-emerald-900" : ""
                }`}
              >
                <span className="truncate">{o.label}</span>
                {o.value === value ? <span aria-hidden="true">✓</span> : null}
              </button>
            </li>
          ))}
          {options.length === 0 ? <li className="px-3 py-2 text-sm font-normal text-neutral-500">Nothing to choose from.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
