/**
 * The ATS match score (0 to 100) from the README, computed on what the PDF actually prints
 * (after any trimming), against the job's own terms.
 *
 * Parts: must-have coverage 40, evidence depth 15, nice-to-have coverage 15, title fit 10,
 * stated requirements 10, recency 10. Each term earns 1.0 in Skills and a bullet, 0.8 in a bullet
 * only, 0.5 in Skills only (or only the summary), and 0 when nothing or only a related skill backs
 * it. A term used more than three times in the text written for this job (headline, summary,
 * Skills and reworded lines; the owner's own lines and Tech lines repeat skills naturally) loses
 * 2 points per extra use (up to 10), and more than about 25 Skills items loses 5.
 *
 * Stated requirements: a degree term counts when the Education section names a degree, a location
 * term when the CV's text names the place. Years of experience and other requirements can't be
 * judged from text, so they are listed for the owner to check and left out of the score.
 *
 * Gaps are terms the master CV has no evidence for. They are reported, never added to the CV.
 */
import type { CvModel } from "@/templates/heron-classic";
import { REQUIREMENT_KINDS, skillKey, type AliasIndex, type Evidence, type Term } from "./skills";

export type TermStatus = {
  phrase: string;
  skill: string | null;
  importance: "must" | "nice";
  kind: string | null;
  /** have: the master CV backs it. related_only: only a related skill does. gap: nothing does. requirement: degree/years/location, check by hand. */
  evidence: "have" | "related_only" | "gap" | "requirement";
  inSkills: boolean;
  inBullets: boolean;
  inSummary: boolean;
  credit: number;
  uses: number;
  /** The CV uses the ad's exact wording at least once. */
  adWording: boolean;
  backedBy: string[];
};

export type ScoreResult = {
  score: number;
  label: "Strong" | "Good, gaps listed" | "Stretch" | "Weak fit, you decide";
  parts: Record<string, { points: number; of: number; note?: string }>;
  terms: TermStatus[];
  gaps: { phrase: string; importance: "must" | "nice"; note: string }[];
  unused: { phrase: string; backedBy: string[] }[];
  suggestions: string[];
  warnings: string[];
};

const STOP = new Set(["senior", "junior", "associate", "intern", "trainee", "lead", "principal", "staff", "i", "ii", "iii", "the", "and", "of", "a", "an", "for", "to", "in", "at", "-", "/", "&", "level", "entry", "mid"]);

export function scoreCv(
  model: CvModel,
  ctx: { aliases: AliasIndex; evidence: Evidence; terms: Term[]; jobTitle: string; rewrittenIds?: string[] },
): ScoreResult {
  const { aliases, evidence, terms, jobTitle } = ctx;
  const rewritten = new Set(ctx.rewrittenIds ?? []);
  const warnings: string[] = [];
  const suggestions: string[] = [];

  const sectionText = (keys: string[]) =>
    model.sections
      .filter((s) => keys.includes(s.key))
      .map((s) =>
        "entries" in s
          ? s.entries.map((e) => [e.title, e.org, ...e.lines, ...e.bullets.map((b) => b.text), e.tech ?? ""].join("\n")).join("\n")
          : "groups" in s
            ? s.groups.map((g) => `${g.name}: ${g.keywords}`).join("\n")
            : "text" in s
              ? s.text
              : "",
      )
      .join("\n");
  const bulletsText = sectionText(["experience", "projects"]);
  const skillsText = sectionText(["skills"]);
  const summaryText = sectionText(["summary"]);
  const educationText = sectionText(["education"]);
  const allText = [model.label, summaryText, bulletsText, skillsText, educationText, model.contact.map((c) => c.text).join(" ")].join("\n");
  const writtenText = [
    model.label,
    summaryText,
    skillsText,
    ...model.sections.flatMap((s) => ("entries" in s ? s.entries.flatMap((e) => e.bullets.filter((b) => rewritten.has(b.id)).map((b) => b.text)) : [])),
  ].join("\n");

  const statuses: TermStatus[] = terms.map((t) => {
    const key = t.skill ? skillKey(aliases, t.skill) : t.phrase.toLowerCase();
    const sources = evidence.skills.get(key) ?? [];
    const phraseInMaster = !t.skill && aliases.count(evidence.text, t.phrase) > 0;
    const isReq = REQUIREMENT_KINDS.has(t.kind ?? "");
    const relatedHave = t.skill ? aliases.related(t.skill).some((r) => evidence.skills.has(skillKey(aliases, r))) : false;
    const ev: TermStatus["evidence"] = isReq ? "requirement" : sources.length || phraseInMaster ? "have" : relatedHave ? "related_only" : "gap";
    const present = (text: string) => (t.skill ? aliases.count(text, t.skill) : 0) + aliases.count(text, t.phrase) > 0;
    const inSkills = present(skillsText);
    const inBullets = present(bulletsText);
    const inSummary = present(summaryText);
    const credit = ev !== "have" ? 0 : inSkills && inBullets ? 1 : inBullets ? 0.8 : inSkills || inSummary ? 0.5 : 0;
    const uses = t.skill ? aliases.count(writtenText, t.skill) : aliases.count(writtenText, t.phrase);
    const adWording = aliases.count(allText, t.phrase) > 0;
    const backedBy = [...new Set(sources.map((s) => s.bulletId ?? s.entryId ?? s.where))];
    return { phrase: t.phrase, skill: t.skill, importance: t.importance, kind: t.kind, evidence: ev, inSkills, inBullets, inSummary, credit, uses, adWording, backedBy };
  });

  const skillTerms = statuses.filter((s) => s.evidence !== "requirement");
  const must = skillTerms.filter((s) => s.importance === "must");
  const nice = skillTerms.filter((s) => s.importance === "nice");
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 1);
  if (!terms.length) warnings.push("No job terms saved yet; call save_job_requirements first. The score is meaningless without them.");

  const parts: ScoreResult["parts"] = {};
  parts.must_have_coverage = { points: 40 * avg(must.map((s) => s.credit)), of: 40 };
  const mustHave = must.filter((s) => s.evidence === "have");
  parts.evidence_depth = {
    points: 15 * (must.length ? mustHave.filter((s) => s.inBullets).length / must.length : 1),
    of: 15,
    note: "Must-haves shown in Experience or Project lines",
  };
  parts.nice_to_have_coverage = { points: 15 * avg(nice.map((s) => s.credit)), of: 15 };

  const titleWords = jobTitle.toLowerCase().split(/[^\p{L}\p{N}.#+]+/u).filter((w) => w && !STOP.has(w));
  const label = model.label.toLowerCase();
  const titleHit = titleWords.filter((w) => label.includes(w)).length;
  parts.title_fit = {
    points: 10 * (titleWords.length ? titleHit / titleWords.length : 1),
    of: 10,
    note: titleWords.length ? `Headline has ${titleHit} of ${titleWords.length} main title words (${titleWords.join(", ")})` : undefined,
  };

  const reqs = statuses.filter((s) => s.evidence === "requirement");
  const judged = reqs.filter((r) => r.kind === "degree" || r.kind === "education" || r.kind === "location");
  const reqMet = judged.filter((r) => {
    if (r.kind === "location") {
      const words = r.phrase.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 3 && !["based", "remote", "hybrid", "onsite"].includes(w));
      return words.some((w) => allText.toLowerCase().includes(w));
    }
    return /\b(b\.?\s?sc|bachelor|degree|undergraduate|m\.?\s?sc|master|b\.?\s?eng|diploma)\b/i.test(educationText);
  });
  const byHand = reqs.filter((r) => !judged.includes(r));
  parts.stated_requirements = {
    points: 10 * (judged.length ? reqMet.length / judged.length : 1),
    of: 10,
    note: judged.length ? "Degree and location terms answered in the CV's text" : "No degree or location terms saved",
  };

  const recentMust = mustHave.filter((s) => {
    const key = s.skill ? skillKey(aliases, s.skill) : s.phrase.toLowerCase();
    return (evidence.skills.get(key) ?? []).some((src) => src.recent && src.where !== "skills" && src.where !== "summary");
  });
  parts.recency = { points: 10 * (mustHave.length ? recentMust.length / mustHave.length : 1), of: 10, note: "Must-haves backed by work or projects from the last two years" };

  // Deductions.
  let repetition = 0;
  for (const s of statuses) if (s.uses > 3) repetition += 2 * (s.uses - 3);
  repetition = Math.min(10, repetition);
  const skillItems = model.sections.filter((s) => s.key === "skills").flatMap((s) => ("groups" in s ? s.groups.flatMap((g) => g.keywords.split(", ")) : [])).length;
  const dump = skillItems > 25 ? 5 : 0;
  if (repetition) warnings.push(`Some terms are used more than three times (-${repetition}).`);
  if (dump) warnings.push(`The Skills section has ${skillItems} items (-5).`);
  parts.deductions = { points: -(repetition + dump), of: 0 };

  const total = Object.values(parts).reduce((a, p) => a + p.points, 0);
  const score = Math.max(0, Math.min(100, Math.round(total)));
  for (const p of Object.values(parts)) p.points = Math.round(p.points * 10) / 10;

  const gaps = statuses
    .filter((s) => s.evidence === "gap" || s.evidence === "related_only")
    .map((s) => ({
      phrase: s.phrase,
      importance: s.importance,
      note: s.evidence === "related_only" ? "Only a related skill is in the master CV; it doesn't count and isn't added." : "Not in the master CV; left out, never invented.",
    }));
  const unused = statuses.filter((s) => s.evidence === "have" && s.credit === 0).map((s) => ({ phrase: s.phrase, backedBy: s.backedBy }));
  for (const u of unused) suggestions.push(`"${u.phrase}" is backed by ${u.backedBy.slice(0, 3).join(", ")} but not printed. Pick that line or add it to Skills.`);
  for (const s of statuses) {
    if (s.evidence === "have" && s.credit > 0 && !s.adWording) suggestions.push(`Use the ad's own wording "${s.phrase}" once (a truthful rewording of a line that backs it).`);
    if (s.evidence === "have" && s.importance === "must" && !s.inBullets) {
      const key = s.skill ? skillKey(aliases, s.skill) : s.phrase.toLowerCase();
      const lines = [...new Set((evidence.skills.get(key) ?? []).flatMap((src) => (src.bulletId ? [src.bulletId] : [])))];
      suggestions.push(
        lines.length
          ? `Must-have "${s.phrase}" isn't in any printed Experience or Project line; ${lines.slice(0, 3).join(", ")} back it.`
          : `Must-have "${s.phrase}" is backed only by the owner's summary or Skills list, not by any line; it can't count as shown in work.`,
      );
    }
  }
  for (const r of judged.filter((r) => !reqMet.includes(r))) suggestions.push(`Requirement "${r.phrase}" isn't answered in the CV's text. Don't claim it if it isn't true.`);
  for (const r of byHand) warnings.push(`Check by hand: "${r.phrase}" (not scored).`);

  const label2: ScoreResult["label"] = score >= 80 ? "Strong" : score >= 65 ? "Good, gaps listed" : score >= 50 ? "Stretch" : "Weak fit, you decide";
  return { score, label: label2, parts, terms: statuses, gaps, unused, suggestions, warnings };
}
