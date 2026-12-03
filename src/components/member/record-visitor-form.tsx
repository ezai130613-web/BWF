"use client";

import { useActionState, useEffect, useRef } from "react";
import { UserPlus } from "lucide-react";
import { recordVisitor } from "@/app/member/(portal)/visitors/actions";
import { ActivityFormShell } from "@/components/member/activity-form-shell";
import { Field, inputClass } from "@/components/member/ui";

const initialState: { error?: string; success?: boolean } = {};

export function RecordVisitorForm() {
  const [state, formAction, pending] = useActionState(recordVisitor, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.success) formRef.current?.reset();
  }, [state]);

  return (
    <ActivityFormShell
      icon={UserPlus}
      title="Record a Visitor"
      description="Someone you invited who could become a BWF member."
      formRef={formRef}
      action={formAction}
      pending={pending}
      error={state?.error}
      success={state?.success && "Visitor recorded."}
      submitLabel="Record Visitor"
    >
      <Field label="Visitor's name" htmlFor="vis-name">
        <input id="vis-name" name="name" required className={inputClass} />
      </Field>
      <Field label="Mobile number" htmlFor="vis-phone">
        <input id="vis-phone" name="phone" type="tel" required className={inputClass} />
      </Field>
      <Field label="Company name" htmlFor="vis-company">
        <input id="vis-company" name="companyName" required className={inputClass} />
      </Field>
      <Field label="What does the company do?" htmlFor="vis-activity">
        <input id="vis-activity" name="businessActivity" required placeholder="e.g. Interior contractor" className={inputClass} />
      </Field>
      <Field label="Email (optional)" htmlFor="vis-email">
        <input id="vis-email" name="email" type="email" className={inputClass} />
      </Field>
      <Field label="Description / what they deal with (optional)" htmlFor="vis-desc" className="md:col-span-2">
        <textarea id="vis-desc" name="description" rows={3} className={inputClass} />
      </Field>
    </ActivityFormShell>
  );
}
