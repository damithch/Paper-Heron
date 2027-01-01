/**
 * Database connection. Neon URLs use Neon's HTTP driver (good for Vercel functions);
 * any other Postgres URL (for example a local one) uses the plain `pg` driver.
 */
import { neon } from "@neondatabase/serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let cached: { db: Db; close: () => Promise<void> } | undefined;

export function isNeonUrl(url: string): boolean {
  try {
    return new URL(url).hostname.endsWith(".neon.tech");
  } catch {
    return false;
  }
}

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getDb(): Db {
  if (cached) return cached.db;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");

  if (isNeonUrl(url)) {
    const db = drizzleNeon(neon(url), { schema }) as unknown as Db;
    cached = { db, close: async () => {} };
  } else {
    const pool = new Pool({ connectionString: url });
    const db = drizzlePg(pool, { schema }) as unknown as Db;
    cached = { db, close: () => pool.end() };
  }
  return cached.db;
}

/** Scripts call this at the end so a local pool doesn't keep the process open. */
export async function closeDb(): Promise<void> {
  await cached?.close();
  cached = undefined;
}

export { schema };
