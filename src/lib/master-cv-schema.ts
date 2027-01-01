/**
 * The shape of the master CV: JSON Resume (https://jsonresume.org/) with two additions.
 * 1. Every entry and every bullet has a stable `id`, so tailored CVs can point at it.
 * 2. Every bullet has `skills` tags, so the ATS scorer can find evidence for each skill.
 * Bullets can also carry a `short` wording (used when a CV must be trimmed) and a `priority`.
 */
import { z } from "zod";

const id = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, "ids are lower-case words joined by dashes, e.g. work-sala-1");

/** YYYY, YYYY-MM or YYYY-MM-DD. Leave endDate out for "Present". */
const isoDate = z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/, "dates are YYYY, YYYY-MM or YYYY-MM-DD");

export const bulletSchema = z.object({
  id,
  text: z.string().min(1),
  short: z.string().min(1).optional(),
  skills: z.array(z.string().min(1)).default([]),
  /** 1 = keep whenever possible, 3 = first to drop when trimming. */
  priority: z.number().int().min(1).max(3).default(2),
  /** True for text that was written for the owner and still needs their check. */
  draft: z.boolean().optional(),
});

const entryBase = {
  id,
  /** Canonical skill tags for the whole entry (names from the alias list). */
  skills: z.array(z.string().min(1)).default([]),
  /** The "Tech:" line exactly as the owner wrote it, for display. */
  tech: z.array(z.string().min(1)).optional(),
  highlights: z.array(bulletSchema).default([]),
  draft: z.boolean().optional(),
};

export const workSchema = z.object({
  ...entryBase,
  position: z.string(),
  name: z.string(),
  location: z.string().optional(),
  startDate: isoDate,
  endDate: isoDate.optional(),
  url: z.string().optional(),
});

export const educationSchema = z.object({
  ...entryBase,
  institution: z.string(),
  studyType: z.string(),
  area: z.string().optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  /** e.g. "Undergraduate Student". */
  status: z.string().optional(),
  score: z.string().optional(),
  location: z.string().optional(),
});

export const projectSchema = z.object({
  ...entryBase,
  name: z.string(),
  /** A label shown next to the name, e.g. "Client Project". */
  type: z.string().optional(),
  url: z.string().optional(),
  /** Extra text printed after the repo link, e.g. "(private, access on request)". */
  urlNote: z.string().optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  /** Always printed on tailored CVs (the owner asked for it to stay). */
  pinned: z.boolean().optional(),
  /** Kept in the master CV but never printed, on the master CV or a tailored one. */
  hidden: z.boolean().optional(),
  /** In the project library: left off the master CV's own PDF, but tailored CVs may pick it. */
  libraryOnly: z.boolean().optional(),
  /** Where the facts in this entry came from, for the owner's check. Never printed. */
  sourceNote: z.string().optional(),
});

export const skillGroupSchema = z.object({
  id,
  name: z.string(),
  keywords: z.array(z.string().min(1)),
});

/** JSON Resume's languages, e.g. { language: "English", fluency: "Professional working" }. */
export const languageSchema = z.object({
  language: z.string().min(1),
  fluency: z.string().optional(),
});

export const referenceSchema = z.object({
  id,
  name: z.string(),
  reference: z.string(),
});

export const masterCvSchema = z.object({
  basics: z.object({
    name: z.string(),
    label: z.string(),
    email: z.string().optional(),
    phone: z.string().optional(),
    url: z.string().optional(),
    summary: z.string(),
    location: z.object({ city: z.string().optional(), region: z.string().optional() }).optional(),
    profiles: z.array(z.object({ network: z.string(), url: z.string() })).default([]),
  }),
  work: z.array(workSchema).default([]),
  education: z.array(educationSchema).default([]),
  skills: z.array(skillGroupSchema).default([]),
  projects: z.array(projectSchema).default([]),
  references: z.array(referenceSchema).default([]),
  languages: z.array(languageSchema).optional(),
  meta: z
    .object({
      source: z.string().optional(),
      notes: z.array(z.string()).optional(),
    })
    .optional(),
});

export type MasterCv = z.infer<typeof masterCvSchema>;
export type Bullet = z.infer<typeof bulletSchema>;

/** Returns every id that appears more than once, so the import can refuse the file. */
export function duplicateIds(cv: MasterCv): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  const add = (i: string) => (seen.has(i) ? dupes.add(i) : seen.add(i));
  for (const section of [cv.work, cv.education, cv.projects]) {
    for (const entry of section) {
      add(entry.id);
      entry.highlights.forEach((b) => add(b.id));
    }
  }
  cv.skills.forEach((g) => add(g.id));
  cv.references.forEach((r) => add(r.id));
  return [...dupes];
}

/** Counts for the home page and the import report. */
export function countCv(cv: MasterCv) {
  const entries = [...cv.work, ...cv.education, ...cv.projects];
  const bullets = entries.flatMap((e) => e.highlights);
  const tags = new Set<string>([...entries.flatMap((e) => e.skills), ...bullets.flatMap((b) => b.skills)]);
  return {
    work: cv.work.length,
    education: cv.education.length,
    projects: cv.projects.length,
    bullets: bullets.length,
    untaggedBullets: bullets.filter((b) => b.skills.length === 0).length,
    skillTags: tags.size,
    drafts: entries.filter((e) => e.draft).length + bullets.filter((b) => b.draft).length,
  };
}

/** Every distinct skill tag used in the CV. */
export function skillTags(cv: MasterCv): string[] {
  const entries = [...cv.work, ...cv.education, ...cv.projects];
  return [
    ...new Set([...entries.flatMap((e) => e.skills), ...entries.flatMap((e) => e.highlights.flatMap((b) => b.skills))]),
  ].sort();
}
