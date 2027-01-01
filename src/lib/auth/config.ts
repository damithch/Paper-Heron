/**
 * Sign-in settings, read from the environment:
 * - AUTH_SECRET: a long random string (at least 32 characters) that signs the session cookie.
 * - OWNER_PASSWORD_HASH: the scrypt hash of the owner's password, made with `npm run auth:hash`.
 * - APP_URL (optional): the public address, e.g. https://paper-heron.vercel.app. Used as the
 *   OAuth issuer; without it the request's own address is used.
 * - OAUTH_REDIRECT_HOSTS (optional): hosts an MCP client may send the owner back to after
 *   approving it. Defaults to Claude's own hosts plus localhost.
 *
 * If AUTH_SECRET or OWNER_PASSWORD_HASH is missing, the app stays local-only (see src/proxy.ts).
 */

export const SESSION_COOKIE = "ph_session";
/** A session lasts 30 days. */
export const SESSION_TTL_S = 30 * 24 * 3600;

export function authSecret(): string | null {
  const s = process.env.AUTH_SECRET;
  return s && s.length >= 32 ? s : null;
}

export function ownerPasswordHash(): string | null {
  return process.env.OWNER_PASSWORD_HASH?.startsWith("scrypt:") ? process.env.OWNER_PASSWORD_HASH : null;
}

export function authConfigured(): boolean {
  return Boolean(authSecret() && ownerPasswordHash());
}

const DEFAULT_REDIRECT_HOSTS = ["claude.ai", "claude.com", "localhost", "127.0.0.1"];

export function allowedRedirectHosts(): string[] {
  const extra = process.env.OAUTH_REDIRECT_HOSTS?.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  return extra?.length ? extra : DEFAULT_REDIRECT_HOSTS;
}

/** The app's public origin, e.g. "https://paper-heron.vercel.app". */
export function appOrigin(request: Request): string {
  const fromEnv = process.env.APP_URL?.replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  return `${proto}://${host}`;
}
