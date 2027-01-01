/**
 * Skill names, aliases and evidence. The tailoring rules rest on this file:
 * - `AliasIndex` knows which spellings mean the same skill, and which skills are only related.
 * - `buildEvidence` lists where the master CV backs each skill (a bullet, an entry's tags, or the
 *   owner's own Skills section).
 * - `mentions` finds the skills and job terms a piece of text claims, so a rewording, summary,
 *   Skills line or cover letter can be refused when it claims something the master CV doesn't back.
 */
import { skillAliases as starter } from "@/lib/skill-aliases";
import type { MasterCv } from "@/lib/master-cv-schema";

export type AliasRow = { skill: string; alias: string; relation: "same" | "related" };

/** Short or everyday words are matched only with the exact capitals, so "go live" isn't Go. */
const EVERYDAY = new Set(["go", "next", "node", "spring", "shell", "rest", "auth", "express", "react", "cloud", "expo", "git", "sh", "ts", "js", "oracle", "helm", "agile", "payments", "monitoring", "communication", "serverless", "authorization", "authentication"]);

const lc = (s: string) => s.trim().toLowerCase();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A regexp for one surface form, with word edges that also work for "C#", ".NET" and "CI/CD". */
export function formPattern(form: string): RegExp {
  const exact = form.length <= 3 || EVERYDAY.has(lc(form));
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escape(form)}(?![\\p{L}\\p{N}_#+])`, exact ? "gu" : "giu");
}

export class AliasIndex {
  private canon = new Map<string, string>();
  private forms = new Map<string, Set<string>>();
  private rel = new Map<string, Set<string>>();

  constructor(rows: AliasRow[]) {
    const addForm = (skill: string, form: string) => {
      if (!this.forms.has(skill)) this.forms.set(skill, new Set([skill]));
      this.forms.get(skill)!.add(form);
      if (!this.canon.has(lc(form))) this.canon.set(lc(form), skill);
    };
    for (const r of rows) {
      addForm(r.skill, r.skill);
      this.canon.set(lc(r.skill), r.skill);
    }
    for (const r of rows) {
      if (r.relation === "same") addForm(r.skill, r.alias);
      else {
        if (!this.rel.has(r.skill)) this.rel.set(r.skill, new Set());
        this.rel.get(r.skill)!.add(this.canonical(r.alias) ?? r.alias);
      }
    }
  }

  static starter(): AliasIndex {
    return new AliasIndex(starterRows());
  }

  /** "k8s" -> "Kubernetes"; null if the alias list doesn't know it. */
  canonical(name: string): string | null {
    return this.canon.get(lc(name)) ?? null;
  }

  surfaceForms(skill: string): string[] {
    return [...(this.forms.get(skill) ?? new Set([skill]))];
  }

  related(skill: string): string[] {
    return [...(this.rel.get(skill) ?? [])];
  }

  /** Every known skill mentioned in the text. */
  scan(text: string): string[] {
    const found = new Set<string>();
    for (const [skill, forms] of this.forms) {
      for (const f of forms) {
        if (formPattern(f).test(text)) {
          found.add(skill);
          break;
        }
      }
    }
    return [...found];
  }

  /** How many times a skill (any of its spellings) or a plain phrase appears in the text. */
  count(text: string, skillOrPhrase: string): number {
    const skill = this.canonical(skillOrPhrase);
    const forms = skill ? this.surfaceForms(skill) : [skillOrPhrase];
    // Count each position once, longest spelling first, so "React.js" isn't also counted as "React".
    const taken: [number, number][] = [];
    for (const f of [...forms].sort((a, b) => b.length - a.length)) {
      for (const m of text.matchAll(formPattern(f))) {
        const s = m.index!, e = s + m[0].length;
        if (!taken.some(([a, b]) => s < b && e > a)) taken.push([s, e]);
      }
    }
    return taken.length;
  }
}

export function starterRows(): AliasRow[] {
  const rows: AliasRow[] = [];
  for (const [skill, entry] of Object.entries(starter)) {
    rows.push({ skill, alias: skill, relation: "same" });
    for (const a of entry.same ?? []) rows.push({ skill, alias: a, relation: "same" });
    for (const a of entry.related ?? []) rows.push({ skill, alias: a, relation: "related" });
  }
  return rows;
}

export type EvidenceSource = {
  where: "work" | "projects" | "education" | "skills" | "summary";
  entryId?: string;
  bulletId?: string;
  /** True when the entry is current or ended within the last two years. */
  recent: boolean;
};

export type Evidence = {
  /** Canonical skill (or lower-cased tag the alias list doesn't know) -> where it is backed. */
  skills: Map<string, EvidenceSource[]>;
  /** Every word of the master CV, lower-cased, for phrase checks. */
  text: string;
  /** Every number that appears in the master CV. */
  numbers: Set<string>;
};

export const skillKey = (aliases: AliasIndex, name: string) => aliases.canonical(name) ?? lc(name);

function isRecent(end: string | undefined, now: Date): boolean {
  if (!end) return true;
  const [y, m] = end.split("-").map(Number);
  const ended = new Date(y, (m ?? 12) - 1, 28);
  return now.getTime() - ended.getTime() < 2 * 365.25 * 24 * 3600 * 1000;
}

export function buildEvidence(cv: MasterCv, aliases: AliasIndex, now = new Date()): Evidence {
  const skills = new Map<string, EvidenceSource[]>();
  const add = (name: string, src: EvidenceSource) => {
    const k = skillKey(aliases, name);
    if (!skills.has(k)) skills.set(k, []);
    skills.get(k)!.push(src);
  };
  const texts: string[] = [cv.basics.label, cv.basics.summary];

  const sections = [
    ["work", cv.work],
    ["projects", cv.projects],
    ["education", cv.education],
  ] as const;
  for (const [where, entries] of sections) {
    for (const e of entries) {
      const recent = isRecent(e.endDate, now);
      for (const s of [...e.skills, ...(e.tech ?? [])]) add(s, { where, entryId: e.id, recent });
      for (const s of aliases.scan((e.tech ?? []).join(", "))) add(s, { where, entryId: e.id, recent });
      texts.push(...(e.tech ?? []));
      for (const b of e.highlights) {
        for (const s of b.skills) add(s, { where, entryId: e.id, bulletId: b.id, recent });
        for (const s of aliases.scan(b.text)) add(s, { where, entryId: e.id, bulletId: b.id, recent });
        texts.push(b.text, b.short ?? "");
      }
    }
  }
  for (const g of cv.skills) {
    for (const k of g.keywords) {
      add(k, { where: "skills", recent: true });
      for (const s of aliases.scan(k)) add(s, { where: "skills", recent: true });
      texts.push(k);
    }
  }
  for (const s of aliases.scan(cv.basics.summary)) add(s, { where: "summary", recent: true });
  const text = texts.join("\n");
  return { skills, text, numbers: numbersIn(text) };
}

/**
 * The numbers in a text: "40%" -> "40", "1,200" -> "1200", "3.5x" -> "3.5", "10+" -> "10".
 * Digits inside a name ("HTML5", "S3") aren't numbers.
 */
export function numbersIn(text: string): Set<string> {
  return new Set(
    [...text.matchAll(/(?<![\p{L}\p{N}.])(\d+(?:[.,]\d+)*)[kKmMxX]?(?![\p{L}\p{N}])/gu)].map((m) => m[1].replace(/,(?=\d{3}\b)/g, "")),
  );
}

/** Numbers in `text` that none of the allowed sources contain. */
export function newNumbers(text: string, ...allowed: Set<string>[]): string[] {
  return [...numbersIn(text)].filter((n) => !allowed.some((a) => a.has(n)));
}

export type Term = { phrase: string; skill: string | null; importance: "must" | "nice"; kind: string | null };

/**
 * Skills (from the alias list) and job terms that a text claims. Used to refuse claims the master
 * CV doesn't back. Job terms of kind degree / years / location are requirements, not skills, and
 * aren't checked here.
 */
export function claims(text: string, aliases: AliasIndex, terms: Term[]): string[] {
  const found = new Set(aliases.scan(text));
  for (const t of terms) {
    if (REQUIREMENT_KINDS.has(t.kind ?? "")) continue;
    if (t.skill) {
      if (aliases.count(text, t.skill) > 0 || aliases.count(text, t.phrase) > 0) found.add(t.skill);
    } else if (aliases.count(text, t.phrase) > 0) found.add(lc(t.phrase));
  }
  return [...found];
}

export const REQUIREMENT_KINDS = new Set(["degree", "years", "location", "requirement", "education", "language", "visa"]);

export function backed(ev: Evidence, aliases: AliasIndex, skill: string): boolean {
  return ev.skills.has(skillKey(aliases, skill));
}
