import { auth } from "@/lib/auth/config";
import { ADMIN_ROLE_KEYS } from "@/lib/auth/constants";
import { forwardSupport } from "@/lib/support-proxy";

/** "Raise a Query" back end: checks the BWF admin session here, then forwards to the VAYRAHH hub with this app's key. */
async function handle(request: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const session = await auth();
  if (!session?.user || !session.user.roles.some((r) => ADMIN_ROLE_KEYS.includes(r))) return Response.json({ ok: false, error: "Please sign in again." }, { status: 401 });
  // The page proxy doesn't cover /api, so a login that still has to choose its own password (a temporary one) is refused here too.
  if (session.user.mustActivate) return Response.json({ ok: false, error: "Set your new password first, then try again." }, { status: 403 });
  const email = session.user.email;
  if (!email) return Response.json({ ok: false, error: "Your account has no email address, so support cannot match it. Ask VAYRAHH to link your email." }, { status: 403 });
  return forwardSupport(request, (await ctx.params).path, email);
}
export { handle as GET, handle as POST, handle as PATCH, handle as PUT };
