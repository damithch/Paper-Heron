/**
 * Deleting a job from the dashboard. A delete is soft at first: the job disappears everywhere and
 * can be brought back with Undo. Once the undo window has passed, the job's CVs, letters, saved
 * terms, skill-gap rows and ad text are removed for good. The job row itself stays as a tombstone
 * (title, company, link, fingerprint, deleted_at) so Loft can't add the same job again.
 */
import { and, eq, inArray, isNotNull, lt } from "drizzle-orm";
import { getDb, schema } from "@/db/client";

/** How long Undo works, in milliseconds. The toast shows 8 seconds; the server allows a little more. */
export const UNDO_WINDOW_MS = 2 * 60 * 1000;

async function log(action: string, jobId: string, detail: unknown) {
  await getDb().insert(schema.events).values({ actor: "owner", action, jobId, detail: detail as object });
}

export async function softDeleteJob(jobId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) throw new Error("Not a job id.");
  const [job] = await getDb()
    .update(schema.jobs)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.jobs.id, jobId))
    .returning({ id: schema.jobs.id, title: schema.jobs.title, org: schema.jobs.org });
  if (!job) throw new Error("That job doesn't exist.");
  await log("job_deleted", jobId, { title: job.title, org: job.org });
  return job;
}

/** Undo: works until the job's files are purged. */
export async function restoreJob(jobId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) throw new Error("Not a job id.");
  const db = getDb();
  const [row] = await db.select({ deletedAt: schema.jobs.deletedAt }).from(schema.jobs).where(eq(schema.jobs.id, jobId)).limit(1);
  if (!row) throw new Error("That job doesn't exist.");
  if (!row.deletedAt) return { restored: false as const, reason: "not_deleted" };
  if (Date.now() - row.deletedAt.getTime() > UNDO_WINDOW_MS) return { restored: false as const, reason: "too_late" };
  const [job] = await db
    .update(schema.jobs)
    .set({ deletedAt: null, updatedAt: new Date() })
    .where(eq(schema.jobs.id, jobId))
    .returning({ id: schema.jobs.id, title: schema.jobs.title });
  await log("job_restored", jobId, { title: job.title });
  return { restored: true as const, title: job.title };
}

/** Removes the files of jobs deleted longer ago than the undo window. Safe to call often. */
export async function purgeDeletedJobs(): Promise<number> {
  const db = getDb();
  const cutoff = new Date(Date.now() - UNDO_WINDOW_MS);
  const due = await db
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(and(isNotNull(schema.jobs.deletedAt), lt(schema.jobs.deletedAt, cutoff), isNotNull(schema.jobs.adText)));
  if (!due.length) return 0;
  const ids = due.map((d) => d.id);
  await db.delete(schema.skillGaps).where(inArray(schema.skillGaps.jobId, ids));
  await db.delete(schema.jobTerms).where(inArray(schema.jobTerms.jobId, ids));
  await db.delete(schema.coverLetters).where(inArray(schema.coverLetters.jobId, ids));
  await db.delete(schema.tailoredCvs).where(inArray(schema.tailoredCvs.jobId, ids));
  await db.update(schema.jobs).set({ adText: null, adFetchNote: null }).where(inArray(schema.jobs.id, ids));
  return ids.length;
}
