/**
 * The shared secret Loft (Nosy Pigeon's web app) sends on every intake call, as
 * `Authorization: Bearer <LOFT_INTAKE_SECRET>`. It lives only in Vercel (and Loft's own env),
 * never in git. Without a secret of at least 32 characters the intake stays closed.
 */
import { createHash, timingSafeEqual } from "node:crypto";

export function intakeSecret(): string | null {
  const s = process.env.LOFT_INTAKE_SECRET?.trim();
  return s && s.length >= 32 ? s : null;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** "ok", "closed" (no secret set on this server) or "denied" (missing or wrong token). */
export function checkIntakeAuth(request: Request): "ok" | "closed" | "denied" {
  const secret = intakeSecret();
  if (!secret) return "closed";
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) return "denied";
  // Compare fixed-length digests so the check takes the same time whatever was sent.
  return timingSafeEqual(digest(match[1]), digest(secret)) ? "ok" : "denied";
}
