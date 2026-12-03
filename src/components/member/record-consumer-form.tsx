"use client";

import { useActionState, useEffect, useRef } from "react";
import { ShoppingBag } from "lucide-react";
import { recordConsumer } from "@/app/member/(portal)/consumers/actions";
import { ActivityFormShell } from "@/components/member/activity-form-shell";
import { Field, inputClass } from "@/components/member/ui";

const initialState: { error?: string; success?: boolean } = {};

export function RecordConsumerForm() {
  const [state, formAction, pending] = useActionState(recordConsumer, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.success) formRef.current?.reset();
  }, [state]);

  return (
    <ActivityFormShell
      icon={ShoppingBag}
      title="Record a Consumer"
      description="An end consumer — someone with a real construction requirement, not a prospective member — that you are introducing to BWF."
      formRef={formRef}
      action={formAction}
      pending={pending}
      error={state?.error}
      success={state?.success && "Consumer recorded."}
      submitLabel="Record Consumer"
    >
      <Field label="Consumer's name" htmlFor="cons-name">
        <input id="cons-name" name="name" required className={inputClass} />
      </Field>
      <Field label="Mobile number" htmlFor="cons-phone">
        <input id="cons-phone" name="phone" type="tel" required className={inputClass} />
      </Field>
      <Field label="Email (optional)" htmlFor="cons-email">
        <input id="cons-email" name="email" type="email" className={inputClass} />
      </Field>
      <Field label="Site / project they are working on" htmlFor="cons-site">
        <input id="cons-site" name="siteProject" required placeholder="e.g. 3-storey residence, Anna Nagar" className={inputClass} />
      </Field>
    </ActivityFormShell>
  );
}
