/**
 * The skills gap log: every skill a job asked for that the master CV couldn't back when its CV was
 * scored. One row per job and skill, replaced each time the job is scored. Reading the log groups
 * the rows by skill and drops any skill the newest master CV now has evidence for, so a gap closes
 * by itself once a project or bullet backs it.
 */
import { and, desc, eq, isNull, notInArray } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getLatestMasterCv } from "@/lib/master-cv-store";
import { buildEvidence, skillKey, type AliasIndex, type Evidence } from "@/lib/tailor/skills";
import type { TermStatus } from "@/lib/tailor/score";

type GapRow = typeof schema.skillGaps.$inferInsert;

const lcPhrase = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** One row per skill from a score's term statuses (gap or related_only only). */
export function gapRows(
  jobId: string,
  statuses: Pick<TermStatus, "phrase" | "skill" | "importance" | "evidence">[],
  aliases: AliasIndex,
  meta: { cvId?: string | null; masterVersion?: number | null },
): GapRow[] {
  const byKey = new Map<string, GapRow>();
  for (const s of statuses) {
    if (s.evidence !== "gap" && s.evidence !== "related_only") continue;
    const key = s.skill ? skillKey(aliases, s.skill) : lcPhrase(s.phrase);
    const prev = byKey.get(key);
    if (prev) {
      if (!prev.phrases.includes(s.phrase)) prev.phrases.push(s.phrase);
      if (s.importance === "must") prev.importance = "must";
      if (s.evidence === "gap") prev.evidence = "gap";
      continue;
    }
    byKey.set(key, {
      jobId,
      skillKey: key,
      skill: s.skill ?? s.phrase,
      phrases: [s.phrase],
      importance: s.importance,
      evidence: s.evidence,
      cvId: meta.cvId ?? null,
      masterVersion: meta.masterVersion ?? null,
    });
  }
  return [...byKey.values()];
}

/** Replaces the job's gap rows with the ones from its newest score. */
export async function recordGaps(jobId: string, rows: GapRow[]) {
  const db = getDb();
  await db.delete(schema.skillGaps).where(eq(schema.skillGaps.jobId, jobId));
  if (rows.length) await db.insert(schema.skillGaps).values(rows).onConflictDoNothing();
}

/** Fills the log for scored jobs that have no rows yet, from their newest stored score. */
export async function backfillGaps(aliases: AliasIndex): Promise<number> {
  const db = getDb();
  const logged = db.selectDistinct({ jobId: schema.skillGaps.jobId }).from(schema.skillGaps);
  const scores = await db
    .select({ jobId: schema.tailoredCvs.jobId, cvId: schema.cvScores.cvId, terms: schema.cvScores.terms, masterVersion: schema.tailoredCvs.masterVersion, at: schema.cvScores.createdAt })
    .from(schema.cvScores)
    .innerJoin(schema.tailoredCvs, eq(schema.tailoredCvs.id, schema.cvScores.cvId))
    .innerJoin(schema.jobs, eq(schema.jobs.id, schema.tailoredCvs.jobId))
    .where(and(notInArray(schema.tailoredCvs.jobId, logged), isNull(schema.jobs.deletedAt)))
    .orderBy(desc(schema.cvScores.createdAt));
  const newest = new Map<string, (typeof scores)[number]>();
  for (const s of scores) if (!newest.has(s.jobId)) newest.set(s.jobId, s);
  let filled = 0;
  for (const s of newest.values()) {
    const statuses = (s.terms as { statuses?: TermStatus[] } | null)?.statuses;
    if (!Array.isArray(statuses)) continue;
    const rows = gapRows(s.jobId, statuses, aliases, { cvId: s.cvId, masterVersion: s.masterVersion });
    if (rows.length) {
      await recordGaps(s.jobId, rows);
      filled++;
    }
  }
  return filled;
}

export type SkillGap = {
  skill: string;
  key: string;
  jobs: number;
  mustHave: number;
  phrases: string[];
  relatedOnly: boolean;
  latest: { jobId: string; title: string; company: string | null; importance: "must" | "nice"; at: Date }[];
};

function stillOpen(row: { skillKey: string; skill: string; phrases: string[] }, aliases: AliasIndex, evidence: Evidence): boolean {
  if (evidence.skills.has(row.skillKey)) return false;
  if (evidence.skills.has(skillKey(aliases, row.skill))) return false;
  // A phrase with no known skill closes when the master CV's text names it.
  const known = aliases.canonical(row.skill);
  if (!known && row.phrases.some((p) => aliases.count(evidence.text, p) > 0)) return false;
  return true;
}

/** Open gaps, most-asked first. Closed ones (the newest master CV now backs them) are left out. */
export async function listSkillGaps(aliases: AliasIndex, opts: { limit?: number; latestPerSkill?: number } = {}) {
  await backfillGaps(aliases);
  const db = getDb();
  const rows = await db
    .select({
      jobId: schema.skillGaps.jobId,
      skillKey: schema.skillGaps.skillKey,
      skill: schema.skillGaps.skill,
      phrases: schema.skillGaps.phrases,
      importance: schema.skillGaps.importance,
      evidence: schema.skillGaps.evidence,
      at: schema.skillGaps.createdAt,
      title: schema.jobs.title,
      company: schema.jobs.org,
      status: schema.jobs.status,
    })
    .from(schema.skillGaps)
    .innerJoin(schema.jobs, eq(schema.jobs.id, schema.skillGaps.jobId))
    .where(and(notInArray(schema.jobs.status, ["skipped"]), isNull(schema.jobs.deletedAt)))
    .orderBy(desc(schema.skillGaps.createdAt));

  const latest = await getLatestMasterCv();
  const evidence = latest ? buildEvidence(latest.cv, aliases) : null;
  const groups = new Map<string, SkillGap>();
  let closed = 0;
  const closedKeys = new Set<string>();
  for (const r of rows) {
    if (evidence && !stillOpen(r, aliases, evidence)) {
      if (!closedKeys.has(r.skillKey)) closed++;
      closedKeys.add(r.skillKey);
      continue;
    }
    let g = groups.get(r.skillKey);
    if (!g) {
      g = { skill: r.skill, key: r.skillKey, jobs: 0, mustHave: 0, phrases: [], relatedOnly: true, latest: [] };
      groups.set(r.skillKey, g);
    }
    g.jobs++;
    if (r.importance === "must") g.mustHave++;
    if (r.evidence === "gap") g.relatedOnly = false;
    for (const p of r.phrases) if (!g.phrases.includes(p) && g.phrases.length < 6) g.phrases.push(p);
    if (g.latest.length < (opts.latestPerSkill ?? 3)) g.latest.push({ jobId: r.jobId, title: r.title, company: r.company, importance: r.importance, at: r.at });
  }
  const gaps = [...groups.values()].sort((a, b) => b.jobs - a.jobs || b.mustHave - a.mustHave || a.skill.localeCompare(b.skill));
  const jobsLogged = new Set(rows.map((r) => r.jobId)).size;
  return { gaps: gaps.slice(0, opts.limit ?? 100), totalOpen: gaps.length, closedByMasterCv: closed, jobsLogged, masterVersion: latest?.version ?? null };
}
