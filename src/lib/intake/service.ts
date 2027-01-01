/**
 * Loft intake: queue a job by its Nosy Pigeon fingerprint, report its status, and hand over the
 * finished CV and cover letter PDFs. All reads go by fingerprint, so Loft never needs Paper
 * Heron's own ids.
 */
import { and, desc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { pdfFileName } from "@/lib/cv-format";
import { scoreLabel } from "@/lib/dashboard";
import { getLatestMasterCv } from "@/lib/master-cv-store";
import { letterPdf, renderTailored } from "@/lib/tailor/service";
import { usable } from "@/lib/jobs/describe";
import type { IntakeBody } from "./validate";

/** New Loft jobs accepted per rolling hour, so a runaway caller can't flood the queue. */
export const MAX_NEW_JOBS_PER_HOUR = 120;

type Job = typeof schema.jobs.$inferSelect;

export class RateLimited extends Error {}

async function log(action: string, jobId: string | null, detail: unknown) {
  await getDb().insert(schema.events).values({ actor: "system", action, jobId, detail: detail as object });
}

export async function jobByFingerprint(fp: string): Promise<Job | null> {
  const [job] = await getDb().select().from(schema.jobs).where(eq(schema.jobs.pigeonFp, fp)).limit(1);
  return job ?? null;
}

/**
 * Queues the job once. The same fingerprint again returns the existing job unchanged. A job
 * already queued by hand with the same link (and no fingerprint yet) is linked to this
 * fingerprint instead of being added twice.
 */
export async function intakeJob(body: IntakeBody): Promise<{ job: Job; created: boolean }> {
  const db = getDb();
  const existing = await jobByFingerprint(body.fingerprint);
  if (existing) return { job: existing, created: false };

  if (body.link) {
    // A job the owner deleted stays deleted: the same link under a new fingerprint isn't added again.
    const [deleted] = await db
      .select()
      .from(schema.jobs)
      .where(and(eq(schema.jobs.link, body.link), isNotNull(schema.jobs.deletedAt)))
      .limit(1);
    if (deleted) return { job: deleted, created: false };

    const [byLink] = await db
      .update(schema.jobs)
      .set({ pigeonFp: body.fingerprint, pigeonFit: body.pigeon_fit ?? null, updatedAt: new Date() })
      .where(and(eq(schema.jobs.link, body.link), isNull(schema.jobs.pigeonFp)))
      .returning();
    if (byLink) {
      await log("loft_job_linked", byLink.id, { fingerprint: body.fingerprint });
      return { job: byLink, created: false };
    }
  }

  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.source, "loft"), gt(schema.jobs.createdAt, new Date(Date.now() - 3600_000))));
  if (n >= MAX_NEW_JOBS_PER_HOUR) throw new RateLimited(`Paper Heron takes at most ${MAX_NEW_JOBS_PER_HOUR} new Loft jobs an hour.`);

  // onConflictDoNothing covers two calls racing with the same fingerprint.
  const [job] = await db
    .insert(schema.jobs)
    .values({
      pigeonFp: body.fingerprint,
      title: body.title,
      org: body.company || null,
      link: body.link || null,
      adText: body.ad_text ?? "",
      adSource: body.ad_text ? "loft" : null,
      source: "loft",
      pigeonFit: body.pigeon_fit ?? null,
      status: "queued",
    })
    .onConflictDoNothing({ target: schema.jobs.pigeonFp })
    .returning();
  if (!job) {
    const raced = await jobByFingerprint(body.fingerprint);
    if (raced) return { job: raced, created: false };
    throw new Error("The job could not be saved.");
  }
  await log("job_added", job.id, { title: job.title, org: job.org, source: "loft", fingerprint: body.fingerprint, ad_text_chars: job.adText?.length ?? 0 });
  return { job, created: true };
}

/** The CV and letter marked ready (or approved) for a job, newest first. */
async function readyFiles(jobId: string) {
  const db = getDb();
  const [cv] = await db
    .select()
    .from(schema.tailoredCvs)
    .where(and(eq(schema.tailoredCvs.jobId, jobId), inArray(schema.tailoredCvs.state, ["ready", "approved"])))
    .orderBy(desc(schema.tailoredCvs.createdAt))
    .limit(1);
  const [letter] = await db
    .select()
    .from(schema.coverLetters)
    .where(and(eq(schema.coverLetters.jobId, jobId), inArray(schema.coverLetters.state, ["ready", "approved"])))
    .orderBy(desc(schema.coverLetters.createdAt))
    .limit(1);
  return { cv: cv ?? null, letter: letter ?? null };
}

const FILES_STATUSES: Job["status"][] = ["ready", "approved"];

export async function intakeStatus(job: Job, origin: string) {
  const base = `${origin}/api/intake/jobs/${encodeURIComponent(job.pigeonFp ?? "")}`;
  const out: Record<string, unknown> = {
    fingerprint: job.pigeonFp,
    job_id: job.id,
    status: job.deletedAt ? "skipped" : job.status,
    deleted: Boolean(job.deletedAt),
    title: job.title,
    company: job.org,
    description: usable(job.adText) ? "present" : job.needsDescription ? "needs_description" : "missing",
    queued_at: job.createdAt,
    updated_at: job.updatedAt,
    score: null,
    score_label: null,
    files: null,
  };
  if (job.deletedAt || !FILES_STATUSES.includes(job.status)) return out;
  const { cv, letter } = await readyFiles(job.id);
  if (!cv || !letter) return out;
  const [score] = await getDb()
    .select({ score: schema.cvScores.score })
    .from(schema.cvScores)
    .where(eq(schema.cvScores.cvId, cv.id))
    .orderBy(desc(schema.cvScores.createdAt))
    .limit(1);
  if (typeof score?.score === "number") {
    out.score = score.score;
    out.score_label = scoreLabel(score.score);
  }
  const name = (await getLatestMasterCv())?.cv.basics.name ?? "CV";
  out.files = {
    cv: { file_name: pdfFileName(name, job.org ?? undefined, "CV"), url: `${base}/cv` },
    cover_letter: { file_name: pdfFileName(name, job.org ?? undefined, "Cover_Letter"), url: `${base}/cover-letter` },
  };
  return out;
}

/** The PDF bytes for a ready job, or null when the job has no ready file of that kind. */
export async function intakePdf(job: Job, kind: "cv" | "cover-letter"): Promise<{ pdf: Buffer; fileName: string } | null> {
  if (job.deletedAt || !FILES_STATUSES.includes(job.status)) return null;
  const { cv, letter } = await readyFiles(job.id);
  if (kind === "cv") {
    if (!cv) return null;
    const { report, pdf } = await renderTailored(cv.id, "system");
    await log("loft_pdf_fetched", job.id, { kind, cv_id: cv.id });
    return { pdf, fileName: report.fileName };
  }
  if (!letter) return null;
  const { pdf, fileName } = await letterPdf(letter.id);
  await log("loft_pdf_fetched", job.id, { kind, letter_id: letter.id });
  return { pdf, fileName };
}
