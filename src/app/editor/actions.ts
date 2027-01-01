"use server";
/** Saves the editor's copy of the master CV as a new version. */
import { isOwner } from "@/lib/auth/guard";
import { saveMasterCvVersion, type SaveResult } from "@/lib/master-cv-store";

export async function saveMasterCv(doc: unknown, note?: string): Promise<SaveResult> {
  if (!(await isOwner())) return { ok: false, errors: ["Sign in first."] };
  try {
    return await saveMasterCvVersion(doc, { note: note?.trim() || "Saved from the editor", actor: "owner" });
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : String(err)] };
  }
}
