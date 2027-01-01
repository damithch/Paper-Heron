/**
 * Second check inside server actions and route handlers, after src/proxy.ts. When sign-in isn't
 * set up the proxy keeps the app local-only, so local requests are allowed through here too.
 */
import { cookies } from "next/headers";
import { authConfigured, SESSION_COOKIE } from "./config";
import { requestHasSession, verifySessionValue } from "./session";

export async function isOwner(): Promise<boolean> {
  if (!authConfigured()) return !process.env.VERCEL;
  return verifySessionValue((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function requestIsOwner(request: Request): Promise<boolean> {
  if (!authConfigured()) return !process.env.VERCEL;
  return requestHasSession(request);
}
