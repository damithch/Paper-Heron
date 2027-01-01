/**
 * Heron Classic: the Paper Heron template, drawn to match the owner's own CV.
 *
 * - Alegreya, 10pt body, near-black text (#111) on white, A4 with 20.5mm side margins.
 * - Header: name in capitals, the headline in italics, contact details with small icons, and the
 *   owner's photo in a circle on the right (only when a photo is saved; it lives in the database,
 *   never in the repo).
 * - Section headings in capitals with a thin rule under them, in one reading order.
 * - Entries: title in bold with dates on the right, then company or school in italics with the
 *   place on the right. Projects are one paragraph, with a smaller "Tech: … | Repo: …" line.
 * - Skills in two columns. Icons are drawing only (no text), so the PDF text stays clean.
 * - Every entry has break-inside: avoid, and a heading stays with the entry under it.
 *
 * The same component renders the editor preview and the PDF. `cvModel` builds what the template
 * prints, and the parse check reads the same model to know what it should find in the PDF.
 */
import type { ReactNode } from "react";
import type { MasterCv } from "@/lib/master-cv-schema";
import { displayUrl, formatRange, hrefFor } from "@/lib/cv-format";
import type { RenderOptions, TemplateProps, TemplateSettings } from "./types";

export const heronClassic: TemplateSettings = {
  key: "heron-classic",
  name: "Heron Classic",
  pageLimit: 2,
  marginsMm: { top: 11.5, right: 20.5, bottom: 11, left: 20.5 },
  fontSizePt: 10,
  font: "Alegreya",
  accent: "#111111",
  spacingSteps: [1, 0.85, 0.7],
  projectStyle: "paragraph",
};

export type ModelBullet = { id: string; text: string };
export type ModelEntry = {
  id: string;
  title: string;
  /** Shown after the title, e.g. "Client Project". */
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

export type ContactKind = "email" | "phone" | "place" | "linkedin" | "github" | "web";
export type CvModel = {
  name: string;
  label: string;
  contact: { text: string; href?: string; kind: ContactKind }[];
  email?: string;
  phone?: string;
  sections: ModelSection[];
};

function profileKind(network: string, url: string): ContactKind {
  const s = `${network} ${url}`.toLowerCase();
  if (s.includes("linkedin")) return "linkedin";
  if (s.includes("github")) return "github";
  return "web";
}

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
  // Same order as the original CV: email, phone, place, then profiles, then the website.
  const contact: CvModel["contact"] = [];
  if (b.email) contact.push({ text: b.email, href: `mailto:${b.email}`, kind: "email" });
  if (b.phone) contact.push({ text: b.phone, href: `tel:${b.phone.replace(/\s+/g, "")}`, kind: "phone" });
  if (place) contact.push({ text: place, kind: "place" });
  for (const p of b.profiles) contact.push({ text: displayUrl(p.url), href: hrefFor(p.url), kind: profileKind(p.network, p.url) });
  if (b.url) contact.push({ text: displayUrl(b.url), href: hrefFor(b.url), kind: "web" });

  const sections: ModelSection[] = [];
  if (b.summary) sections.push({ key: "summary", heading: "About Me", text: b.summary });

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
        tech: w.tech?.length ? w.tech.join(", ") : undefined,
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
        lines: [[e.status, e.score].filter(Boolean).join(" ")].filter(Boolean),
        bullets: bullets(e.highlights),
      })),
    });

  if (cv.skills.length)
    sections.push({
      key: "skills",
      heading: "Skills",
      groups: cv.skills.map((g) => ({ id: g.id, name: g.name, keywords: g.keywords.join(", ") })),
    });

  // Hidden projects never print; library-only ones print only when a tailored CV picks them.
  const projects = cv.projects.filter((p) => !p.hidden && !p.libraryOnly);
  if (projects.length)
    sections.push({
      key: "projects",
      heading: "Projects",
      entries: projects.map((p) => ({
        id: p.id,
        title: p.name,
        tag: p.type,
        dates: p.startDate || p.endDate ? formatRange(p.startDate, p.endDate) : "",
        lines: [],
        bullets: bullets(p.highlights),
        tech: p.tech?.length ? p.tech.join(", ") : undefined,
        // Printed as written (the original keeps ".git"), without the https:// part.
        link: p.url ? { text: p.url.replace(/^https?:\/\//, ""), href: hrefFor(p.url), note: p.urlNote } : undefined,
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
 * draws the A4 sheet itself with the same margins. Gaps shrink with the spacing step; the text
 * size never does.
 */
export function heronClassicCss(settings: TemplateSettings, options: RenderOptions = {}, page = true): string {
  const s = settings.spacingSteps[options.spacingStep ?? 0] ?? 1;
  const m = settings.marginsMm;
  const pt = (v: number) => `${(v * s).toFixed(2)}pt`;
  const ink = settings.accent;
  return `
${page ? `@page { size: A4; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm; }
html, body { margin: 0; padding: 0; background: #fff; }` : ""}
.ph-cv {
  font-family: "${settings.font}", Georgia, "Times New Roman", serif;
  font-size: ${settings.fontSizePt}pt;
  line-height: ${(1.18 + 0.12 * s).toFixed(3)};
  color: ${ink};
  background: #fff;
  font-variant-ligatures: none;
  font-feature-settings: "liga" 0, "clig" 0, "calt" 0;
  hyphens: manual;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
  text-align: left;
}
.ph-cv * { box-sizing: border-box; margin: 0; padding: 0; }
.ph-cv a { color: inherit; text-decoration: none; }
.ph-head { display: flex; align-items: flex-start; gap: 6mm; }
.ph-head-main { flex: 1 1 auto; min-width: 0; }
.ph-name { font-size: 23pt; font-weight: 700; line-height: 1.05; letter-spacing: 0.01em; }
.ph-label { font-size: 14pt; font-style: italic; line-height: 1.2; margin-top: ${pt(2.6)}; }
/* Three columns as wide as their first-row items, like the original; long items span two. */
.ph-contact { display: grid; grid-template-columns: repeat(3, max-content); column-gap: 30pt; row-gap: ${pt(7)}; margin-top: ${pt(8.3)}; }
.ph-ci-wide { grid-column: span 2; }
.ph-ci { display: inline-flex; align-items: center; gap: 7.8pt; white-space: nowrap; }
.ph-ci svg { width: 8.2pt; height: 8.2pt; flex: none; fill: ${ink}; }
.ph-photo { flex: none; width: 24mm; height: 24mm; border-radius: 50%; object-fit: cover; display: block; }
.ph-sec { margin-top: ${pt(12.8)}; }
.ph-head + .ph-sec { margin-top: ${pt(12.3)}; }
.ph-sec > h2 {
  font-size: 12.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.045em; line-height: 1.2;
  border-bottom: 1.1pt solid ${ink}; padding-bottom: ${pt(0.4)}; margin-bottom: ${pt(6)};
  break-after: avoid; page-break-after: avoid;
}
.ph-entry, .ph-block { break-inside: avoid; page-break-inside: avoid; }
.ph-entry + .ph-entry, .ph-block + .ph-block { margin-top: ${pt(8)}; }
.ph-row { display: flex; justify-content: space-between; align-items: baseline; gap: 4mm; }
.ph-title { font-weight: 700; }
.ph-date { white-space: nowrap; font-variant-numeric: lining-nums; }
.ph-org { font-style: italic; }
.ph-cv ul { padding-left: 12pt; list-style: disc; margin-top: ${pt(0.8)}; }
.ph-desc { margin-top: ${pt(1)}; }
.ph-tech { font-size: 9pt; line-height: ${(1.25 + 0.15 * s).toFixed(3)}; }
.ph-bar { padding: 0 0.45em; }
.ph-tech b { font-weight: 700; }
.ph-skills { display: grid; grid-template-columns: 1fr 1fr; column-gap: 19pt; row-gap: ${pt(6)}; }
.ph-skill-name { font-weight: 700; }
.ph-ref-name b { font-weight: 700; }
.ph-ref-name i { font-style: italic; }
.ph-ref-body { white-space: pre-line; }
`;
}

const ICONS: Record<Exclude<ContactKind, "email">, ReactNode> = {
  phone: (
    <path d="M3.7 1.2c.4-.3 1-.3 1.3.1l1.9 2.3c.3.4.3.9 0 1.3L5.8 6.1c.8 1.7 2.3 3.2 4.1 4.1l1.2-1.1c.4-.3.9-.4 1.3 0l2.3 1.9c.4.3.4.9.1 1.3l-1.1 1.3c-.7.8-1.8 1.1-2.8.7C6.8 13 3 9.2 1.7 5.1c-.3-1 0-2.1.7-2.8z" />
  ),
  place: <path d="M8 .5a5.2 5.2 0 0 0-5.2 5.2C2.8 9.6 8 15.5 8 15.5s5.2-5.9 5.2-9.8A5.2 5.2 0 0 0 8 .5zm0 7.3a2.1 2.1 0 1 1 0-4.2 2.1 2.1 0 0 1 0 4.2z" />,
  linkedin: (
    <path d="M14.2 0H1.8C.8 0 0 .8 0 1.8v12.4c0 1 .8 1.8 1.8 1.8h12.4c1 0 1.8-.8 1.8-1.8V1.8c0-1-.8-1.8-1.8-1.8zM4.8 13.6H2.4V6h2.4v7.6zM3.6 5a1.4 1.4 0 1 1 0-2.8 1.4 1.4 0 0 1 0 2.8zm10 8.6h-2.4V9.9c0-.9 0-2-1.2-2s-1.4 1-1.4 2v3.8H6.2V6h2.3v1c.3-.6 1.1-1.2 2.3-1.2 2.4 0 2.9 1.6 2.9 3.7v4.1z" />
  ),
  github: (
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
  ),
  web: (
    <path
      fillRule="evenodd"
      d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm5.9 7.2h-2.5a12 12 0 0 0-1-4.6 6.4 6.4 0 0 1 3.5 4.6zM8 1.7c.7.9 1.5 2.7 1.7 5.5H6.3C6.5 4.4 7.3 2.6 8 1.7zM5.6 2.6a12 12 0 0 0-1 4.6H2.1a6.4 6.4 0 0 1 3.5-4.6zM2.1 8.8h2.5c.1 1.8.4 3.3 1 4.6a6.4 6.4 0 0 1-3.5-4.6zM8 14.3c-.7-.9-1.5-2.7-1.7-5.5h3.4c-.2 2.8-1 4.6-1.7 5.5zm2.4-.9c.6-1.3.9-2.8 1-4.6h2.5a6.4 6.4 0 0 1-3.5 4.6z"
    />
  ),
};

function ContactIcon({ kind }: { kind: ContactKind }) {
  if (kind === "email")
    // A solid card, as on the original.
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M0 3.2h16v9.6H0z" />
      </svg>
    );
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      {ICONS[kind]}
    </svg>
  );
}

function Entry({ e, style }: { e: ModelEntry; style: TemplateSettings["projectStyle"] | "bullets" }) {
  return (
    <div className="ph-entry" data-block="" data-id={e.id}>
      <div className="ph-row">
        <span className="ph-title">
          {e.title}
          {e.tag ? <> ({e.tag})</> : null}
        </span>
        {e.dates ? <span className="ph-date">{e.dates}</span> : null}
      </div>
      {e.org || e.place ? (
        <div className="ph-row">
          <span className="ph-org">{e.org}</span>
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
          {e.tech ? (
            <>
              <b>Tech:</b> {e.tech}
            </>
          ) : null}
          {e.tech && e.link ? <span className="ph-bar">|</span> : ""}
          {e.link ? (
            <>
              <b>Repo:</b> <a href={e.link.href}>{e.link.text}</a>
              {e.link.note ? ` ${e.link.note}` : ""}
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/** "Name, Role, Company" -> name in bold, role in italics, the rest plain, like the original. */
function RefName({ text }: { text: string }) {
  const parts = text.split(", ");
  if (parts.length < 3) return <b>{text}</b>;
  return (
    <>
      <b>{parts[0]}</b>, <i>{parts[1]}</i>, {parts.slice(2).join(", ")}
    </>
  );
}

export function HeronClassic({ cv, settings, options, photo }: TemplateProps) {
  const model = cvModel(cv, options);
  return (
    <article className="ph-cv">
      <header className="ph-head" data-block="">
        <div className="ph-head-main">
          <h1 className="ph-name">{model.name}</h1>
          {model.label ? <p className="ph-label">{model.label}</p> : null}
          <div className="ph-contact">
            {model.contact.map((c) => (
              <span key={c.text} className={c.text.length > 30 ? "ph-ci ph-ci-wide" : "ph-ci"}>
                <ContactIcon kind={c.kind} />
                {c.href ? <a href={c.href}>{c.text}</a> : <span>{c.text}</span>}
              </span>
            ))}
          </div>
        </div>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="ph-photo" src={photo} alt="" />
        ) : null}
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
            <div className="ph-block ph-skills" data-block="">
              {sec.groups.map((g) => (
                <div key={g.id}>
                  <p className="ph-skill-name">{g.name}</p>
                  <p>{g.keywords}</p>
                </div>
              ))}
            </div>
          ) : null}
          {sec.key === "references"
            ? sec.refs.map((r) => (
                <div className="ph-block" data-block="" key={r.id}>
                  <p className="ph-ref-name">
                    <RefName text={r.name} />
                  </p>
                  <p className="ph-ref-body">{r.body}</p>
                </div>
              ))
            : null}
        </section>
      ))}
    </article>
  );
}
