/**
 * Data for the dashboard: every job with its newest tailored CV, that CV's newest score, and the
 * newest cover letter, plus a few totals. Read-only. Callers must check the owner's session first.
 */
import { desc, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db/client";

export type JobStatus = (typeof schema.jobStatus.enumValues)[number];
export type ScoreLabel = "Strong" | "Good, gaps listed" | "Stretch" | "Weak fit, you decide";

export type DashboardJob = {
  id: string;
  title: string;
  company: string | null;
  link: string | null;
  source: string;
  status: JobStatus;
  needsDescription: boolean;
  adFetchNote: string | null;
  createdAt: Date;
  updatedAt: Date;
  cv: { id: string; pages: number | null; trimmed: number; createdAt: Date; versions: number } | null;
  score: { value: number; label: ScoreLabel; parseOk: boolean } | null;
  letter: { id: string; words: number; createdAt: Date } | null;
  gaps: { phrase: string; importance: "must" | "nice" }[];
};

export type Dashboard = {
  jobs: DashboardJob[];
  totals: { jobs: number; ready: number; inQueue: number; averageScore: number | null; scored: number };
  master: { version: number; savedAt: Date } | null;
};

export function scoreLabel(score: number): ScoreLabel {
  return score >= 80 ? "Strong" : score >= 65 ? "Good, gaps listed" : score >= 50 ? "Stretch" : "Weak fit, you decide";
}

function readGaps(terms: unknown): DashboardJob["gaps"] {
  const gaps = (terms as { gaps?: unknown } | null)?.gaps;
  if (!Array.isArray(gaps)) return [];
  return gaps
    .filter((g): g is { phrase: string; importance?: string } => typeof g?.phrase === "string")
    .map((g) => ({ phrase: g.phrase, importance: g.importance === "must" ? "must" : "nice" }));
}

export async function getDashboard(limit = 200): Promise<Dashboard> {
  const db = getDb();

  const [jobs, [master]] = await Promise.all([
    db.select().from(schema.jobs).where(isNull(schema.jobs.deletedAt)).orderBy(desc(schema.jobs.createdAt)).limit(limit),
    db
      .select({ version: schema.masterCv.version, savedAt: schema.masterCv.createdAt })
      .from(schema.masterCv)
      .orderBy(desc(schema.masterCv.version))
      .limit(1),
  ]);

  const jobIds = jobs.map((j) => j.id);
  const [cvs, letters] = jobIds.length
    ? await Promise.all([
        db
          .select({
            id: schema.tailoredCvs.id,
            jobId: schema.tailoredCvs.jobId,
            pages: schema.tailoredCvs.pages,
            trimLog: schema.tailoredCvs.trimLog,
            createdAt: schema.tailoredCvs.createdAt,
          })
          .from(schema.tailoredCvs)
          .where(inArray(schema.tailoredCvs.jobId, jobIds))
          .orderBy(desc(schema.tailoredCvs.createdAt)),
        db
          .select({ id: schema.coverLetters.id, jobId: schema.coverLetters.jobId, body: schema.coverLetters.body, createdAt: schema.coverLetters.createdAt })
          .from(schema.coverLetters)
          .where(inArray(schema.coverLetters.jobId, jobIds))
          .orderBy(desc(schema.coverLetters.createdAt)),
      ])
    : [[], []];

  const latestCv = new Map<string, (typeof cvs)[number]>();
  const cvCount = new Map<string, number>();
  for (const cv of cvs) {
    if (!latestCv.has(cv.jobId)) latestCv.set(cv.jobId, cv);
    cvCount.set(cv.jobId, (cvCount.get(cv.jobId) ?? 0) + 1);
  }
  const latestLetter = new Map<string, (typeof letters)[number]>();
  for (const l of letters) if (!latestLetter.has(l.jobId)) latestLetter.set(l.jobId, l);

  const cvIds = [...latestCv.values()].map((c) => c.id);
  const scores = cvIds.length
    ? await db
        .select({ cvId: schema.cvScores.cvId, score: schema.cvScores.score, parseOk: schema.cvScores.parseOk, terms: schema.cvScores.terms })
        .from(schema.cvScores)
        .where(inArray(schema.cvScores.cvId, cvIds))
        .orderBy(desc(schema.cvScores.createdAt))
    : [];
  const latestScore = new Map<string, (typeof scores)[number]>();
  for (const s of scores) if (!latestScore.has(s.cvId)) latestScore.set(s.cvId, s);

  const rows: DashboardJob[] = jobs.map((j) => {
    const cv = latestCv.get(j.id);
    const sc = cv ? latestScore.get(cv.id) : undefined;
    const letter = latestLetter.get(j.id);
    return {
      id: j.id,
      title: j.title,
      company: j.org,
      link: j.link,
      source: j.source,
      status: j.status,
      needsDescription: j.needsDescription,
      adFetchNote: j.needsDescription ? j.adFetchNote : null,
      createdAt: j.createdAt,
      updatedAt: j.updatedAt,
      cv: cv
        ? {
            id: cv.id,
            pages: cv.pages,
            trimmed: Array.isArray(cv.trimLog) ? cv.trimLog.length : 0,
            createdAt: cv.createdAt,
            versions: cvCount.get(j.id) ?? 1,
          }
        : null,
      score: sc && typeof sc.score === "number" ? { value: sc.score, label: scoreLabel(sc.score), parseOk: sc.parseOk } : null,
      letter: letter ? { id: letter.id, words: letter.body.trim().split(/\s+/).filter(Boolean).length, createdAt: letter.createdAt } : null,
      gaps: sc ? readGaps(sc.terms) : [],
    };
  });

  const scored = rows.filter((r) => r.score);
  return {
    jobs: rows,
    totals: {
      jobs: rows.length,
      ready: rows.filter((r) => r.status === "ready" || r.status === "approved").length,
      inQueue: rows.filter((r) => r.status === "queued" || r.status === "working").length,
      averageScore: scored.length ? Math.round(scored.reduce((a, r) => a + r.score!.value, 0) / scored.length) : null,
      scored: scored.length,
    },
    master: master ?? null,
  };
}
