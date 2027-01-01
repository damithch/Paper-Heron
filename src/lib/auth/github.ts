/**
 * GitHub sign-in for the owner. Only the account whose numeric id matches OWNER_GITHUB_ID gets a
 * session; the GitHub access token is used once to read the account and then dropped.
 *
 * GITHUB_TEST_BASE and GITHUB_TEST_API (off Vercel only) point the flow at a local stand-in
 * server for tests.
 */
import { getDb, schema } from "@/db/client";

const onVercel = Boolean(process.env.VERCEL);
export const GITHUB_WEB = (!onVercel && process.env.GITHUB_TEST_BASE) || "https://github.com";
const GITHUB_API = (!onVercel && process.env.GITHUB_TEST_API) || "https://api.github.com";

export const callbackUrl = (origin: string) => `${origin}/auth/github/callback`;

export function authorizeUrl(opts: { clientId: string; origin: string; state: string }): string {
  const url = new URL("/login/oauth/authorize", GITHUB_WEB);
  url.searchParams.set("client_id", opts.clientId);
  url.searchParams.set("redirect_uri", callbackUrl(opts.origin));
  url.searchParams.set("state", opts.state);
  url.searchParams.set("scope", "");
  url.searchParams.set("allow_signup", "false");
  return url.toString();
}

/** Exchanges the code and returns the GitHub account's id and login, or null. */
export async function githubAccount(opts: { clientId: string; clientSecret: string; code: string; origin: string }) {
  const tokenRes = await fetch(new URL("/login/oauth/access_token", GITHUB_WEB), {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: opts.clientId, client_secret: opts.clientSecret, code: opts.code, redirect_uri: callbackUrl(opts.origin) }),
    cache: "no-store",
  });
  const token = (await tokenRes.json().catch(() => ({}))) as { access_token?: string };
  if (!token.access_token) return null;
  const userRes = await fetch(new URL("/user", GITHUB_API), {
    headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "paper-heron" },
    cache: "no-store",
  });
  if (!userRes.ok) return null;
  const user = (await userRes.json()) as { id?: number; login?: string };
  return typeof user.id === "number" ? { id: user.id, login: user.login ?? "" } : null;
}

export async function recordSignIn(ok: boolean, login: string): Promise<void> {
  await getDb()
    .insert(schema.events)
    .values({ actor: ok ? "owner" : "system", action: ok ? "sign_in" : "sign_in_refused", detail: { github_login: login.slice(0, 60) } });
}
