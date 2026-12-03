"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setMemberManualPassword } from "@/app/admin/(dashboard)/members/actions";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";

export type PasswordSetInfo = { username?: string; password: string; created: boolean };

const inputClass =
  "w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm font-normal text-neutral-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15";

/**
 * "Reset password" for any member: step 1 asks "are you sure?", step 2 asks the
 * admin to type a temporary password by hand (4+ characters, anything goes).
 * The member must choose their own password after signing in with it.
 */
export function ResetPasswordButton({
  memberId,
  memberName,
  hasLogin,
  onDone,
}: {
  memberId: string;
  memberName: string;
  hasLogin: boolean;
  onDone: (info: PasswordSetInfo) => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"closed" | "confirm" | "type">("closed");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    if (pending) return;
    setStep("closed");
    setPassword("");
    setAgain("");
    setShow(false);
    setError(null);
  }

  function save() {
    setError(null);
    startTransition(async () => {
      const result = await setMemberManualPassword(memberId, password, again);
      if (result.error) {
        setError(result.error);
        return;
      }
      onDone({ username: result.username, password, created: Boolean(result.created) });
      setStep("closed");
      setPassword("");
      setAgain("");
      setShow(false);
      router.refresh();
    });
  }

  const tooShort = password.length < 4;

  return (
    <>
      <button
        type="button"
        onClick={() => setStep("confirm")}
        className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:border-emerald-700 hover:text-emerald-800"
      >
        Reset password
      </button>

      <ConfirmDialog open={step === "confirm"} onClose={close} title="Reset password?">
        <p className="text-sm text-neutral-600">
          Are you sure you want to reset the password for <strong>{memberName}</strong>?{" "}
          {hasLogin
            ? "Their current password will stop working and they will be signed out everywhere."
            : "They don't have a login yet — one will be created for them."}
        </p>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={close} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700 hover:border-neutral-400">
            Cancel
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => setStep("type")}
            className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            Yes, reset
          </button>
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={step === "type"} onClose={close} title="Set a temporary password">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!tooShort) save();
          }}
          className="flex flex-col gap-4"
        >
          <p className="text-sm text-neutral-600">
            Type a temporary password for <strong>{memberName}</strong> and give it to them. At least 4 characters — letters, numbers or
            both. After signing in with it they must choose their own password.
          </p>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
            Temporary password
            <input
              autoFocus
              type={show ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              maxLength={128}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
            Type it again (optional)
            <input
              type={show ? "text" : "password"}
              value={again}
              onChange={(e) => setAgain(e.target.value)}
              autoComplete="new-password"
              maxLength={128}
              className={inputClass}
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4 accent-emerald-800" />
            Show password
          </label>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={close} className="rounded-lg border border-neutral-300 px-4 py-2 text-sm text-neutral-700 hover:border-neutral-400">
              Cancel
            </button>
            <button
              type="submit"
              disabled={tooShort || pending}
              className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40"
            >
              {pending ? "Saving…" : "Save password"}
            </button>
          </div>
        </form>
      </ConfirmDialog>
    </>
  );
}
