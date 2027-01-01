/**
 * Renders a CV to an A4 PDF within its page limit, following the README's trim order:
 *
 * 1. Drop priority-3 bullets (the first to go), last section first, keeping any bullet that
 *    carries a must-have term.
 * 2. Switch long bullets to their short wording, where one exists. The only bullet that backs a
 *    must-have term is switched, never dropped.
 * 3. Tighten spacing, one step at a time, down to the template's tightest step. Text size never
 *    changes.
 * 4. Drop priority-2 bullets without a must-have term, the same way. Priority-1 bullets are
 *    never dropped. If it still doesn't fit, stop and report it.
 *
 * The page count is read from the finished PDF after every step, and the last PDF gets the
 * parse check.
 */
import type { MasterCv } from "@/lib/master-cv-schema";
import { pdfFileName } from "@/lib/cv-format";
import { getTemplate, type RenderOptions } from "@/templates";
import { cvModel } from "@/templates/heron-classic";
import { printPdf } from "./browser";
import { buildCvHtml } from "./html";
import { parseCheck, type ParseCheck } from "./parse-check";
import { readPdf } from "./pdf-text";

export type TrimStep = {
  step: 1 | 2 | 3 | 4;
  action: "drop" | "short" | "spacing";
  /** Bullet id, or the spacing step for "spacing". */
  target: string;
  /** Where the bullet was, in words, for the report. */
  label: string;
  pagesAfter: number;
};

export type RenderResult = {
  pdf: Buffer;
  fileName: string;
  pages: number;
  pageLimit: number;
  fits: boolean;
  options: RenderOptions;
  trimLog: TrimStep[];
  /** Why the trim order stopped, when the CV still doesn't fit. */
  stoppedBecause?: string;
  parse: ParseCheck;
  renders: number;
};

type Candidate = {
  id: string;
  entryId: string;
  priority: number;
  label: string;
  hasShort: boolean;
  textLength: number;
  skills: string[];
};

type AnyEntry = { id: string; skills: string[]; highlights: MasterCv["work"][number]["highlights"] };

function candidates(cv: MasterCv): Candidate[] {
  const groups: [string, AnyEntry[], (e: never) => string][] = [
    ["Experience", cv.work, (e: MasterCv["work"][number]) => `${e.position}, ${e.name}`],
    ["Education", cv.education, (e: MasterCv["education"][number]) => e.institution],
    ["Projects", cv.projects, (e: MasterCv["projects"][number]) => e.name],
  ];
  const out: Candidate[] = [];
  for (const [section, entries, name] of groups) {
    for (const e of entries) {
      e.highlights.forEach((b, i) =>
        out.push({
          id: b.id,
          entryId: e.id,
          priority: b.priority,
          label: `${section}: ${name(e as never)}, line ${i + 1}`,
          hasShort: Boolean(b.short),
          textLength: b.text.length,
          skills: [...b.skills, ...e.skills],
        }),
      );
    }
  }
  return out;
}

export async function renderCv(
  cv: MasterCv,
  opts: { templateKey?: string; pageLimit?: number; mustHave?: string[]; company?: string } = {},
): Promise<RenderResult> {
  const template = getTemplate(opts.templateKey);
  const pageLimit = Math.min(opts.pageLimit ?? template.settings.pageLimit, template.settings.pageLimit);
  const must = new Set((opts.mustHave ?? []).map((s) => s.toLowerCase()));
  const carriesMust = (c: Candidate) => c.skills.some((s) => must.has(s.toLowerCase()));

  const options: RenderOptions = { hidden: [], short: [], spacingStep: 0 };
  const trimLog: TrimStep[] = [];
  let renders = 0;

  const render = async () => {
    renders++;
    const pdf = await printPdf(await buildCvHtml(cv, template.settings.key, options));
    const text = await readPdf(pdf);
    return { pdf, text };
  };

  let current = await render();
  const fits = () => current.text.numPages <= pageLimit;
  const all = candidates(cv).reverse(); // last section first

  const apply = async (step: TrimStep["step"], action: TrimStep["action"], target: string, label: string) => {
    current = await render();
    trimLog.push({ step, action, target, label, pagesAfter: current.text.numPages });
  };

  // Step 1: priority-3 bullets without a must-have term.
  for (const c of all.filter((c) => c.priority === 3 && !carriesMust(c))) {
    if (fits()) break;
    options.hidden!.push(c.id);
    await apply(1, "drop", c.id, c.label);
  }

  // Step 2: short wording, longest first.
  for (const c of [...all].filter((c) => c.hasShort && !options.hidden!.includes(c.id)).sort((a, b) => b.textLength - a.textLength)) {
    if (fits()) break;
    options.short!.push(c.id);
    await apply(2, "short", c.id, c.label);
  }

  // Step 3: tighter spacing, within the template's limits.
  for (let s = 1; s < template.settings.spacingSteps.length && !fits(); s++) {
    options.spacingStep = s;
    await apply(3, "spacing", String(s), `Spacing ${Math.round(template.settings.spacingSteps[s] * 100)}%`);
  }

  // Step 4: priority-2 bullets without a must-have term. Never an entry's last remaining line.
  const visibleIn = (entryId: string) => all.filter((c) => c.entryId === entryId && !options.hidden!.includes(c.id)).length;
  for (const c of all.filter((c) => c.priority === 2 && !carriesMust(c))) {
    if (fits()) break;
    if (visibleIn(c.entryId) <= 1) continue;
    options.hidden!.push(c.id);
    await apply(4, "drop", c.id, c.label);
  }

  let stoppedBecause: string | undefined;
  if (!fits()) {
    stoppedBecause =
      "Still over the page limit after every allowed trim. The next cuts would be priority-1 lines or lines that back a must-have term, which the trim order never drops.";
  }

  const model = cvModel(cv, options);
  const parse = parseCheck(model, current.text, {
    pageLimit,
    bytes: current.pdf.length,
    fontSizePt: template.settings.fontSizePt,
  });
  return {
    pdf: current.pdf,
    fileName: pdfFileName(cv.basics.name, opts.company),
    pages: current.text.numPages,
    pageLimit,
    fits: fits(),
    options,
    trimLog,
    stoppedBecause,
    parse,
    renders,
  };
}
