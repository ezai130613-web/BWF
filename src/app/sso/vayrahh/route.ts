import { NextResponse, type NextRequest } from "next/server";
import { AuthError } from "next-auth";
import { signIn } from "@/lib/auth/config";
import { db } from "@/lib/db";
import { ADMIN_ROLE_KEYS } from "@/lib/auth/constants";

/**
 * Landing route for "Client Login" on the VAYRAHH website. The hub sends the person here with a signed token; the NextAuth
 * "vayrahh-hub" provider checks it and signs in an existing account. Redirects use this request's own address, so it works on
 * whatever port or domain the app runs on.
 *
 * Known limitation (login CSRF): the hub starts this with just `?token=…`, so there is no per-browser state to compare. A victim who
 * is tricked into opening a link carrying the ATTACKER's own fresh token is signed in as the attacker. Closing that needs the hub to
 * set a nonce cookie / `state` parameter first — a hub-side change, deliberately not done here. Tokens are single-use and ~60 s.
 */
export async function GET(request: NextRequest) {
  const go = (path: string) => {
    const res = NextResponse.redirect(new URL(path, request.nextUrl.origin), 303);
    res.headers.set("Referrer-Policy", "no-referrer"); // keep the token out of any Referer header
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  const fail = (reason: string) => go(`/admin/login?sso=${encodeURIComponent(reason)}`);

  const token = request.nextUrl.searchParams.get("token") ?? "";
  let result: unknown;
  try {
    result = await signIn("vayrahh-hub", { token, redirect: false });
  } catch (e) {
    if (e instanceof AuthError) return fail(String((e as { code?: string }).code ?? "invalid").replace(/[^a-z-]/g, "").slice(0, 20) || "invalid");
    throw e;
  }
  // With redirect:false a refused sign-in can also come back as an error address instead of an exception.
  if (typeof result === "string" && /[?&]error=/.test(result)) return fail("invalid");

  // Admins go to the admin area (the workspace picker follows from there); members to the member portal.
  // signIn() only succeeds after the token's signature, audience and expiry were checked and the token was redeemed, so reading
  // the email back out of the same token's payload needs no second check — and no second JWKS fetch that could fail and send an
  // admin to the member portal. (auth() can't be used here: the new session cookie isn't visible within the request that sets it.)
  const email = emailFromToken(token);
  const user = email ? await db.user.findUnique({ where: { email }, include: { roles: { include: { role: true } } } }) : null;
  const isAdmin = !!user?.roles.some((r) => ADMIN_ROLE_KEYS.includes(r.role.key));
  return go(isAdmin ? "/admin" : "/member");
}

/** Email claim of an already-verified hub token (lower-cased), or null. */
function emailFromToken(token: string): string | null {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as { email?: unknown };
    return typeof claims.email === "string" && claims.email.trim() ? claims.email.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}
