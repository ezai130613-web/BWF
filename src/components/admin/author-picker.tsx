"use client";

import { useState, useTransition } from "react";
import { createAuthorInline } from "@/app/admin/(dashboard)/blogs/actions";

const NEW_OPTION = "__new__";
const inputClass =
  "rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15";

/**
 * Author select for the blog forms with an inline "+ Add new author…" option:
 * type any name, it creates a real Author record (createAuthorInline) and
 * selects it, without leaving the page or touching the rest of the form.
 * Submits the chosen id as `authorId` via a hidden input.
 */
export function AuthorPicker({
  authors,
  defaultValue = "",
}: {
  authors: { id: string; name: string }[];
  defaultValue?: string;
}) {
  const [list, setList] = useState(authors);
  const [value, setValue] = useState(defaultValue);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSelect(next: string) {
    if (next === NEW_OPTION) {
      setAdding(true);
      setError(null);
      return;
    }
    setAdding(false);
    setValue(next);
  }

  function add() {
    const name = newName.trim();
    if (!name) {
      setError("Enter the author's name.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await createAuthorInline(name);
      if (result.error || !result.author) {
        setError(result.error ?? "Could not add author.");
        return;
      }
      const created = result.author;
      setList((prev) =>
        prev.some((a) => a.id === created.id)
          ? prev
          : [...prev, created].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setValue(created.id);
      setNewName("");
      setAdding(false);
    });
  }

  return (
    <div className="flex flex-col gap-1.5">
      <input type="hidden" name="authorId" value={value} />
      <select value={adding ? NEW_OPTION : value} onChange={(e) => onSelect(e.target.value)} className={inputClass}>
        <option value="">Select…</option>
        {list.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
        <option value={NEW_OPTION}>+ Add new author…</option>
      </select>
      {adding ? (
        <div className="flex flex-col gap-1">
          <div className="flex gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
              placeholder="New author's name"
              autoFocus
              className={`${inputClass} min-w-0 flex-1`}
            />
            <button
              type="button"
              onClick={add}
              disabled={pending}
              className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              {pending ? "Adding…" : "Add"}
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setError(null);
              }}
              className="rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-600 hover:bg-neutral-50"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  );
}
