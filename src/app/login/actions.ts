"use server";
/** Checks the owner's password and starts a session. */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authConfigured, ownerPasswordHash, SESSION_COOKIE, SESSION_TTL_S } from "@/lib/auth/config";
import { verifyPassword } from "@/lib/auth/password";
import { safeNext } from "@/lib/auth/safe-next";
import { createSessionValue } from "@/lib/auth/session";
import { recordSignIn, signInLocked } from "@/lib/auth/throttle";

export async function signIn(formData: FormData): Promise<void> {
  const next = safeNext(formData.get("next"));
  const back = (error: string) => redirect(`/login?error=${error}&next=${encodeURIComponent(next)}`);
  if (!authConfigured()) back("setup");

  if (await signInLocked()) back("locked");
  const password = String(formData.get("password") ?? "");
  const ok = password.length > 0 && (await verifyPassword(password, ownerPasswordHash()!));
  await recordSignIn(ok);
  if (!ok) back("wrong");

  (await cookies()).set(SESSION_COOKIE, await createSessionValue(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_S,
  });
  redirect(next);
}
