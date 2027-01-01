/**
 * Keeps each job's description filled in: when a job has no usable ad text but has a link, the
 * link is read (see describe.ts). Success saves the text with ad_source "fetched"; failure marks
 * the job needs_description so the dashboard and the hourly check can ask the owner to paste it.
 */
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { MAX_DESCRIPTION_CHARS, readJobDescription, tidy, usable } from "./describe";

type Actor = "claude" | "owner" | "check" | "system";

async function log(actor: Actor, action: string, jobId: string, detail: unknown) {
  await getDb().insert(schema.events).values({ actor, action, jobId, detail: detail as object });
}

export type EnsureResult =
  | { status: "had_text"; chars: number; ad_source: string | null }
  | { status: "fetched"; chars: number; via: string }
  | { status: "needs_description"; reason: string };

/** Reads the job's link when its ad text is missing or too short. force re-reads even when text is there. */
export async function ensureJobDescription(jobId: string, opts: { actor?: Actor; force?: boolean; render?: boolean } = {}): Promise<EnsureResult> {
  const db = getDb();
  const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId)).limit(1);
  if (!job) throw new Error(`No job has the id ${jobId}.`);
  if (!opts.force && usable(job.adText)) {
    if (job.needsDescription) await db.update(schema.jobs).set({ needsDescription: false, adFetchNote: null }).where(eq(schema.jobs.id, jobId));
    return { status: "had_text", chars: job.adText!.length, ad_source: job.adSource };
  }
  if (!job.link) {
    const reason = "The job has no description and no link to read it from.";
    await db.update(schema.jobs).set({ needsDescription: true, adFetchNote: reason, updatedAt: new Date() }).where(eq(schema.jobs.id, jobId));
    await log(opts.actor ?? "system", "description_missing", jobId, { reason });
    return { status: "needs_description", reason };
  }
  const got = await readJobDescription(job.link, { render: opts.render });
  if (got.ok) {
    await db
      .update(schema.jobs)
      .set({ adText: got.text, adSource: "fetched", needsDescription: false, adFetchNote: null, updatedAt: new Date() })
      .where(eq(schema.jobs.id, jobId));
    await log(opts.actor ?? "system", "description_fetched", jobId, { via: got.via, chars: got.text.length });
    return { status: "fetched", chars: got.text.length, via: got.via };
  }
  // Keep whatever short text came with the job; just flag it.
  await db.update(schema.jobs).set({ needsDescription: true, adFetchNote: got.reason.slice(0, 500), updatedAt: new Date() }).where(eq(schema.jobs.id, jobId));
  await log(opts.actor ?? "system", "description_fetch_failed", jobId, { reason: got.reason });
  return { status: "needs_description", reason: got.reason };
}

/** Saves a description the owner pasted onto an existing job and clears the flag. */
export async function setJobAdText(jobId: string, text: string, actor: Actor = "claude") {
  const clean = tidy(text.replace(/\r\n?/g, "\n")).slice(0, MAX_DESCRIPTION_CHARS);
  const db = getDb();
  const [job] = await db
    .update(schema.jobs)
    .set({ adText: clean, adSource: "pasted", needsDescription: false, adFetchNote: null, updatedAt: new Date() })
    .where(eq(schema.jobs.id, jobId))
    .returning();
  if (!job) throw new Error(`No job has the id ${jobId}.`);
  await log(actor, "description_pasted", jobId, { chars: clean.length });
  return job;
}
