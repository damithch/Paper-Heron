"use server";
/** Saves the editor's copy of the master CV as a new version. */
import { saveMasterCvVersion, type SaveResult } from "@/lib/master-cv-store";

export async function saveMasterCv(doc: unknown, note?: string): Promise<SaveResult> {
  try {
    return await saveMasterCvVersion(doc, { note: note?.trim() || "Saved from the editor", actor: "owner" });
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }
}
