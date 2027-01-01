/** Starts GitHub sign-in: a random state goes in a short-lived cookie and to GitHub. */
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { appOrigin, githubApp, STATE_COOKIE, authConfigured } from "@/lib/auth/config";
import { authorizeUrl } from "@/lib/auth/github";
import { safeNext } from "@/lib/auth/safe-next";

export async function GET(request: Request) {
  const origin = appOrigin(request);
  const app = githubApp();
  if (!authConfigured() || !app) return NextResponse.redirect(new URL("/login?error=setup", origin), 303);
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl({ clientId: app.clientId, origin, state }), 303);
  res.cookies.set(STATE_COOKIE, `${state}.${Buffer.from(next).toString("base64url")}`, {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/auth/github",
    maxAge: 600,
  });
  return res;
}
