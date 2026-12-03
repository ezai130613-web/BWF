"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createMemberLogin, toggleMemberPortalAccess, type MemberLoginResult } from "@/app/admin/(dashboard)/members/actions";
import { ResetPasswordButton, type PasswordSetInfo } from "@/components/admin/reset-password-dialog";
import { ReauthGuard } from "@/components/admin/reauth-guard";

/**
 * Member portal login on the member's admin page (2026-10-03): one click
 * creates the next BWFCC username for the chapter with the shared temporary
 * password; the member verifies an email and sets their own password on
 * first sign-in.
 */
export function MemberPortalAccess({
  memberId,
  memberName,
  memberStatus,
  linkedUser,
}: {
  memberId: string;
  memberName: string;
  memberStatus: string;
  linkedUser: { email: string | null; username: string | null; status: string; mustChangePassword: boolean } | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<MemberLoginResult | null>(null);
  const [passwordSet, setPasswordSet] = useState<PasswordSetInfo | null>(null);

  function run(action: () => Promise<MemberLoginResult>) {
    setResult(null);
    setPasswordSet(null);
    startTransition(async () => {
      const r = await action();
      setResult(r);
      if (!r.error) router.refresh();
    });
  }

  const issued = result && !result.error && result.username ? (
    <div className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
      Share with the member — Username: <span className="font-mono font-semibold">{result.username}</span> · Temporary password:{" "}
      <span className="font-mono font-semibold">{result.password}</span>
      <p className="mt-1 text-xs text-emerald-800">
        On first sign-in at /member/login they verify their email and choose their own password.
      </p>
    </div>
  ) : null;
  const passwordNotice = passwordSet ? (
    <div className="rounded-md border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
      {passwordSet.created ? "Login created. " : "Password reset. "}Give the member — Username:{" "}
      <span className="font-mono font-semibold">{passwordSet.username ?? "—"}</span> · Temporary password:{" "}
      <span className="font-mono font-semibold">{passwordSet.password}</span>
      <p className="mt-1 text-xs text-emerald-800">After signing in at /member/login they must choose their own password.</p>
    </div>
  ) : null;
  const error = result?.error ? <p className="text-sm text-red-600">{result.error}</p> : null;

  if (linkedUser) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200/80 bg-white shadow-sm p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-neutral-900">
              Portal login: {[linkedUser.username, linkedUser.email].filter(Boolean).join(" · ") || "—"}
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Status:{" "}
              <span className={linkedUser.status === "ACTIVE" ? "text-emerald-700" : "text-red-700"}>{linkedUser.status}</span>
              {linkedUser.mustChangePassword ? (
                <span className="ml-2 text-amber-700">· Temporary password — member hasn&rsquo;t activated yet</span>
              ) : (
                <span className="ml-2 text-emerald-700">· Activated</span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <ReauthGuard><ResetPasswordButton memberId={memberId} memberName={memberName} hasLogin onDone={setPasswordSet} /></ReauthGuard>
            <form action={toggleMemberPortalAccess.bind(null, memberId)}>
              <button type="submit" className="text-sm text-neutral-500 hover:text-emerald-800">
                {linkedUser.status === "ACTIVE" ? "Revoke access" : "Restore access"}
              </button>
            </form>
          </div>
        </div>
        {issued}
        {passwordNotice}
        {error}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200/80 bg-white shadow-sm p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900">Member portal login</h2>
          <p className="mt-1 text-xs text-neutral-500">
            Creates the next username for this member&rsquo;s chapter (Chapter 1 → BWFCC1xx, Chapter 2 → BWFCC2xx…) and a one-time temporary password shown here once.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ReauthGuard><ResetPasswordButton memberId={memberId} memberName={memberName} hasLogin={false} onDone={setPasswordSet} /></ReauthGuard>
          <button
            type="button"
            disabled={pending || memberStatus !== "ACTIVE"}
            onClick={() => run(() => createMemberLogin(memberId))}
            className="rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending ? "Creating…" : "Create login"}
          </button>
        </div>
      </div>
      {memberStatus !== "ACTIVE" ? <p className="text-xs text-amber-700">Only active members can be given a login.</p> : null}
      {issued}
      {passwordNotice}
      {error}
    </div>
  );
}
