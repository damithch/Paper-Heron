/**
 * Sign-in settings, read from the environment. The owner signs in with GitHub; only the GitHub
 * account whose numeric id is OWNER_GITHUB_ID gets in.
 * - AUTH_SECRET: a long random string (at least 32 characters) that signs the session cookie.
 * - GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET: from the owner's GitHub OAuth app.
 * - OWNER_GITHUB_ID: the owner's numeric GitHub user id (not the login, which can be renamed).
 * - APP_URL (optional): the public address, e.g. https://paper-heron.vercel.app. Used for the
 *   GitHub callback and as the OAuth issuer; without it the request's own address is used.
 * - OAUTH_REDIRECT_HOSTS (optional): hosts an MCP client may send the owner back to after
 *   approving it. Defaults to Claude's own hosts plus localhost.
 *
 * If any of the first four is missing, the app stays locked: local-only on your own computer,
 * and 503 on Vercel (see src/proxy.ts).
 */

export const SESSION_COOKIE = "ph_session";
export const STATE_COOKIE = "ph_gh_state";
/** A session lasts 30 days. */
export const SESSION_TTL_S = 30 * 24 * 3600;

export function authSecret(): string | null {
  const s = process.env.AUTH_SECRET;
  return s && s.length >= 32 ? s : null;
}

export function githubApp(): { clientId: string; clientSecret: string; ownerId: number } | null {
  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  const ownerId = Number(process.env.OWNER_GITHUB_ID);
  if (!clientId || !clientSecret || !Number.isSafeInteger(ownerId) || ownerId <= 0) return null;
  return { clientId, clientSecret, ownerId };
}

export function authConfigured(): boolean {
  return Boolean(authSecret() && githubApp());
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
