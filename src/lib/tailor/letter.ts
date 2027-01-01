/**
 * Cover letters: the rules Claude's letter must pass, and the one-page A4 PDF.
 *
 * Rules (enforced here, not left to the caller):
 * - 150 to 450 words, in 3 to 7 paragraphs, with no template placeholders left in;
 * - it claims only skills the master CV backs, and uses only numbers found in the master CV or
 *   the job ad;
 * - the PDF fits on one page.
 */
import type { MasterCv } from "@/lib/master-cv-schema";
import { displayUrl, pdfFileName } from "@/lib/cv-format";
import { printPdf } from "@/lib/pdf/browser";
import { interFontFaces } from "@/lib/pdf/fonts";
import { readPdf } from "@/lib/pdf/pdf-text";
import { backed, claims, newNumbers, numbersIn, type AliasIndex, type Evidence, type Term } from "./skills";

const PLACEHOLDER = /\[[^\]\n]{1,40}\]|\{\{|\}\}|<[A-Z][A-Za-z ]{1,30}>|\blorem ipsum\b|\bXXX+\b|\bTBD\b|Your Name|Company Name|Hiring Manager Name/;

export function checkLetter(
  body: string,
  ctx: { master: MasterCv; aliases: AliasIndex; evidence: Evidence; terms: Term[]; adText: string; company: string | null },
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  const paragraphs = body.trim().split(/\n\s*\n/).filter((p) => p.trim()).length;
  if (words < 150 || words > 450) errors.push(`The letter has ${words} words; keep it between 150 and 450.`);
  if (paragraphs < 3 || paragraphs > 7) errors.push(`The letter has ${paragraphs} paragraph(s); use 3 to 7, separated by blank lines.`);
  const ph = PLACEHOLDER.exec(body);
  if (ph) errors.push(`The letter still has a placeholder: "${ph[0]}".`);
  const unbacked = claims(body, ctx.aliases, ctx.terms).filter((s) => !backed(ctx.evidence, ctx.aliases, s));
  if (unbacked.length) errors.push(`The letter claims ${unbacked.join(", ")}, which the master CV doesn't back.`);
  const nums = newNumbers(body, ctx.evidence.numbers, numbersIn(ctx.adText));
  if (nums.length) errors.push(`The letter has the number(s) ${nums.join(", ")}, which aren't in the master CV or the job ad.`);
  if (ctx.company && !body.toLowerCase().includes(ctx.company.toLowerCase())) warnings.push(`The letter doesn't name ${ctx.company}.`);
  const first = ctx.master.basics.name.split(/\s+/)[0];
  if (first && !body.slice(-200).toLowerCase().includes(first.toLowerCase())) warnings.push("The letter isn't signed with the owner's name.");
  return { errors, warnings };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function letterHtml(master: MasterCv, body: string, opts: { company: string | null; date?: Date }): Promise<string> {
  const b = master.basics;
  const place = [b.location?.city, b.location?.region].filter(Boolean).join(", ");
  const contact = [place, b.email, b.phone, ...b.profiles.map((p) => displayUrl(p.url))].filter(Boolean).map((c) => esc(c!));
  const date = (opts.date ?? new Date()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const paras = body
    .trim()
    .split(/\n\s*\n/)
    .map((p) => `<p>${esc(p.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(b.name)} Cover Letter</title>
<style>${await interFontFaces()}
@page { size: A4; margin: 20mm 20mm 18mm 20mm; }
html, body { margin: 0; padding: 0; background: #fff; }
.l { font-family: "Inter", Arial, sans-serif; font-size: 10.5pt; line-height: 1.5; color: #1d2125; font-variant-ligatures: none; }
.l h1 { font-size: 20pt; font-weight: 700; margin: 0; color: #111418; }
.l .label { font-size: 11pt; font-weight: 600; color: #1f4e79; margin-top: 1mm; }
.l .contact { color: #3b424a; margin-top: 1.5mm; }
.l .nw { white-space: nowrap; }
.l .date { margin-top: 9mm; }
.l .to { margin-top: 1mm; }
.l p { margin: 0 0 3.2mm 0; }
.l .body { margin-top: 7mm; }
</style></head><body><div class="l">
<h1>${esc(b.name)}</h1>
<div class="label">${esc(b.label)}</div>
<div class="contact">${contact.map((c) => `<span class="nw">${c}</span>`).join(" · ")}</div>
<div class="date">${esc(date)}</div>
${opts.company ? `<div class="to">${esc(opts.company)}</div>` : ""}
<div class="body">${paras}</div>
</div></body></html>`;
}

export async function renderLetter(master: MasterCv, body: string, opts: { company: string | null; date?: Date }) {
  const pdf = await printPdf(await letterHtml(master, body, opts));
  const text = await readPdf(pdf);
  return { pdf, pages: text.numPages, fileName: pdfFileName(master.basics.name, opts.company ?? undefined, "Cover_Letter") };
}
