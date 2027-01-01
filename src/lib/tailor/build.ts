/**
 * Builds a tailored CV from the master CV and Claude's picks, and enforces the tailoring rules.
 * The server, not the caller, decides what is allowed:
 * - only entries and bullets that exist in the master CV, each under its own entry;
 * - a reworded line keeps its meaning: no new numbers, no skills that line or its entry doesn't
 *   back, and not much longer than the original;
 * - the headline, summary and Skills lines claim only skills the master CV backs somewhere;
 * - Skills lines hold only the owner's own keywords or skills with evidence.
 * Anything that breaks a rule is refused with a reason; softer issues come back as warnings.
 */
import { z } from "zod";
import type { MasterCv } from "@/lib/master-cv-schema";
import { backed, claims, newNumbers, numbersIn, skillKey, type AliasIndex, type Evidence, type Term } from "./skills";

const entryPick = z.object({
  id: z.string().describe("Entry id from get_master_cv"),
  bullets: z.array(z.string()).describe("Bullet ids of this entry to print, in the order to print them"),
});

export const tailorInput = z.object({
  label: z.string().max(90).optional().describe("Headline under the name. Keep it truthful; defaults to the master CV's"),
  summary: z
    .string()
    .min(40)
    .max(1000)
    .describe(
      "The About Me for this job: a light edit of the master CV's summary, not a rewrite. Keep the owner's voice and about the same length, reuse his sentences, and swap in the ad's exact wording only where the master CV backs it",
    ),
  experience: z.array(entryPick).describe("Work entries to print, in order"),
  projects: z
    .array(entryPick)
    .describe(
      "Projects to print, most relevant first. Print as many as fit (the owner wants a full projects section: every project that isn't hidden, usually 6 or more). Pinned projects are always printed; hidden ones never.",
    ),
  education: z.array(entryPick).optional().describe("Defaults to every education entry with its bullets"),
  rewrites: z
    .array(z.object({ bullet_id: z.string(), text: z.string().min(10).max(400) }))
    .default([])
    .describe("Reworded lines. Same facts, the job's wording; the original is kept for review"),
  skills: z
    .array(z.object({ name: z.string().max(40), keywords: z.array(z.string().min(1).max(60)).min(1) }))
    .optional()
    .describe("Skills section for this job. Defaults to the master CV's. Only skills you have evidence for"),
});
export type TailorInput = z.infer<typeof tailorInput>;

export type Rewrite = { bullet_id: string; original: string; text: string };

export type BuildResult =
  | { ok: true; doc: MasterCv; rewrites: Rewrite[]; warnings: string[] }
  | { ok: false; errors: string[]; warnings: string[] };

type Section = "work" | "projects" | "education";
type AnyEntry = MasterCv[Section][number];

export function buildTailoredCv(master: MasterCv, input: TailorInput, ctx: { aliases: AliasIndex; evidence: Evidence; terms: Term[] }): BuildResult {
  const { aliases, evidence, terms } = ctx;
  const errors: string[] = [];
  const warnings: string[] = [];
  const rewrites = new Map(input.rewrites.map((r) => [r.bullet_id, r.text]));
  if (rewrites.size !== input.rewrites.length) errors.push("A bullet is reworded more than once.");
  const usedRewrites = new Set<string>();
  const kept: Rewrite[] = [];

  const unbacked = (text: string) => claims(text, aliases, terms).filter((s) => !backed(evidence, aliases, s));

  const pickSection = <S extends Section>(section: S, picks: z.infer<typeof entryPick>[] | undefined, label: string): MasterCv[S] => {
    const all = master[section] as AnyEntry[];
    if (!picks) return all as MasterCv[S];
    const seen = new Set<string>();
    const out: AnyEntry[] = [];
    for (const p of picks) {
      const entry = all.find((e) => e.id === p.id);
      if (!entry) {
        const other = (["work", "projects", "education"] as const).find((s) => (master[s] as AnyEntry[]).some((e) => e.id === p.id));
        errors.push(other ? `${p.id} is in ${other}, not ${label}.` : `No ${label} entry has the id ${p.id}.`);
        continue;
      }
      if (seen.has(p.id)) {
        errors.push(`${p.id} is picked twice.`);
        continue;
      }
      seen.add(p.id);
      if (entry.draft) warnings.push(`${p.id} is still marked draft in the master CV (waiting for the owner's check).`);
      const bullets = [];
      const seenB = new Set<string>();
      for (const bid of p.bullets) {
        const b = entry.highlights.find((h) => h.id === bid);
        if (!b) {
          errors.push(`${bid} isn't a bullet of ${p.id}.`);
          continue;
        }
        if (seenB.has(bid)) {
          errors.push(`${bid} is picked twice.`);
          continue;
        }
        seenB.add(bid);
        if (b.draft) warnings.push(`${bid} is still marked draft in the master CV.`);
        const newText = rewrites.get(bid);
        if (newText === undefined) {
          bullets.push(b);
          continue;
        }
        usedRewrites.add(bid);
        // A reworded line may only use skills its own line or entry backs (or its original text names).
        const allowed = new Set([...b.skills, ...entry.skills, ...(entry.tech ?? []), ...aliases.scan(b.text)].map((s) => skillKey(aliases, s)));
        const extra = claims(newText, aliases, terms).filter((s) => !allowed.has(skillKey(aliases, s)));
        if (extra.length) errors.push(`Rewording of ${bid} adds ${extra.join(", ")}, which that line and its entry don't back.`);
        const nums = newNumbers(newText, numbersIn(b.text), numbersIn(b.short ?? ""));
        if (nums.length) errors.push(`Rewording of ${bid} adds the number(s) ${nums.join(", ")}, which the original doesn't have.`);
        if (newText.length > b.text.length * 1.6 + 40) errors.push(`Rewording of ${bid} is much longer than the original (${newText.length} vs ${b.text.length} characters).`);
        kept.push({ bullet_id: bid, original: b.text, text: newText });
        bullets.push({ ...b, text: newText, short: undefined });
      }
      if (entry.highlights.length && !bullets.length && section !== "education") warnings.push(`${p.id} is printed with no bullets.`);
      // A picked library project prints on this CV; the source note stays in the master CV.
      out.push({ ...entry, highlights: bullets, ...(section === "projects" ? { libraryOnly: undefined, sourceNote: undefined } : {}) });
    }
    return out as MasterCv[S];
  };

  const work = pickSection("work", input.experience, "experience");
  // Projects the owner hid are never printed; pinned ones always are.
  for (const p of input.projects) {
    if (master.projects.find((e) => e.id === p.id)?.hidden) errors.push(`${p.id} is hidden in the master CV (the owner doesn't want it shown).`);
  }
  const projectPicks = [...input.projects];
  for (const pinned of master.projects.filter((e) => e.pinned && !e.hidden)) {
    if (projectPicks.some((p) => p.id === pinned.id)) continue;
    projectPicks.push({ id: pinned.id, bullets: pinned.highlights.map((b) => b.id) });
    warnings.push(`${pinned.id} is pinned by the owner, so it was added with all its lines.`);
  }
  const projects = pickSection("projects", projectPicks, "projects");
  const visibleProjects = master.projects.filter((e) => !e.hidden).length;
  if (projects.length < Math.min(6, visibleProjects))
    warnings.push(`Only ${projects.length} projects are printed; the owner wants a full projects section (${Math.min(6, visibleProjects)} or more). Add more unless the page limit is the problem.`);
  const education = pickSection("education", input.education, "education");

  for (const bid of rewrites.keys()) if (!usedRewrites.has(bid)) errors.push(`Rewording for ${bid}, but that bullet isn't picked.`);
  if (master.work.length && !work.length) warnings.push("No work experience is printed.");
  const droppedWork = master.work.filter((w) => !work.some((x) => x.id === w.id)).map((w) => w.id);
  if (droppedWork.length) warnings.push(`Work left out: ${droppedWork.join(", ")}. Work experience is usually kept.`);
  if (master.education.length && !education.length) errors.push("Education can't be left out.");

  // Headline and summary: every claimed skill must be backed somewhere, every number must exist.
  const label = input.label?.trim() || master.basics.label;
  for (const [what, text] of [
    ["Headline", label],
    ["Summary", input.summary],
  ] as const) {
    const u = unbacked(text);
    if (u.length) errors.push(`${what} claims ${u.join(", ")}, which the master CV doesn't back.`);
    const nums = newNumbers(text, evidence.numbers);
    if (nums.length) errors.push(`${what} has the number(s) ${nums.join(", ")}, which aren't in the master CV.`);
  }
  // About Me: a light edit of the owner's own summary, not a new one.
  const ratio = input.summary.trim().length / Math.max(1, master.basics.summary.length);
  if (ratio < 0.75 || ratio > 1.25)
    warnings.push(`The summary is ${Math.round(ratio * 100)}% of the master summary's length. Keep it close to the owner's own About Me: same voice, about the same length, reusing its sentences.`);
  if (label !== master.basics.label) warnings.push(`Headline changed from "${master.basics.label}" to "${label}". Check it is still true.`);

  // Skills section: the owner's own keywords, or skills with evidence.
  let skills = master.skills;
  if (input.skills) {
    const ownKeywords = new Set(master.skills.flatMap((g) => g.keywords.map((k) => k.toLowerCase())));
    skills = input.skills.map((g, i) => {
      for (const k of g.keywords) {
        if (ownKeywords.has(k.toLowerCase())) continue;
        const canon = aliases.canonical(k);
        if (canon ? !backed(evidence, aliases, canon) : !evidence.skills.has(k.toLowerCase())) {
          errors.push(`Skills: "${k}" has no evidence in the master CV.`);
        }
      }
      return { id: `skills-tailored-${i + 1}`, name: g.name, keywords: g.keywords };
    });
    const count = skills.reduce((n, g) => n + g.keywords.length, 0);
    if (count > 25) warnings.push(`The Skills section lists ${count} items; more than about 25 reads as a keyword dump and costs 5 points.`);
  }

  if (errors.length) return { ok: false, errors, warnings };
  const doc: MasterCv = {
    ...master,
    basics: { ...master.basics, label, summary: input.summary.trim() },
    work,
    projects,
    education,
    skills,
    meta: undefined,
  };
  return { ok: true, doc, rewrites: kept, warnings };
}
