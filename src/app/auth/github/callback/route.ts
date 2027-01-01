/**
 * GitHub sends the owner back here. The state must match the cookie set when sign-in started, and
 * the GitHub account must be OWNER_GITHUB_ID; anyone else is turned away.
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { appOrigin, githubApp, SESSION_COOKIE, SESSION_TTL_S, STATE_COOKIE } from "@/lib/auth/config";
import { githubAccount, recordSignIn } from "@/lib/auth/github";
import { safeNext } from "@/lib/auth/safe-next";
import { createSessionValue } from "@/lib/auth/session";

function sameString(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export async function GET(request: Request) {
  const origin = appOrigin(request);
  const back = (error: string) => {
    const res = NextResponse.redirect(new URL(`/login?error=${error}`, origin), 303);
    res.cookies.set(STATE_COOKIE, "", { path: "/auth/github", maxAge: 0 });
    return res;
  };
  const app = githubApp();
  if (!app) return back("setup");

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const saved = readCookie(request.headers.get("cookie"), STATE_COOKIE);
  const [savedState, savedNext] = saved?.split(".") ?? [];
  if (!code || !state || !savedState || !sameString(state, savedState)) return back("expired");

  const account = await githubAccount({ clientId: app.clientId, clientSecret: app.clientSecret, code, origin }).catch(() => null);
  if (!account) return back("github");
  if (account.id !== app.ownerId) {
    await recordSignIn(false, account.login);
    return back("notowner");
  }
  await recordSignIn(true, account.login);

  const next = safeNext(savedNext ? Buffer.from(savedNext, "base64url").toString("utf8") : "/");
  const res = NextResponse.redirect(new URL(next, origin), 303);
  res.cookies.set(STATE_COOKIE, "", { path: "/auth/github", maxAge: 0 });
  res.cookies.set(SESSION_COOKIE, await createSessionValue(), {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_S,
  });
  return res;
}
