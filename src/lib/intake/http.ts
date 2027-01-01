/** Shared bits for the Loft intake routes. */
import { NextResponse } from "next/server";
import { checkIntakeAuth } from "./auth";
import { FINGERPRINT_PATTERN } from "./validate";

const NO_STORE = { "Cache-Control": "no-store" };

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/** Returns a response to send back when the caller isn't allowed in, otherwise null. */
export function denyUnlessLoft(request: Request): NextResponse | null {
  const auth = checkIntakeAuth(request);
  if (auth === "closed") return json({ error: "intake_closed", message: "The Loft intake isn't set up on this server." }, 503);
  if (auth === "denied") {
    return NextResponse.json(
      { error: "unauthorized", message: "Send Authorization: Bearer <LOFT_INTAKE_SECRET>." },
      { status: 401, headers: { ...NO_STORE, "WWW-Authenticate": 'Bearer realm="paper-heron-intake"' } },
    );
  }
  return null;
}

export function badFingerprint(fp: string): NextResponse | null {
  return FINGERPRINT_PATTERN.test(fp) ? null : json({ error: "bad_fingerprint", message: "That isn't a valid fingerprint." }, 400);
}
