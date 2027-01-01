/**
 * Database side of tailoring: jobs, terms, tailored CVs, scores and cover letters.
 * The MCP tools and the PDF routes call these functions; the rules live in build.ts, score.ts
 * and letter.ts, so no caller can skip them.
 */
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { pdfFileName } from "@/lib/cv-format";
import { masterCvSchema, type MasterCv } from "@/lib/master-cv-schema";
import { getLatestMasterCv } from "@/lib/master-cv-store";
import { renderCv, type RenderResult } from "@/lib/pdf/render-cv";
import { cvModel } from "@/templates/heron-classic";
import { defaultTemplateKey, getTemplate, type RenderOptions } from "@/templates";
import { buildTailoredCv, tailorInput, type Rewrite, type TailorInput } from "./build";
import { checkLetter, renderLetter } from "./letter";
import { gapRows, recordGaps } from "@/lib/skill-gaps";
import { scoreCv, type ScoreResult } from "./score";
import { AliasIndex, buildEvidence, starterRows, type AliasRow, type Term } from "./skills";

/** Two rounds of improvement after the first CV: at most three tailored CVs per job. */
export const MAX_CVS_PER_JOB = 3;

type Actor = "claude" | "owner" | "check" | "system";

export class ToolError extends Error {}

async function log(actor: Actor, action: string, jobId: string | null, detail: unknown) {
  await getDb().insert(schema.events).values({ actor, action, jobId, detail: detail as object });
}

export async function loadAliases(): Promise<AliasIndex> {
  const rows: AliasRow[] = starterRows();
  try {
    const db = await getDb()
      .select({ skill: schema.skillAliases.skill, alias: schema.skillAliases.alias, relation: schema.skillAliases.relation })
      .from(schema.skillAliases)
      .where(eq(schema.skillAliases.approved, true));
    rows.push(...db);
  } catch {
    // The starter list is enough when the table can't be read.
  }
  return new AliasIndex(rows);
}

async function masterAt(version: number): Promise<MasterCv> {
  const [row] = await getDb().select().from(schema.masterCv).where(eq(schema.masterCv.version, version)).limit(1);
  if (!row) throw new ToolError(`Master CV version ${version} doesn't exist.`);
  return masterCvSchema.parse(row.doc);
}

export async function requireMaster() {
  const latest = await getLatestMasterCv();
  if (!latest) throw new ToolError("No master CV saved yet. Import one first (npm run cv:import).");
  return latest;
}

// ---------- Jobs ----------

export async function addJob(input: { title: string; company?: string; link?: string; adText: string; pigeonFp?: string; source?: string; actor?: Actor }) {
  const db = getDb();
  if (input.pigeonFp) {
    const [existing] = await db.select().from(schema.jobs).where(eq(schema.jobs.pigeonFp, input.pigeonFp)).limit(1);
    if (existing?.deletedAt) throw new ToolError("The owner deleted this job, so it isn't added again.");
    if (existing) return { job: existing, created: false };
  }
  if (input.link) {
    const [existing] = await db.select().from(schema.jobs).where(eq(schema.jobs.link, input.link)).limit(1);
    if (existing?.deletedAt) throw new ToolError("The owner deleted this job, so it isn't added again.");
    if (existing) return { job: existing, created: false };
  }
  const [job] = await db
    .insert(schema.jobs)
    .values({
      title: input.title.trim(),
      org: input.company?.trim() || null,
      link: input.link?.trim() || null,
      adText: input.adText.trim(),
      pigeonFp: input.pigeonFp ?? null,
      source: input.source ?? "pasted",
      adSource: "pasted",
    })
    .returning();
  await log(input.actor ?? "claude", "job_added", job.id, { title: job.title, org: job.org, source: job.source });
  return { job, created: true };
}

export async function listJobs(status: (typeof schema.jobStatus.enumValues)[number] | "all", limit: number) {
  const db = getDb();
  const q = db
    .select({
      id: schema.jobs.id,
      title: schema.jobs.title,
      company: schema.jobs.org,
      link: schema.jobs.link,
      status: schema.jobs.status,
      source: schema.jobs.source,
      ad_source: schema.jobs.adSource,
      needs_description: schema.jobs.needsDescription,
      queued_at: schema.jobs.createdAt,
    })
    .from(schema.jobs);
  const live = isNull(schema.jobs.deletedAt);
  return (status === "all" ? q.where(live) : q.where(and(live, eq(schema.jobs.status, status)))).orderBy(schema.jobs.createdAt).limit(limit);
}

export async function requireJob(jobId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) throw new ToolError(`"${jobId}" isn't a job id.`);
  const [job] = await getDb().select().from(schema.jobs).where(eq(schema.jobs.id, jobId)).limit(1);
  if (!job) throw new ToolError(`No job has the id ${jobId}.`);
  if (job.deletedAt) throw new ToolError(`The owner deleted the job ${job.title}${job.org ? ` at ${job.org}` : ""}.`);
  return job;
}

export async function jobTerms(jobId: string): Promise<Term[]> {
  const rows = await getDb().select().from(schema.jobTerms).where(eq(schema.jobTerms.jobId, jobId)).orderBy(schema.jobTerms.id);
  return rows.map((r) => ({ phrase: r.phrase, skill: r.skill, importance: r.importance, kind: r.kind }));
}

async function setStatus(jobId: string, status: (typeof schema.jobStatus.enumValues)[number]) {
  await getDb().update(schema.jobs).set({ status, updatedAt: new Date() }).where(eq(schema.jobs.id, jobId));
}

export async function saveTerms(jobId: string, terms: { phrase: string; importance: "must" | "nice"; kind?: string }[]) {
  const job = await requireJob(jobId);
  const aliases = await loadAliases();
  const db = getDb();
  await db.delete(schema.jobTerms).where(eq(schema.jobTerms.jobId, jobId));
  const rows = terms.map((t) => ({
    jobId,
    phrase: t.phrase.trim(),
    skill: aliases.canonical(t.phrase) ?? aliases.scan(t.phrase)[0] ?? null,
    importance: t.importance,
    kind: t.kind ?? "skill",
  }));
  if (rows.length) await db.insert(schema.jobTerms).values(rows);
  if (job.status === "queued") await setStatus(jobId, "working");
  await log("claude", "job_terms_saved", jobId, { count: rows.length });
  const { cv } = await requireMaster();
  const evidence = buildEvidence(cv, aliases);
  return rows.map((r) => ({
    phrase: r.phrase,
    importance: r.importance,
    kind: r.kind,
    skill: r.skill,
    in_master_cv: r.skill ? evidence.skills.has(r.skill) : evidence.text.toLowerCase().includes(r.phrase.toLowerCase()),
  }));
}

/** Known skills the ad names, as a starting point for save_job_requirements. */
export async function suggestTerms(adText: string): Promise<string[]> {
  return (await loadAliases()).scan(adText);
}

// ---------- Tailored CVs ----------

export async function saveTailored(jobId: string, input: TailorInput, templateKey = defaultTemplateKey) {
  const job = await requireJob(jobId);
  getTemplate(templateKey);
  const db = getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.tailoredCvs).where(eq(schema.tailoredCvs.jobId, jobId));
  if (n >= MAX_CVS_PER_JOB) {
    throw new ToolError(`This job already has ${n} tailored CVs, the limit (a first try plus two rounds). Use the best one, or ask the owner.`);
  }
  const { version, cv: master } = await requireMaster();
  const aliases = await loadAliases();
  const terms = await jobTerms(jobId);
  const result = buildTailoredCv(master, tailorInput.parse(input), { aliases, evidence: buildEvidence(master, aliases), terms });
  if (!result.ok) return { ok: false as const, errors: result.errors, warnings: result.warnings };
  const [row] = await db
    .insert(schema.tailoredCvs)
    .values({ jobId, masterVersion: version, templateKey, summary: input.summary, picks: input, rewrites: result.rewrites, state: "draft" })
    .returning({ id: schema.tailoredCvs.id });
  // A new CV for a job that was ready goes back to working until it is checked again.
  if (job.status === "queued" || job.status === "ready") await setStatus(jobId, "working");
  await log("claude", "tailored_cv_saved", jobId, { cv_id: row.id, rewrites: result.rewrites.length, warnings: result.warnings });
  return { ok: true as const, cvId: row.id, round: n + 1, rewrites: result.rewrites, warnings: result.warnings };
}

export async function requireCv(cvId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(cvId)) throw new ToolError(`"${cvId}" isn't a CV id.`);
  const [row] = await getDb().select().from(schema.tailoredCvs).where(eq(schema.tailoredCvs.id, cvId)).limit(1);
  if (!row) throw new ToolError(`No tailored CV has the id ${cvId}.`);
  return row;
}

/** Rebuilds a tailored CV from the master CV version it was made from and its saved picks. */
export async function tailoredDoc(cvId: string) {
  const row = await requireCv(cvId);
  const job = await requireJob(row.jobId);
  const master = await masterAt(row.masterVersion);
  const aliases = await loadAliases();
  const terms = await jobTerms(row.jobId);
  const evidence = buildEvidence(master, aliases);
  const built = buildTailoredCv(master, tailorInput.parse(row.picks), { aliases, evidence, terms: [] });
  if (!built.ok) throw new ToolError(`This CV no longer builds: ${built.errors.join(" ")}`);
  return { row, job, master, doc: built.doc, aliases, evidence, terms };
}

export type RenderReport = {
  fits: boolean;
  pages: number;
  pageLimit: number;
  trimLog: RenderResult["trimLog"];
  stoppedBecause?: string;
  options: RenderOptions;
  parse: RenderResult["parse"];
  fileName: string;
  sizeKb: number;
  renderedAt: string;
};

export function mustHaveSkills(terms: Term[]): string[] {
  return terms.filter((t) => t.importance === "must").flatMap((t) => [t.skill, t.phrase].filter((x): x is string => Boolean(x)));
}

export async function renderTailored(cvId: string, actor: Actor = "claude") {
  const { row, job, doc, terms } = await tailoredDoc(cvId);
  const result = await renderCv(doc, { templateKey: row.templateKey ?? undefined, mustHave: mustHaveSkills(terms), company: job.org ?? undefined });
  const report: RenderReport = {
    fits: result.fits,
    pages: result.pages,
    pageLimit: result.pageLimit,
    trimLog: result.trimLog,
    stoppedBecause: result.stoppedBecause,
    options: result.options,
    parse: result.parse,
    fileName: result.fileName,
    sizeKb: Math.round(result.pdf.length / 1024),
    renderedAt: new Date().toISOString(),
  };
  await getDb()
    .update(schema.tailoredCvs)
    .set({ pages: result.pages, trimLog: report, pdfPath: `/api/cvs/${cvId}/pdf` })
    .where(eq(schema.tailoredCvs.id, cvId));
  if (actor === "claude") await log(actor, "tailored_cv_rendered", job.id, { cv_id: cvId, pages: result.pages, fits: result.fits, parse_ok: result.parse.ok });
  return { report, pdf: result.pdf };
}

export async function scoreTailored(cvId: string) {
  const { row, job, doc, aliases, evidence, terms } = await tailoredDoc(cvId);
  const report = row.trimLog as RenderReport | null;
  if (!report) throw new ToolError("Render this CV first (render_cv), so the score reads what the PDF prints.");
  const model = cvModel(doc, report.options);
  const rewrittenIds = ((row.rewrites as Rewrite[] | null) ?? []).map((r) => r.bullet_id);
  const result: ScoreResult = scoreCv(model, { aliases, evidence, terms, jobTitle: job.title, rewrittenIds });
  await getDb()
    .insert(schema.cvScores)
    .values({
      cvId,
      parseOk: report.parse.ok,
      parseReport: report.parse,
      score: result.score,
      parts: result.parts,
      terms: { statuses: result.terms, gaps: result.gaps, unused: result.unused, suggestions: result.suggestions },
      warnings: result.warnings,
    });
  // The skills gap log: this job's gaps, replaced on every score so counts never double.
  await recordGaps(job.id, gapRows(job.id, result.terms, aliases, { cvId, masterVersion: row.masterVersion })).catch((err) =>
    console.error("Recording skill gaps failed", err),
  );
  await log("claude", "tailored_cv_scored", job.id, { cv_id: cvId, score: result.score, gaps: result.gaps.length });
  return { ...result, parseOk: report.parse.ok };
}

// ---------- Cover letters ----------

async function latestCv(jobId: string) {
  const [row] = await getDb().select().from(schema.tailoredCvs).where(eq(schema.tailoredCvs.jobId, jobId)).orderBy(desc(schema.tailoredCvs.createdAt)).limit(1);
  return row ?? null;
}

export async function saveLetter(jobId: string, body: string) {
  const job = await requireJob(jobId);
  const { cv: master } = await requireMaster();
  const aliases = await loadAliases();
  const terms = await jobTerms(jobId);
  const evidence = buildEvidence(master, aliases);
  const check = checkLetter(body, { master, aliases, evidence, terms, adText: job.adText ?? "", company: job.org });
  if (check.errors.length) return { ok: false as const, errors: check.errors, warnings: check.warnings };
  const cv = await latestCv(jobId);
  const headerDoc = cv ? (await tailoredDoc(cv.id).catch(() => null))?.doc ?? master : master;
  // The one-page check needs Chromium. If printing fails, the letter is still saved (its text
  // has passed every other rule) and the failure is reported, so a PDF problem never loses it.
  const warnings = [...check.warnings];
  try {
    const rendered = await renderLetter(headerDoc, body, { company: job.org });
    if (rendered.pages > 1) return { ok: false as const, errors: [`The letter runs to ${rendered.pages} pages; it must fit on one. Cut it down.`], warnings };
  } catch (err) {
    console.error("Letter PDF check failed", err);
    warnings.push(`The letter is saved, but its PDF couldn't be printed to check the one-page limit (${err instanceof Error ? err.message.split("\n")[0] : String(err)}).`);
  }
  const db = getDb();
  const [row] = await db.insert(schema.coverLetters).values({ jobId, body: body.trim(), state: "draft" }).returning({ id: schema.coverLetters.id });
  await db.update(schema.coverLetters).set({ pdfPath: `/api/letters/${row.id}/pdf` }).where(eq(schema.coverLetters.id, row.id));
  await log("claude", "cover_letter_saved", jobId, { letter_id: row.id, warnings });
  return { ok: true as const, letterId: row.id, fileName: pdfFileName(master.basics.name, job.org ?? undefined, "Cover_Letter"), warnings };
}

export async function letterPdf(letterId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(letterId)) throw new ToolError("Not a letter id.");
  const [row] = await getDb().select().from(schema.coverLetters).where(eq(schema.coverLetters.id, letterId)).limit(1);
  if (!row) throw new ToolError("No such letter.");
  const job = await requireJob(row.jobId);
  const cv = await latestCv(row.jobId);
  const headerDoc = cv ? (await tailoredDoc(cv.id)).doc : (await requireMaster()).cv;
  return renderLetter(headerDoc, row.body, { company: job.org, date: row.createdAt });
}

// ---------- Ready / skip / versions ----------

export async function markReady(jobId: string) {
  const job = await requireJob(jobId);
  const db = getDb();
  const cv = await latestCv(jobId);
  if (!cv) throw new ToolError("No tailored CV yet.");
  const report = cv.trimLog as RenderReport | null;
  if (!report) throw new ToolError("The latest CV hasn't been rendered.");
  if (!report.fits) throw new ToolError(`The latest CV is ${report.pages} pages, over the limit of ${report.pageLimit}.`);
  if (!report.parse.ok) throw new ToolError(`The latest CV failed the parse check: ${report.parse.checks.filter((c) => !c.ok).map((c) => c.name).join(", ")}.`);
  const [score] = await db.select().from(schema.cvScores).where(eq(schema.cvScores.cvId, cv.id)).orderBy(desc(schema.cvScores.createdAt)).limit(1);
  if (!score) throw new ToolError("The latest CV hasn't been scored (score_cv).");
  const [letter] = await db.select().from(schema.coverLetters).where(eq(schema.coverLetters.jobId, jobId)).orderBy(desc(schema.coverLetters.createdAt)).limit(1);
  if (!letter) throw new ToolError("No cover letter yet (save_cover_letter).");
  await db.update(schema.tailoredCvs).set({ state: "ready" }).where(eq(schema.tailoredCvs.id, cv.id));
  await db.update(schema.coverLetters).set({ state: "ready" }).where(eq(schema.coverLetters.id, letter.id));
  await setStatus(jobId, "ready");
  await log("claude", "job_ready", jobId, { cv_id: cv.id, letter_id: letter.id, score: score.score });
  const { cv: master } = await requireMaster();
  return { job, cv, letter, score: score.score, fileName: report.fileName, letterFileName: pdfFileName(master.basics.name, job.org ?? undefined, "Cover_Letter") };
}

export async function skipJob(jobId: string, reason: string) {
  await requireJob(jobId);
  await setStatus(jobId, "skipped");
  await log("claude", "job_skipped", jobId, { reason });
}

export async function listVersions(opts: { limit: number; company?: string; jobId?: string }) {
  const db = getDb();
  const conds = [isNull(schema.jobs.deletedAt)];
  if (opts.jobId) conds.push(eq(schema.tailoredCvs.jobId, opts.jobId));
  if (opts.company) conds.push(sql`lower(${schema.jobs.org}) like ${"%" + opts.company.toLowerCase() + "%"}`);
  const rows = await db
    .select({
      cv_id: schema.tailoredCvs.id,
      job_id: schema.jobs.id,
      title: schema.jobs.title,
      company: schema.jobs.org,
      job_status: schema.jobs.status,
      state: schema.tailoredCvs.state,
      pages: schema.tailoredCvs.pages,
      pdf_path: schema.tailoredCvs.pdfPath,
      created_at: schema.tailoredCvs.createdAt,
    })
    .from(schema.tailoredCvs)
    .innerJoin(schema.jobs, eq(schema.jobs.id, schema.tailoredCvs.jobId))
    .where(and(...conds))
    .orderBy(desc(schema.tailoredCvs.createdAt))
    .limit(opts.limit);
  const ids = rows.map((r) => r.cv_id);
  const scores = ids.length
    ? await db.select({ cvId: schema.cvScores.cvId, score: schema.cvScores.score, at: schema.cvScores.createdAt }).from(schema.cvScores).where(inArray(schema.cvScores.cvId, ids)).orderBy(schema.cvScores.createdAt)
    : [];
  const last = new Map(scores.map((s) => [s.cvId, s.score]));
  return rows.map((r) => ({ ...r, score: last.get(r.cv_id) ?? null }));
}

export type { Rewrite };
