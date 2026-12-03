import Image from "next/image";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";

const SSO_MESSAGES: Record<string, string> = {
  invalid: "That VAYRAHH sign-in link was not valid or has expired. Sign in again from the VAYRAHH website.",
  used: "That VAYRAHH sign-in link was already used. Sign in again from the VAYRAHH website.",
  noaccount: "You are signed in to VAYRAHH, but there is no active BWF account for your email. Ask a BWF administrator to check it.",
  off: "Sign-in through VAYRAHH is not switched on for this app.",
};

async function SsoNotice({ searchParams }: { searchParams: Promise<{ sso?: string }> }) {
  const message = SSO_MESSAGES[(await searchParams).sso ?? ""];
  return message ? <p role="alert" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{message}</p> : null;
}

export default function AdminLoginPage({ searchParams }: { searchParams: Promise<{ sso?: string }> }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl">
        <div className="flex items-center gap-3">
          <Image src="/images/brand/bwf-logo-512.png" alt="Builders World Forum" width={44} height={44} className="h-11 w-11" priority />
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-emerald-800">Builders World Forum</p>
            <h1 className="text-lg font-semibold text-neutral-900">Admin sign in</h1>
          </div>
        </div>
        <Suspense fallback={null}><SsoNotice searchParams={searchParams} /></Suspense>
        <div className="mt-6">
          <Suspense fallback={null}>
            <LoginForm
              providerId="admin-login"
              defaultRedirectTo="/admin"
              forgotPasswordUrl="/admin/reset-password"
              allowUsername
            />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
