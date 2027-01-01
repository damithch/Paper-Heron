/** Reading and saving master CV versions. Every save is a new version; old ones are kept. */
import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { countCv, duplicateIds, masterCvSchema, type MasterCv } from "@/lib/master-cv-schema";

/** JSON with object keys sorted, so two copies of the same CV compare equal. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

export async function getLatestMasterCv(): Promise<{ version: number; savedAt: Date; cv: MasterCv } | null> {
  const db = getDb();
  const [latest] = await db.select().from(schema.masterCv).orderBy(desc(schema.masterCv.version)).limit(1);
  if (!latest) return null;
  return { version: latest.version, savedAt: latest.createdAt, cv: masterCvSchema.parse(latest.doc) };
}

export type SaveResult =
  | { ok: true; version: number; changed: boolean }
  | { ok: false; errors: string[] };

/** Validates a master CV and saves it as the next version, unless it matches the latest one. */
export async function saveMasterCvVersion(
  doc: unknown,
  opts: { note?: string; actor?: "owner" | "claude" } = {},
): Promise<SaveResult> {
  const parsed = masterCvSchema.safeParse(doc);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "file"}: ${i.message}`) };
  }
  const cv = parsed.data;
  const dupes = duplicateIds(cv);
  if (dupes.length) return { ok: false, errors: [`Duplicate ids: ${dupes.join(", ")}`] };

  const db = getDb();
  const [latest] = await db.select().from(schema.masterCv).orderBy(desc(schema.masterCv.version)).limit(1);
  if (latest && stableJson(latest.doc) === stableJson(cv)) return { ok: true, version: latest.version, changed: false };

  const version = (latest?.version ?? 0) + 1;
  await db.insert(schema.masterCv).values({ version, doc: cv, note: opts.note ?? null });
  await db
    .insert(schema.events)
    .values({ actor: opts.actor ?? "owner", action: "master_cv_saved", detail: { version, counts: countCv(cv), note: opts.note } });
  return { ok: true, version, changed: true };
}
