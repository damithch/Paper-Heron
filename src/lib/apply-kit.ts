/**
 * The apply kit: every answer a job site's application form usually asks for, taken from the job's
 * newest tailored CV (what its PDF prints) and cover letter, ready to copy. Nothing here fills in,
 * signs in to or submits anything; voluntary disclosures, work authorization and declarations are
 * left to the owner.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireJob, tailoredDoc, type RenderReport } from "@/lib/tailor/service";

/** Workday-style MM/YYYY (or YYYY when the CV has only a year). */
function fmtDate(d?: string): string {
  if (!d) return "";
  const [y, m] = d.split("-");
  return m ? `${m}/${y}` : y;
}
const year = (d?: string) => (d ? d.slice(0, 4) : "");
const range = (a?: string, b?: string) => [fmtDate(a), fmtDate(b)].filter(Boolean).join(" – ");

/** Full names for school short forms the CV uses, for forms that want the full name. */
const SCHOOL_NAMES: Record<string, string> = { sliit: "Sri Lanka Institute of Information Technology" };

export type KitField = { label: string; value: string; hint?: string };
export type KitEntry = { heading: string; sub?: string; fields: KitField[] };

export type ApplyKit = {
  job: { id: string; title: string; company: string | null; link: string | null };
  cvId: string | null;
  letterId: string | null;
  cvState: string | null;
  personal: KitField[];
  links: KitField[];
  summary: string | null;
  work: KitEntry[];
  projects: KitEntry[];
  education: KitEntry[];
  languages: KitField[];
  skills: KitField[];
  skillTags: string[];
  allSkills: string;
  letter: string | null;
};

function newest<T extends { createdAt: Date; state: string }>(rows: T[]): T | null {
  return rows.find((r) => r.state === "approved" || r.state === "ready") ?? rows[0] ?? null;
}

export async function getApplyKit(jobId: string): Promise<ApplyKit> {
  const job = await requireJob(jobId);
  const db = getDb();
  const cvRows = await db
    .select({ id: schema.tailoredCvs.id, state: schema.tailoredCvs.state, createdAt: schema.tailoredCvs.createdAt, trimLog: schema.tailoredCvs.trimLog })
    .from(schema.tailoredCvs)
    .where(eq(schema.tailoredCvs.jobId, jobId))
    .orderBy(desc(schema.tailoredCvs.createdAt));
  const letterRows = await db
    .select({ id: schema.coverLetters.id, state: schema.coverLetters.state, createdAt: schema.coverLetters.createdAt, body: schema.coverLetters.body })
    .from(schema.coverLetters)
    .where(and(eq(schema.coverLetters.jobId, jobId), inArray(schema.coverLetters.state, ["draft", "ready", "approved"])))
    .orderBy(desc(schema.coverLetters.createdAt));
  const cvRow = newest(cvRows);
  const letter = newest(letterRows);

  const kit: ApplyKit = {
    job: { id: job.id, title: job.title, company: job.org, link: job.link && /^https?:\/\//i.test(job.link) ? job.link : null },
    cvId: cvRow?.id ?? null,
    letterId: letter?.id ?? null,
    cvState: cvRow?.state ?? null,
    personal: [],
    links: [],
    summary: null,
    work: [],
    projects: [],
    education: [],
    languages: [],
    skills: [],
    skillTags: [],
    allSkills: "",
    letter: letter?.body.trim() ?? null,
  };
  if (!cvRow) return kit;

  const { doc, master } = await tailoredDoc(cvRow.id);
  // Only what the PDF printed: bullets the renderer trimmed are left out, short wordings used.
  const report = cvRow.trimLog as RenderReport | null;
  const hidden = new Set(report?.options?.hidden ?? []);
  const short = new Set(report?.options?.short ?? []);
  const lines = (list: { id: string; text: string; short?: string }[]) =>
    list.filter((b) => !hidden.has(b.id)).map((b) => (short.has(b.id) && b.short ? b.short : b.text));
  const bullets = (list: { id: string; text: string; short?: string }[], tech?: string[]) =>
    [...lines(list).map((l) => `• ${l}`), ...(tech?.length ? [`Tech: ${tech.join(", ")}`] : [])].join("\n");

  const b = doc.basics;
  const parts = b.name.trim().split(/\s+/);
  // Address, phone and date of birth are left out on purpose: the owner types those into each form.
  kit.personal = [
    { label: "Full name", value: b.name, hint: "Use this exact name on every form so it matches the CV." },
    { label: "First name", value: parts[0] ?? "" },
    { label: "Last name", value: parts.slice(1).join(" ") },
    { label: "Email", value: b.email ?? "" },
  ].filter((f) => f.value);
  kit.links = [
    ...(b.url ? [{ label: "Website (portfolio)", value: b.url }] : []),
    ...b.profiles.filter((p) => !/linkedin/i.test(p.network)).map((p) => ({ label: `Website (${p.network})`, value: p.url })),
    ...b.profiles.filter((p) => /linkedin/i.test(p.network)).map((p) => ({ label: "LinkedIn", value: p.url })),
  ];
  kit.summary = b.summary || null;

  kit.work = doc.work.map((w) => ({
    heading: w.position,
    sub: [w.name, w.location].filter(Boolean).join(" · "),
    fields: [
      { label: "Job title", value: w.position },
      { label: "Company", value: w.name },
      { label: "Location", value: w.location ?? "" },
      { label: "From (MM/YYYY)", value: fmtDate(w.startDate) },
      w.endDate ? { label: "To (MM/YYYY)", value: fmtDate(w.endDate) } : { label: "To", value: "Tick \"I currently work here\"" },
      { label: "Role description", value: bullets(w.highlights, w.tech) },
    ].filter((f) => f.value),
  }));
  kit.projects = doc.projects
    .filter((p) => !p.hidden)
    .map((p) => {
      return {
        heading: p.name,
        sub: [p.type, range(p.startDate, p.endDate)].filter(Boolean).join(" · "),
        fields: [
          { label: "Name", value: p.name },
          { label: "Link", value: p.url ?? "" },
          { label: "Description", value: bullets(p.highlights, p.tech) },
        ].filter((f) => f.value),
      };
    });
  kit.education = doc.education.map((e) => ({
    heading: [e.studyType, e.area].filter(Boolean).join(", "),
    sub: e.institution,
    fields: [
      { label: "School or university", value: SCHOOL_NAMES[e.institution.trim().toLowerCase()] ?? e.institution, hint: SCHOOL_NAMES[e.institution.trim().toLowerCase()] ? `Your CV says ${e.institution}.` : undefined },
      {
        label: "Degree (as on your CV)",
        value: e.studyType,
        hint: /b\.?\s?sc/i.test(e.studyType) ? 'Workday lists this as "Bachelor of Science (B.S.)".' : undefined,
      },
      {
        label: "Field of study (as on your CV)",
        value: e.area ?? "",
        hint: /software engineering/i.test(e.area ?? "") ? 'Workday has no Software Engineering; "Computer and Information Science" was used for Sysco LABS.' : undefined,
      },
      { label: "Overall result (GPA)", value: e.score ?? "" },
      { label: "From (year)", value: year(e.startDate) },
      { label: "To (year, or expected)", value: year(e.endDate) },
    ].filter((f) => f.value),
  }));
  kit.languages = (master.languages ?? []).map((l) => ({ label: l.language, value: l.fluency ? `${l.language}: ${l.fluency}` : l.language }));
  kit.skills = doc.skills.map((g) => ({ label: g.name, value: g.keywords.join(", ") }));
  kit.skillTags = [...new Set(doc.skills.flatMap((g) => g.keywords))];
  kit.allSkills = kit.skillTags.join(", ");
  return kit;
}
