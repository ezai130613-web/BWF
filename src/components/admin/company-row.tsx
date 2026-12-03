"use client";

import { useActionState, useState } from "react";
import { updateCompany } from "@/app/admin/(dashboard)/companies/actions";
import { MediaUploadField } from "@/components/ui/media-upload-field";

type CompanyRowData = {
  id: string;
  name: string;
  website: string | null;
  gstNumber: string | null;
  description: string | null;
  logoUrl: string | null;
  memberCount: number;
};

const input =
  "rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15";

/** One company: summary row plus an Edit panel beneath it (name, website, GST, description, logo). */
export function CompanyRow({ company }: { company: CompanyRowData }) {
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState(updateCompany.bind(null, company.id), undefined);

  return (
    <>
      <tr>
        <td className="px-4 py-3 text-neutral-900">{company.name}</td>
        <td className="px-4 py-3 text-neutral-500">{company.website ?? "—"}</td>
        <td className="px-4 py-3 font-mono text-xs text-neutral-500">{company.gstNumber ?? "—"}</td>
        <td className="px-4 py-3 text-neutral-600">{company.memberCount}</td>
        <td className="px-4 py-3 text-right">
          <button type="button" onClick={() => setEditing((v) => !v)} className="text-sm font-medium text-emerald-800 hover:underline">
            {editing ? "Close" : "Edit"}
          </button>
        </td>
      </tr>
      {editing ? (
        <tr className="bg-neutral-50/60">
          <td colSpan={5} className="px-4 py-4">
            <form action={formAction} className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
                Company name
                <input name="name" required maxLength={200} defaultValue={company.name} className={input} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
                Website (optional)
                <input name="website" type="url" placeholder="https://" defaultValue={company.website ?? ""} className={input} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
                GST number (optional)
                <input name="gstNumber" placeholder="29ABCDE1234F1Z5" defaultValue={company.gstNumber ?? ""} className={`${input} uppercase`} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
                Description (optional)
                <textarea name="description" rows={2} defaultValue={company.description ?? ""} className={input} />
              </label>
              <div className="sm:col-span-2">
                <MediaUploadField label="Logo (optional)" name="logoUrl" kind="image" defaultValue={company.logoUrl} />
              </div>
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
