"use client";

import { useActionState, useState } from "react";
import {
  toggleCategoryActive,
  toggleShowInOpenCategories,
  toggleShowOnApplyForm,
  updateCategory,
} from "@/app/admin/(dashboard)/categories/actions";

type CategoryRowData = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  showOnApplyForm: boolean;
  showInOpenCategories: boolean;
  memberCount: number;
};

const input =
  "rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15";
const on = "rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700";
const off = "rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-500";

/** One category: the summary row with its quick toggles, and an Edit panel that opens beneath it. */
export function CategoryRow({ category }: { category: CategoryRowData }) {
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState(updateCategory.bind(null, category.id), undefined);

  return (
    <>
      <tr>
        <td className="px-4 py-3 text-neutral-900">{category.name}</td>
        <td className="px-4 py-3 text-neutral-600">{category.memberCount}</td>
        <td className="px-4 py-3">
          <span className={category.isActive ? on : off}>{category.isActive ? "Active" : "Inactive"}</span>
        </td>
        <td className="px-4 py-3">
          <span className={category.showOnApplyForm ? on : off}>{category.showOnApplyForm ? "Shown" : "Hidden"}</span>
        </td>
        <td className="px-4 py-3">
          <span className={category.showInOpenCategories ? on : off}>{category.showInOpenCategories ? "Shown" : "Hidden"}</span>
        </td>
        <td className="px-4 py-3 text-right">
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={() => setEditing((v) => !v)} className="text-sm font-medium text-emerald-800 hover:underline">
              {editing ? "Close" : "Edit"}
            </button>
            <form action={toggleShowOnApplyForm.bind(null, category.id)}>
              <button type="submit" className="text-sm text-neutral-500 hover:text-emerald-800">
                {category.showOnApplyForm ? "Hide from apply form" : "Show on apply form"}
              </button>
            </form>
            <form action={toggleShowInOpenCategories.bind(null, category.id)}>
              <button type="submit" className="text-sm text-neutral-500 hover:text-emerald-800">
                {category.showInOpenCategories ? "Hide from roster" : "Show on roster"}
              </button>
            </form>
            <form action={toggleCategoryActive.bind(null, category.id)}>
              <button type="submit" className="text-sm text-neutral-500 hover:text-emerald-800">
                {category.isActive ? "Deactivate" : "Activate"}
              </button>
            </form>
          </div>
        </td>
      </tr>
      {editing ? (
        <tr className="bg-neutral-50/60">
          <td colSpan={6} className="px-4 py-4">
            <form action={formAction} className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
                Name
                <input name="name" required maxLength={200} defaultValue={category.name} className={input} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
                Description (optional)
                <input name="description" maxLength={2000} defaultValue={category.description ?? ""} className={input} />
              </label>
              <div className="flex flex-wrap items-center gap-6 sm:col-span-2">
                <label className="flex items-center gap-2 text-sm text-neutral-700">
                  <input type="checkbox" name="isActive" defaultChecked={category.isActive} className="h-4 w-4 accent-emerald-800" />
                  Active
                </label>
                <label className="flex items-center gap-2 text-sm text-neutral-700">
                  <input type="checkbox" name="showOnApplyForm" defaultChecked={category.showOnApplyForm} className="h-4 w-4 accent-emerald-800" />
                  Show on apply form
                </label>
                <label className="flex items-center gap-2 text-sm text-neutral-700">
                  <input type="checkbox" name="showInOpenCategories" defaultChecked={category.showInOpenCategories} className="h-4 w-4 accent-emerald-800" />
                  Show in roster Open Categories
                </label>
              </div>
              <p className="text-xs text-neutral-500 sm:col-span-2">
                Renaming also changes this category&rsquo;s public landing-page addresses (e.g. /{"{category}"}-in-chennai). The old addresses keep working and redirect to the new ones.
              </p>
              {state?.error ? <p className="text-sm text-red-600 sm:col-span-2">{state.error}</p> : null}
              {state?.ok ? <p className="text-sm text-emerald-700 sm:col-span-2">Saved.</p> : null}
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  {pending ? "Saving…" : "Save changes"}
                </button>
              </div>
            </form>
          </td>
        </tr>
      ) : null}
    </>
  );
}
