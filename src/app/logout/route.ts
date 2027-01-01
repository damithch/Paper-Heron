/** Signs the owner out: POST clears the session cookie and goes back to the sign-in page. */
import { NextResponse } from "next/server";
import { appOrigin, SESSION_COOKIE } from "@/lib/auth/config";

export async function POST(request: Request) {
  const res = NextResponse.redirect(new URL("/login", appOrigin(request)), 303);
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
