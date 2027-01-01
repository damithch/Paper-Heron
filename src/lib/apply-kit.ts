/**
 * The apply kit: every answer a job site's application form usually asks for, taken from the job's
 * newest tailored CV (what its PDF prints) and cover letter, ready to copy. Nothing here fills in,
 * signs in to or submits anything; voluntary disclosures, work authorization and declarations are
 * left to the owner.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { requireJob, tailoredDoc, type RenderReport } from "@/lib/tailor/service";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function fmtDate(d?: string): string {
  if (!d) return "";
  const [y, m] = d.split("-");
  return m ? `${MONTHS[Number(m) - 1]} ${y}` : y;
}
const range = (a?: string, b?: string, current = true) => [fmtDate(a), b ? fmtDate(b) : current && a ? "Present" : ""].filter(Boolean).join(" – ");

export type KitField = { label: string; value: string };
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
  skills: KitField[];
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
    skills: [],
    allSkills: "",
    letter: letter?.body.trim() ?? null,
  };
  if (!cvRow) return kit;

  const { doc } = await tailoredDoc(cvRow.id);
  // Only what the PDF printed: bullets the renderer trimmed are left out, short wordings used.
  const report = cvRow.trimLog as RenderReport | null;
  const hidden = new Set(report?.options?.hidden ?? []);
  const short = new Set(report?.options?.short ?? []);
  const lines = (list: { id: string; text: string; short?: string }[]) =>
    list.filter((b) => !hidden.has(b.id)).map((b) => (short.has(b.id) && b.short ? b.short : b.text));
  const bullets = (list: { id: string; text: string; short?: string }[]) => lines(list).map((l) => `• ${l}`).join("\n");

  const b = doc.basics;
  const parts = b.name.trim().split(/\s+/);
  const place = [b.location?.city, b.location?.region].filter(Boolean).join(", ");
  kit.personal = [
    { label: "Full name", value: b.name },
    { label: "First name", value: parts[0] ?? "" },
    { label: "Last name", value: parts.slice(1).join(" ") },
    { label: "Email", value: b.email ?? "" },
    { label: "Phone", value: b.phone ?? "" },
    { label: "Location", value: place },
    { label: "Headline", value: b.label },
  ].filter((f) => f.value);
  kit.links = [
    ...b.profiles.map((p) => ({ label: p.network, value: p.url })),
    ...(b.url ? [{ label: "Website", value: b.url }] : []),
  ];
  kit.summary = b.summary || null;

  kit.work = doc.work.map((w) => ({
    heading: w.position,
    sub: [w.name, w.location].filter(Boolean).join(" · "),
    fields: [
      { label: "Job title", value: w.position },
      { label: "Company", value: w.name },
      { label: "Location", value: w.location ?? "" },
      { label: "From", value: fmtDate(w.startDate) },
      { label: "To", value: w.endDate ? fmtDate(w.endDate) : "Present (current job)" },
      { label: "Description", value: bullets(w.highlights) },
    ].filter((f) => f.value),
  }));
  kit.projects = doc.projects
    .filter((p) => !p.hidden)
    .map((p) => {
      const desc = bullets(p.highlights);
      const tech = p.tech?.length ? `Tech: ${p.tech.join(", ")}` : "";
      return {
        heading: p.name,
        sub: [p.type, range(p.startDate, p.endDate, false)].filter(Boolean).join(" · "),
        fields: [
          { label: "Name", value: p.name },
          { label: "Link", value: p.url ?? "" },
          { label: "Description", value: [desc, tech].filter(Boolean).join("\n") },
        ].filter((f) => f.value),
      };
    });
  kit.education = doc.education.map((e) => ({
    heading: [e.studyType, e.area].filter(Boolean).join(", "),
    sub: e.institution,
    fields: [
      { label: "School", value: e.institution },
      { label: "Degree", value: e.studyType },
      { label: "Field of study", value: e.area ?? "" },
      { label: "From", value: fmtDate(e.startDate) },
      { label: "To", value: e.endDate ? fmtDate(e.endDate) : e.startDate ? "Present" : "" },
      { label: "Grade", value: e.score ?? "" },
      { label: "Details", value: bullets(e.highlights) },
    ].filter((f) => f.value),
  }));
  kit.skills = doc.skills.map((g) => ({ label: g.name, value: g.keywords.join(", ") }));
  kit.allSkills = [...new Set(doc.skills.flatMap((g) => g.keywords))].join(", ");
  return kit;
}
