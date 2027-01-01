/**
 * The owner's session cookie: a small signed value, "payload.signature", where the signature is
 * HMAC-SHA256 with AUTH_SECRET. Uses Web Crypto so the same code runs in the proxy and in routes.
 */
import { authSecret, SESSION_TTL_S } from "./config";

type Session = { sub: "owner"; iat: number; exp: number };

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function createSessionValue(now = Date.now()): Promise<string> {
  const secret = authSecret();
  if (!secret) throw new Error("AUTH_SECRET is not set (it needs at least 32 characters).");
  const iat = Math.floor(now / 1000);
  const payload = b64url(enc.encode(JSON.stringify({ sub: "owner", iat, exp: iat + SESSION_TTL_S } satisfies Session)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

/** True when the cookie value is signed with AUTH_SECRET and not expired. */
export async function verifySessionValue(value: string | undefined | null, now = Date.now()): Promise<boolean> {
  const secret = authSecret();
  if (!secret || !value) return false;
  const [payload, sig, extra] = value.split(".");
  if (!payload || !sig || extra !== undefined) return false;
  try {
    const ok = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(secret),
      fromB64url(sig) as Uint8Array<ArrayBuffer>,
      enc.encode(payload),
    );
    if (!ok) return false;
    const s = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as Session;
    return s.sub === "owner" && typeof s.exp === "number" && s.exp * 1000 > now;
  } catch {
    return false;
  }
}

/** Reads the session cookie from a request's Cookie header. */
export function sessionFromCookieHeader(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === "ph_session") return v.join("=");
  }
  return null;
}

export async function requestHasSession(request: Request): Promise<boolean> {
  return verifySessionValue(sessionFromCookieHeader(request.headers.get("cookie")));
}
