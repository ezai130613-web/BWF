import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { MARKETING_ENABLED } from "@/lib/marketing/enabled";
import { ADMIN_ROLE_KEYS, MEMBER_ROLE_KEYS, WORKSPACE_HOME, fixedWorkspaceFor } from "@/lib/auth/constants";

// Next.js 16 renamed `middleware.ts` -> `proxy.ts` (same behavior, defaults
// to the Node.js runtime now, which is what lets this safely wrap
// next-auth's `auth()` — see docs/ARCHITECTURE.md).
//
// Phase 11 extends this to /member/** alongside /admin/**, and makes both
// branches role-aware rather than just checking "is someone logged in".
// Before Phase 11 that was equivalent (the only sessions that existed were
// admin ones); now that members share the same session mechanism, generic
// isLoggedIn is wrong in two ways: it would let a signed-in Member's request
// pass through to /admin instead of bouncing at the edge, and — the bug this
// caught in testing — a Member landing on /admin/login while already
// logged-in-as-a-non-admin would get redirected back to /admin by this
// generic check, which requireAdminSession() would then redirect away from
// again, an infinite loop. Checking the actual role on each branch fixes
// both.
export default auth((request) => {
  const { pathname } = request.nextUrl;
  const roles = request.auth?.user?.roles ?? [];
  const hasAdminRole = roles.some((role) => ADMIN_ROLE_KEYS.includes(role));
  const hasMemberRole = roles.some((role) => MEMBER_ROLE_KEYS.includes(role));

  const isAdminRoute = pathname.startsWith("/admin");
  // Phase 13 — /admin/reset-password must be reachable the same way
  // /admin/login is: by definition, someone hitting it doesn't have a valid
  // session yet (that's the whole point of a password reset).
  const isAdminPublicAuthPage = pathname === "/admin/login" || pathname === "/admin/reset-password";
  if (isAdminRoute) {
    // Marketing Admin is switched off (src/lib/marketing/enabled.ts): every
    // /admin/marketing URL is a plain 404 for everyone, signed in or not.
    // Server Actions posted from these pages die here too (the actions
    // themselves are additionally gated by the stripped permission).
    if (!MARKETING_ENABLED && (pathname === "/admin/marketing" || pathname.startsWith("/admin/marketing/"))) {
      return new NextResponse("Not found", { status: 404 });
    }
    const adminMustActivate = hasAdminRole && Boolean(request.auth?.user?.mustActivate);
    if (adminMustActivate && pathname !== "/admin/activate") {
      return NextResponse.redirect(new URL("/admin/activate", request.nextUrl.origin));
    }
    if (pathname === "/admin/activate") {
      return hasAdminRole && adminMustActivate
        ? NextResponse.next()
        : NextResponse.redirect(new URL(hasAdminRole ? "/admin" : "/admin/login", request.nextUrl.origin));
    }
    if (!hasAdminRole && !isAdminPublicAuthPage) {
      const loginUrl = new URL("/admin/login", request.nextUrl.origin);
      loginUrl.searchParams.set("from", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (hasAdminRole && isAdminPublicAuthPage) {
      return NextResponse.redirect(new URL("/admin", request.nextUrl.origin));
    }

    // Phase 20 Batch 4 — two-workspace split (Website Admin / Member
    // Performance Admin). Only Super/Central Admin hold any blanket
    // permission at all (Chapter Admin is entirely requireChapterAccess()-
    // scoped across both buckets already, per prisma/seed.ts's
    // `CHAPTER_ADMIN: []`) — forcing them to pick one workspace would hide
    // half of what they can already do today, so they never see this and
    // the cookie is simply never checked for them. Role is available
    // directly on the JWT, no DB round-trip needed for this check.
    // Phase 29 — an Accounts Department login has exactly one workspace, so
    // the dashboard and the picker both just send them straight to it.
    // 2026-10-03 — Website/Membership/Marketing Admin work the same way.
    const fixedWorkspace = hasAdminRole ? fixedWorkspaceFor(roles) : null;
    if (
      fixedWorkspace &&
      (pathname === "/admin/workspace" || (pathname === "/admin" && WORKSPACE_HOME[fixedWorkspace] !== "/admin"))
    ) {
      return NextResponse.redirect(new URL(WORKSPACE_HOME[fixedWorkspace], request.nextUrl.origin));
    }

    // A Marketing-Admin-only login has nowhere to go while Marketing is
    // off: everything funnels to the static "currently disabled" page
    // (which itself is never redirected -> no loop).
    if (
      hasAdminRole &&
      !MARKETING_ENABLED &&
      fixedWorkspace === "marketing" &&
      !isAdminPublicAuthPage &&
      pathname !== "/admin/disabled"
    ) {
      return NextResponse.redirect(new URL("/admin/disabled", request.nextUrl.origin));
    }

    const needsWorkspaceChoice = roles.includes("SUPER_ADMIN") || roles.includes("CENTRAL_ADMIN");
    const isWorkspacePicker = pathname === "/admin/workspace";
    if (hasAdminRole && needsWorkspaceChoice && !isAdminPublicAuthPage && !isWorkspacePicker) {
      const hasWorkspaceCookie = request.cookies.has("bwf_admin_workspace");
      if (!hasWorkspaceCookie) {
        return NextResponse.redirect(new URL("/admin/workspace", request.nextUrl.origin));
      }
    }
  }

  const isMemberRoute = pathname.startsWith("/member");
  const isMemberPublicAuthPage = pathname === "/member/login" || pathname === "/member/reset-password";
  if (isMemberRoute) {
    if (!hasMemberRole && !isMemberPublicAuthPage) {
      const loginUrl = new URL("/member/login", request.nextUrl.origin);
      // Keep the query too — admin-shared payment links are
      // /member/payments?type=membership and must land on the right tab.
      loginUrl.searchParams.set("from", `${pathname}${request.nextUrl.search}`);
      return NextResponse.redirect(loginUrl);
    }
    // 2026-10-03 — a member signed in with bulk-issued temporary
    // credentials must verify an email and set a private password before
    // anything else in the portal. requireMemberProfile() enforces the same
    // rule server-side; this is the fast-path redirect.
    const isActivatePage = pathname === "/member/activate";
    const mustActivate = Boolean(request.auth?.user?.mustActivate);
    if (hasMemberRole && mustActivate && !isActivatePage) {
      return NextResponse.redirect(new URL("/member/activate", request.nextUrl.origin));
    }
    if (hasMemberRole && !mustActivate && isActivatePage) {
      return NextResponse.redirect(new URL("/member", request.nextUrl.origin));
    }
    if (hasMemberRole && isMemberPublicAuthPage) {
      return NextResponse.redirect(new URL(mustActivate ? "/member/activate" : "/member", request.nextUrl.origin));
    }
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/admin/:path*", "/member/:path*"],
};
