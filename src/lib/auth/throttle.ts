/**
 * Slows down password guessing: after 5 wrong passwords in 15 minutes, sign-in is refused until
 * the window passes. Failed attempts are kept in the events table, so this works across
 * serverless instances.
 */
import { and, count, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@/db/client";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

export async function signInLocked(): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ n: count() })
    .from(schema.events)
    .where(and(eq(schema.events.action, "sign_in_failed"), gt(schema.events.at, new Date(Date.now() - WINDOW_MS))));
  return (row?.n ?? 0) >= MAX_FAILURES;
}

export async function recordSignIn(ok: boolean): Promise<void> {
  await getDb()
    .insert(schema.events)
    .values({ actor: ok ? "owner" : "system", action: ok ? "sign_in" : "sign_in_failed", detail: null });
}
