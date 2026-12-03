import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

/**
 * Sign-in through the VAYRAHH hub. The hub signs a 60-second token with its PRIVATE key; this app holds only the hub's PUBLIC key
 * (fetched from its JWKS), so nothing here can mint a login. Every token is also redeemed with the hub (VAYRAHH_CLIENT_API_KEY),
 * which refuses a second use — so hub sign-in is OFF until that key is set (fail closed, never replayable).
 */
export interface HubClaims { sub: string; email: string; name: string; role: string; permissions: string[]; jti: string; aud: string; exp: number }

type Jwk = JsonWebKey & { kid: string };
let cache: { at: number; keys: Jwk[] } | null = null;
let lastForcedAt = 0;

/** The hub tokens live ~60 s; anything claiming to live much longer is not a token this hub issued. */
const MAX_TOKEN_LIFETIME_MS = 120_000;
/** An unknown `kid` may mean the hub rotated keys — but never refetch the JWKS more often than this (unauthenticated callers can send junk kids). */
const MIN_FORCED_REFRESH_MS = 60_000;

/** The hub address, or "" when it is missing or not https (plain http is only accepted for localhost development). */
function hubBase(): string {
  const raw = (process.env.VAYRAHH_HUB_URL ?? "").trim().replace(/\/+$/, "");
  if (!raw) return "";
  try {
    const u = new URL(raw);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
    if (u.protocol === "https:" || (u.protocol === "http:" && local)) return raw;
  } catch {
    // fall through
  }
  return "";
}
const clientId = () => process.env.VAYRAHH_CLIENT_ID ?? "";

/** Hub sign-in needs the hub address (https), this app's client id AND its secret API key (used to redeem each token once). */
export const hubConfigured = () => !!hubBase() && !!clientId() && !!process.env.VAYRAHH_CLIENT_API_KEY;

async function keys(force = false): Promise<Jwk[]> {
  if (cache && !force && Date.now() - cache.at < 300_000) return cache.keys;
  if (force) {
    // Negative cache: a forced refresh (unknown kid) is allowed at most once a minute; otherwise answer from what we have.
    if (Date.now() - lastForcedAt < MIN_FORCED_REFRESH_MS) return cache?.keys ?? [];
    lastForcedAt = Date.now();
  }
  const res = await fetch(`${hubBase()}/.well-known/jwks.json`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error("hub keys unavailable");
  cache = { at: Date.now(), keys: ((await res.json()) as { keys: Jwk[] }).keys };
  return cache.keys;
}

/** Signature, issuer, audience (this client), expiry and a sane lifetime. Anything wrong returns null. */
export async function verifyHubToken(token: string): Promise<HubClaims | null> {
  if (!hubBase()) return null;
  const [h, p, s] = token.split(".");
  if (!h || !p || !s || token.length > 4000) return null;
  try {
    const header = JSON.parse(Buffer.from(h, "base64url").toString());
    if (header.alg !== "EdDSA") return null;
    const jwk = (await keys()).find((k) => k.kid === header.kid) ?? (await keys(true)).find((k) => k.kid === header.kid); // the key may have rotated
    if (!jwk) return null;
    if (!verify(null, Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(s, "base64url"))) return null;
    const claims = JSON.parse(Buffer.from(p, "base64url").toString()) as HubClaims & { iss: string };
    if (claims.iss !== "vayrahh-hub" || claims.aud !== clientId() || typeof claims.exp !== "number") return null;
    const msLeft = claims.exp * 1000 - Date.now();
    if (msLeft <= 0 || msLeft > MAX_TOKEN_LIFETIME_MS) return null;
    if (typeof claims.email !== "string" || !claims.email.trim()) return null;
    return claims;
  } catch {
    return null;
  }
}

/** One-time use: true only if the hub accepts the token for the first time. */
export async function redeemHubToken(token: string): Promise<boolean> {
  try {
    const res = await fetch(`${hubBase()}/api/sso/redeem`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.VAYRAHH_CLIENT_API_KEY}` },
      body: JSON.stringify({ clientId: clientId(), token }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
