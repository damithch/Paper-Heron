/** Small formatting helpers shared by the templates, the PDF renderer and the parse check. */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2025-09" -> "Sep 2025", "2023" -> "2023". */
export function formatDate(iso: string | undefined): string {
  if (!iso) return "";
  const [year, month] = iso.split("-");
  if (!month) return year;
  return `${MONTHS[Number(month) - 1]} ${year}`;
}

/**
 * The one date format every template uses: "Sep 2025 – Mar 2026", "Sep 2025 – Present" (start
 * with no end), "2020" (end only).
 */
export function formatRange(start?: string, end?: string): string {
  const s = formatDate(start);
  const e = formatDate(end);
  if (s && e) return `${s} – ${e}`;
  if (s) return `${s} – Present`;
  return e;
}

/** The pattern the parse check uses to confirm every printed date range follows the one format. */
export const DATE_RANGE_PATTERN =
  /^((Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) )?\d{4}( – (((Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) )?\d{4}|Present))?$/;

/** "https://www.linkedin.com/in/someone/" -> "linkedin.com/in/someone". */
export function displayUrl(url: string): string {
  return url
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\.git$/, "")
    .replace(/\/$/, "");
}

/** Makes sure a link has a scheme, so the PDF link is clickable. */
export function hrefFor(url: string): string {
  if (/^mailto:|^tel:/.test(url)) return url;
  return /^https?:\/\//.test(url) ? url : `https://${url}`;
}

/** Letters, digits and underscores only: "JANE DOE" -> "Jane_Doe" (with fixCaps). */
function fileWords(s: string, fixCaps = false): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (fixCaps && w.length > 1 && w === w.toUpperCase() ? w.charAt(0) + w.slice(1).toLowerCase() : w))
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("_");
}

/**
 * The download name: "Jane_Doe_CV.pdf" for the master CV, and
 * "Jane_Doe_CV_Company.pdf" for a CV made for a job. Letters use "Cover_Letter".
 */
export function pdfFileName(name: string, company?: string, kind: "CV" | "Cover_Letter" = "CV"): string {
  return [fileWords(name, true) || "CV", kind, company ? fileWords(company) : ""].filter(Boolean).join("_") + ".pdf";
}
