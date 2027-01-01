/**
 * The owner's CV photo. It lives only in the database (the `settings` row with key "photo"),
 * never in the repo, because the repo is public. The value is { mime, base64 }.
 *
 * For local tests without a database, PH_PHOTO_FILE can point at a JPEG or PNG on disk.
 */
import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { getDb, hasDatabase, schema } from "@/db/client";

export const PHOTO_SETTING = "photo";
const TTL_MS = 60_000;
let cached: { at: number; value: string | undefined } | undefined;

type Stored = { mime?: string; base64?: string };

/** The photo as a data: URL, or undefined when none is saved. Never throws. */
export async function getPhotoDataUrl(): Promise<string | undefined> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  let value: string | undefined;
  try {
    const file = process.env.PH_PHOTO_FILE;
    if (file) {
      const data = await readFile(file);
      const mime = /\.png$/i.test(file) ? "image/png" : "image/jpeg";
      value = `data:${mime};base64,${data.toString("base64")}`;
    } else if (hasDatabase()) {
      const [row] = await getDb().select().from(schema.settings).where(eq(schema.settings.key, PHOTO_SETTING)).limit(1);
      const v = row?.value as Stored | null | undefined;
      if (v?.base64 && /^image\/(jpeg|png|webp)$/.test(v.mime ?? "")) value = `data:${v.mime};base64,${v.base64}`;
    }
  } catch {
    value = undefined;
  }
  cached = { at: Date.now(), value };
  return value;
}
