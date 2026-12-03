/**
 * Server-side bridge from a client app to the VAYRAHH hub's ticket API. Copy as-is into the app (e.g. src/server/support-proxy.ts).
 * The app's own /api/support/[...path] route calls forwardSupport() AFTER it has checked its own session, passing the signed-in
 * user's email. The secret client API key never reaches the browser.
 *
 * Env (server only): VAYRAHH_HUB_URL (https; http only for localhost), VAYRAHH_CLIENT_ID, VAYRAHH_CLIENT_API_KEY.
 */

/** The hub address, or "" when missing or not https (plain http is only accepted for localhost development). */
const hub = (): string => {
  const raw = (process.env.VAYRAHH_HUB_URL ?? "").trim().replace(/\/+$/, "");
  if (!raw) return "";
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
    return u.protocol === "https:" || (u.protocol === "http:" && local) ? raw : "";
  } catch {
    return "";
  }
};

export const supportConfigured = () => !!hub() && !!process.env.VAYRAHH_CLIENT_ID && !!process.env.VAYRAHH_CLIENT_API_KEY;

const json = (status: number, error: string) => Response.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store" } });

/** The only query-string keys the ticket pages use (the file upload sends `?name=`). Everything else is dropped, not forwarded. */
const ALLOWED_QUERY_KEYS = new Set(["name"]);
/** Largest request body forwarded (screenshots / voice notes). */
const MAX_BODY_BYTES = 10 * 1024 * 1024;
/** Upstream statuses that must not carry a body (building a Response with one throws). */
const NO_BODY_STATUSES = new Set([204, 205, 304]);
/** Files the support pages show: screenshots, voice notes, PDFs, plain text. Never HTML or SVG. */
const SAFE_FILE_TYPES = new Set([
  "image/png", "image/jpeg", "image/webp", "image/gif",
  "audio/webm", "video/webm", "audio/mp4", "video/mp4", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/ogg", "audio/wav", "audio/x-wav",
  "application/pdf", "text/plain",
]);

/** Reads the request body but stops (and reports `tooBig`) as soon as it passes the limit — an unbounded upload never sits in memory. */
async function readBodyCapped(req: Request): Promise<{ body: Uint8Array } | { tooBig: true }> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return { tooBig: true };
  if (!req.body) return { body: new Uint8Array(0) };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return { tooBig: true };
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { body.set(c, at); at += c.byteLength; }
  return { body };
}

/** A download name that can't break out of the header: letters, digits, dot, dash, underscore, space; at most 100 characters. */
function safeFilename(contentDisposition: string | null): string {
  const m = contentDisposition?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  let name = m?.[1] ?? "";
  try { name = decodeURIComponent(name); } catch { /* keep as is */ }
  name = name.replace(/[^A-Za-z0-9._ -]/g, "_").replace(/^\.+/, "").slice(0, 100).trim();
  return name || "download";
}

export async function forwardSupport(req: Request, path: string[], email: string): Promise<Response> {
  if (!supportConfigured()) return json(503, "Support is not connected yet. Please contact VAYRAHH.");
  // Only the ticket endpoints, only plain path segments.
  if (path[0] !== "tickets" || path.some((s) => !/^[A-Za-z0-9_-]+$/.test(s))) return json(404, "Not found.");

  const mutating = req.method !== "GET" && req.method !== "HEAD";
  if (mutating) {
    // The session cookie is sent automatically by browsers, so refuse requests that did not come from this app's own pages.
    // (`Origin: null` and other unparsable values are refused too, not crashed on.)
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    let originHost: string | null = null;
    try { originHost = origin ? new URL(origin).host : null; } catch { originHost = null; }
    if (!originHost || !host || originHost !== host) return json(403, "This request did not come from the app.");
  }

  let body: Uint8Array | undefined;
  if (mutating) {
    const read = await readBodyCapped(req);
    if ("tooBig" in read) return json(413, "That file is too large (the limit is 10 MB).");
    body = read.body;
  }

  const incoming = new URL(req.url).searchParams;
  const query = new URLSearchParams();
  for (const [k, v] of incoming) if (ALLOWED_QUERY_KEYS.has(k)) query.append(k, v);
  const qs = query.toString();
  const target = `${hub()}/api/app/${path.join("/")}${qs ? `?${qs}` : ""}`;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers: {
        Authorization: `Bearer ${process.env.VAYRAHH_CLIENT_API_KEY}`,
        "X-Vayrahh-Client": process.env.VAYRAHH_CLIENT_ID as string,
        "X-Vayrahh-User": email,
        "Content-Type": req.headers.get("content-type") ?? "application/json",
      },
      body: body as BodyInit | undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return json(502, "Could not reach VAYRAHH support right now. Please try again in a moment.");
  }

  const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  const type = (upstream.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (type === "application/json" || type.endsWith("+json")) {
    headers.set("Content-Type", upstream.headers.get("content-type") ?? "application/json");
  } else if (!NO_BODY_STATUSES.has(upstream.status)) {
    // Anything that isn't JSON is a file from the hub. It is served from THIS site's origin, so it must never run as a page:
    // only known-safe types keep their type, everything is a download, and the sandbox policy neutralises it even if opened.
    headers.set("Content-Type", SAFE_FILE_TYPES.has(type) ? type : "application/octet-stream");
    headers.set("Content-Disposition", `attachment; filename="${safeFilename(upstream.headers.get("content-disposition"))}"`);
    headers.set("Content-Security-Policy", "sandbox");
  }
  const payload = NO_BODY_STATUSES.has(upstream.status) ? null : await upstream.arrayBuffer();
  return new Response(payload, { status: upstream.status, headers });
}
