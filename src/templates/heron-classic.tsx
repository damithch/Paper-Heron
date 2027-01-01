/**
 * Heron Classic: the first Paper Heron template, built to the README's layout rules.
 *
 * - One column, one reading order, plain section headings.
 * - Name and contact details as plain text at the top of page 1 (no page header or footer).
 * - Every entry starts with title and dates, then company or school and place, in the same order.
 * - No tables, text boxes, images or icons. Ligatures and hyphenation are off.
 * - Every entry has break-inside: avoid, and a heading stays with the entry under it.
 *
 * The same component renders the editor preview and the PDF. `cvModel` builds what the template
 * prints, and the parse check reads the same model to know what it should find in the PDF.
 */
import type { MasterCv } from "@/lib/master-cv-schema";
import { displayUrl, formatRange, hrefFor } from "@/lib/cv-format";
import type { RenderOptions, TemplateProps, TemplateSettings } from "./types";

export const heronClassic: TemplateSettings = {
  key: "heron-classic",
  name: "Heron Classic",
  pageLimit: 2,
  marginsMm: { top: 13, right: 15, bottom: 13, left: 15 },
  fontSizePt: 9.5,
  font: "Inter",
  accent: "#1f4e79",
  spacingSteps: [1, 0.85, 0.7],
  projectStyle: "paragraph",
};

export type ModelBullet = { id: string; text: string };
export type ModelEntry = {
  id: string;
  title: string;
  /** Shown after the title in lighter text, e.g. "Client Project". */
  tag?: string;
  dates: string;
  org?: string;
  place?: string;
  lines: string[];
  bullets: ModelBullet[];
  tech?: string;
  link?: { text: string; href: string; note?: string };
};
export type ModelSection =
  | { key: "summary"; heading: string; text: string }
  | { key: "experience" | "projects" | "education"; heading: string; entries: ModelEntry[] }
  | { key: "skills"; heading: string; groups: { id: string; name: string; keywords: string }[] }
  | { key: "references"; heading: string; refs: { id: string; name: string; body: string }[] };

export type CvModel = {
  name: string;
  label: string;
  contact: { text: string; href?: string }[];
  email?: string;
  phone?: string;
  sections: ModelSection[];
};

/** What the template prints for this CV and these trim options. */
export function cvModel(cv: MasterCv, options: RenderOptions = {}): CvModel {
  const hidden = new Set(options.hidden ?? []);
  const short = new Set(options.short ?? []);
  const bullets = (list: MasterCv["work"][number]["highlights"]): ModelBullet[] =>
    list
      .filter((b) => !hidden.has(b.id))
      .map((b) => ({ id: b.id, text: short.has(b.id) && b.short ? b.short : b.text }));

  const b = cv.basics;
  const place = [b.location?.city, b.location?.region].filter(Boolean).join(", ");
  const contact: CvModel["contact"] = [];
  if (place) contact.push({ text: place });
  if (b.email) contact.push({ text: b.email, href: `mailto:${b.email}` });
  if (b.phone) contact.push({ text: b.phone, href: `tel:${b.phone.replace(/\s+/g, "")}` });
  for (const p of b.profiles) contact.push({ text: displayUrl(p.url), href: hrefFor(p.url) });
  if (b.url) contact.push({ text: displayUrl(b.url), href: hrefFor(b.url) });

  const sections: ModelSection[] = [];
  if (b.summary) sections.push({ key: "summary", heading: "Summary", text: b.summary });

  if (cv.work.length)
    sections.push({
      key: "experience",
      heading: "Experience",
      entries: cv.work.map((w) => ({
        id: w.id,
        title: w.position,
        dates: formatRange(w.startDate, w.endDate),
        org: w.name,
        place: w.location,
        lines: [],
        bullets: bullets(w.highlights),
        tech: w.tech?.length ? `Tech: ${w.tech.join(", ")}` : undefined,
      })),
    });

  if (cv.education.length)
    sections.push({
      key: "education",
      heading: "Education",
      entries: cv.education.map((e) => ({
        id: e.id,
        title: [e.studyType, e.area].filter(Boolean).join(" "),
        dates: formatRange(e.startDate, e.endDate),
        org: e.institution,
        place: e.location,
        lines: [[e.status, e.score].filter(Boolean).join(" · ")].filter(Boolean),
        bullets: bullets(e.highlights),
      })),
    });

  if (cv.skills.length)
    sections.push({
      key: "skills",
      heading: "Skills",
      groups: cv.skills.map((g) => ({ id: g.id, name: g.name, keywords: g.keywords.join(", ") })),
    });

  if (cv.projects.length)
    sections.push({
      key: "projects",
      heading: "Projects",
      entries: cv.projects.map((p) => ({
        id: p.id,
        title: p.name,
        tag: p.type,
        dates: p.startDate || p.endDate ? formatRange(p.startDate, p.endDate) : "",
        lines: [],
        bullets: bullets(p.highlights),
        tech: p.tech?.length ? `Tech: ${p.tech.join(", ")}` : undefined,
        link: p.url ? { text: displayUrl(p.url), href: hrefFor(p.url), note: p.urlNote } : undefined,
      })),
    });

  if (cv.references.length && !options.hideReferences)
    sections.push({
      key: "references",
      heading: "References",
      refs: cv.references.map((r) => ({ id: r.id, name: r.name, body: r.reference })),
    });

  return { name: b.name, label: b.label, contact, email: b.email, phone: b.phone, sections };
}

/**
 * The template's CSS. `page` adds the @page rule for printing; the preview leaves it out and
 * draws the A4 sheet itself with the same margins.
 */
export function heronClassicCss(settings: TemplateSettings, options: RenderOptions = {}, page = true): string {
  const s = settings.spacingSteps[options.spacingStep ?? 0] ?? 1;
  const m = settings.marginsMm;
  const mm = (v: number) => `${(v * s).toFixed(2)}mm`;
  return `
${page ? `@page { size: A4; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm; }
html, body { margin: 0; padding: 0; background: #fff; }` : ""}
.ph-cv {
  font-family: "${settings.font}", Arial, Helvetica, sans-serif;
  font-size: ${settings.fontSizePt}pt;
  line-height: ${(1.22 + 0.14 * s).toFixed(3)};
  color: #1d2125;
  font-variant-ligatures: none;
  font-feature-settings: "liga" 0, "clig" 0, "calt" 0;
  hyphens: manual;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
  text-align: left;
}
.ph-cv * { box-sizing: border-box; margin: 0; padding: 0; }
.ph-cv a { color: inherit; text-decoration: none; }
.ph-head { margin-bottom: ${mm(3.2)}; }
.ph-name { font-size: 2.15em; font-weight: 700; line-height: 1.1; letter-spacing: 0; color: #111418; }
.ph-label { font-size: 1.12em; font-weight: 600; color: ${settings.accent}; margin-top: ${mm(0.8)}; }
.ph-contact { margin-top: ${mm(1.4)}; color: #3b424a; }
.ph-contact .ph-nowrap { white-space: nowrap; }
.ph-contact .ph-sep { color: #9aa3ad; padding: 0 0.2em; }
.ph-sec { margin-top: ${mm(3.6)}; }
.ph-sec > h2 {
  font-size: 1.12em; font-weight: 700; color: ${settings.accent};
  border-bottom: 0.3mm solid ${settings.accent}33; padding-bottom: ${mm(0.6)}; margin-bottom: ${mm(1.6)};
  break-after: avoid; page-break-after: avoid;
}
.ph-entry, .ph-block { break-inside: avoid; page-break-inside: avoid; }
.ph-entry + .ph-entry, .ph-block + .ph-block { margin-top: ${mm(2.4)}; }
.ph-row { display: flex; justify-content: space-between; align-items: baseline; gap: 4mm; }
.ph-title { font-weight: 600; color: #111418; }
.ph-tag { font-weight: 400; color: #5a636d; }
.ph-date { white-space: nowrap; color: #3b424a; font-variant-numeric: tabular-nums; }
.ph-sub { color: #3b424a; }
.ph-line { color: #3b424a; }
.ph-cv ul { margin-top: ${mm(0.8)}; padding-left: 4.2mm; list-style: disc; }
.ph-cv li { padding-left: 0.6mm; }
.ph-cv li + li { margin-top: ${mm(0.5)}; }
.ph-desc { margin-top: ${mm(0.6)}; }
.ph-tech { margin-top: ${mm(0.6)}; color: #4a525b; font-size: 0.95em; }
.ph-skill + .ph-skill { margin-top: ${mm(0.7)}; }
.ph-skill strong { font-weight: 600; color: #111418; }
.ph-ref-name { font-weight: 600; color: #111418; }
.ph-ref-body { white-space: pre-line; color: #3b424a; }
`;
}

function Entry({ e, style }: { e: ModelEntry; style: TemplateSettings["projectStyle"] | "bullets" }) {
  return (
    <div className="ph-entry" data-block="" data-id={e.id}>
      <div className="ph-row">
        <span className="ph-title">
          {e.title}
          {e.tag ? <span className="ph-tag"> ({e.tag})</span> : null}
        </span>
        {e.dates ? <span className="ph-date">{e.dates}</span> : null}
      </div>
      {e.org || e.place ? (
        <div className="ph-row ph-sub">
          <span>{e.org}</span>
          {e.place ? <span>{e.place}</span> : null}
        </div>
      ) : null}
      {e.lines.map((l) => (
        <p className="ph-line" key={l}>
          {l}
        </p>
      ))}
      {e.bullets.length ? (
        style === "paragraph" ? (
          <p className="ph-desc">
            {e.bullets.map((b, i) => (
              <span key={b.id} data-id={b.id}>
                {i ? " " : ""}
                {b.text}
              </span>
            ))}
          </p>
        ) : (
          <ul>
            {e.bullets.map((b) => (
              <li key={b.id} data-id={b.id}>
                {b.text}
              </li>
            ))}
          </ul>
        )
      ) : null}
      {e.tech || e.link ? (
        <p className="ph-tech">
          {e.tech}
          {e.tech && e.link ? " | " : ""}
          {e.link ? (
            <>
              Repo: <a href={e.link.href}>{e.link.text}</a>
              {e.link.note ? ` ${e.link.note}` : ""}
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

export function HeronClassic({ cv, settings, options }: TemplateProps) {
  const model = cvModel(cv, options);
  return (
    <article className="ph-cv">
      <header className="ph-head" data-block="">
        <h1 className="ph-name">{model.name}</h1>
        {model.label ? <p className="ph-label">{model.label}</p> : null}
        <p className="ph-contact">
          {model.contact.map((c, i) => (
            <span key={c.text} className="ph-contact-item">
              {i ? <span className="ph-sep"> | </span> : null}
              <span className="ph-nowrap">{c.href ? <a href={c.href}>{c.text}</a> : c.text}</span>
            </span>
          ))}
        </p>
      </header>
      {model.sections.map((sec) => (
        <section className="ph-sec" key={sec.key} data-section={sec.key}>
          <h2 data-heading="">{sec.heading}</h2>
          {sec.key === "summary" ? (
            <p className="ph-block" data-block="">
              {sec.text}
            </p>
          ) : null}
          {sec.key === "experience" || sec.key === "education" || sec.key === "projects"
            ? sec.entries.map((e) => (
                <Entry key={e.id} e={e} style={sec.key === "projects" ? settings.projectStyle : "bullets"} />
              ))
            : null}
          {sec.key === "skills" ? (
            <div className="ph-block" data-block="">
              {sec.groups.map((g) => (
                <p className="ph-skill" key={g.id}>
                  <strong>{g.name}:</strong> {g.keywords}
                </p>
              ))}
            </div>
          ) : null}
          {sec.key === "references"
            ? sec.refs.map((r) => (
                <div className="ph-block" data-block="" key={r.id}>
                  <p className="ph-ref-name">{r.name}</p>
                  <p className="ph-ref-body">{r.body}</p>
                </div>
              ))
            : null}
        </section>
      ))}
    </article>
  );
}
