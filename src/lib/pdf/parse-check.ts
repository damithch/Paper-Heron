/**
 * The parse check from the README. After each render, the text is pulled back out of the PDF and
 * checked the way an applicant tracking system would read it. Any failure blocks mark_ready later.
 */
import { DATE_RANGE_PATTERN } from "@/lib/cv-format";
import type { CvModel } from "@/templates/heron-classic";
import { squash, type PdfText } from "./pdf-text";

export type ParseCheck = {
  ok: boolean;
  checks: { name: string; ok: boolean; detail?: string }[];
};

const GARBLED = /[\uFFFD\uE000-\uF8FF\u0000-\u0008\u000B\u000C\u000E-\u001F]/;
const MAX_BYTES = 1024 * 1024;

export function parseCheck(
  model: CvModel,
  text: PdfText,
  opts: { pageLimit: number; bytes: number; fontSizePt: number },
): ParseCheck {
  const checks: ParseCheck["checks"] = [];
  const add = (name: string, ok: boolean, detail?: string) => checks.push({ name, ok, detail });

  // Stream order: the order the text is stored in, which is the order a parser reads it.
  const stream = text.pages.flatMap((p, pi) => p.items.map((it) => ({ ...it, page: pi, top: p.height - it.y, h: p.height })));
  const all = stream.map((i) => i.str).join(" ");

  const bad = stream.filter((i) => GARBLED.test(i.str)).map((i) => i.str);
  add("Text comes out clean", bad.length === 0, bad.length ? `Odd characters in: ${bad.slice(0, 3).join(" / ")}` : undefined);

  // Text size: the most common size must be the template's body size. Chromium shrinks the whole
  // page when something is too wide, which would also slip a CV under the page limit.
  const sizes = new Map<number, number>();
  for (const i of stream) if (i.str.trim()) sizes.set(Math.round(i.size * 10) / 10, (sizes.get(Math.round(i.size * 10) / 10) ?? 0) + i.str.length);
  const common = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  add("Text at full size", Math.abs(common - opts.fontSizePt) < 0.3, `Body text ${common}pt, template ${opts.fontSizePt}pt`);

  // Contact details: on page 1, in the top quarter.
  const top = squash(stream.filter((i) => i.page === 0 && i.top < i.h * 0.25).map((i) => i.str).join(""));
  for (const [label, value] of [
    ["Email", model.email],
    ["Phone", model.phone],
  ] as const) {
    if (!value) continue;
    add(`${label} near the top of page 1`, top.includes(squash(value)));
  }

  // Headings: each one is its own line of text, in page order.
  // Case-insensitive: a template may print headings in capitals.
  const headingIdx = model.sections.map((s) => stream.findIndex((i) => i.str.trim().toLowerCase() === s.heading.toLowerCase()));
  const found = headingIdx.every((i) => i >= 0);
  const ordered = found && headingIdx.every((v, k) => k === 0 || v > headingIdx[k - 1]);
  const missing = model.sections.filter((_, k) => headingIdx[k] < 0).map((s) => s.heading);
  add("Headings found, in order", ordered, missing.length ? `Not found: ${missing.join(", ")}` : found && !ordered ? "Out of order" : undefined);

  // Every printed bullet sits under its own heading.
  if (found) {
    const lost: string[] = [];
    model.sections.forEach((sec, k) => {
      if (!("entries" in sec)) return;
      const end = k + 1 < headingIdx.length ? headingIdx[k + 1] : stream.length;
      const body = squash(stream.slice(headingIdx[k] + 1, end).map((i) => i.str).join(""));
      for (const e of sec.entries) for (const b of e.bullets) if (!body.includes(squash(b.text))) lost.push(b.id);
    });
    add("Every line found under its section", lost.length === 0, lost.length ? `Not found: ${lost.join(", ")}` : undefined);
  }

  // Dates: one format, and each printed date range is in the text.
  const dates = model.sections.flatMap((s) => ("entries" in s ? s.entries.map((e) => e.dates).filter(Boolean) : []));
  const wrongFormat = dates.filter((d) => !DATE_RANGE_PATTERN.test(d));
  const flat = squash(all);
  const notFound = dates.filter((d) => !flat.includes(squash(d)));
  add(
    "Dates in one format",
    wrongFormat.length === 0 && notFound.length === 0,
    [wrongFormat.length ? `Wrong format: ${wrongFormat.join(", ")}` : "", notFound.length ? `Not found: ${notFound.join(", ")}` : ""]
      .filter(Boolean)
      .join("; ") || undefined,
  );

  add(`At most ${opts.pageLimit} pages`, text.numPages <= opts.pageLimit, `${text.numPages} page(s)`);
  add("File under 1 MB", opts.bytes < MAX_BYTES, `${Math.round(opts.bytes / 1024)} KB`);

  return { ok: checks.every((c) => c.ok), checks };
}
