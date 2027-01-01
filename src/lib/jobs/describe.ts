/**
 * Reads a job description from the job's own link, for jobs that arrive without one.
 *
 * Layers, cheapest first:
 *  1. Plain HTTP GET of the page: JSON-LD JobPosting, Workday's job JSON, the page's
 *     og:description / meta description, then the largest main-content text.
 *  2. If that gives nothing usable, the page is rendered in the headless Chromium used for PDFs
 *     and the same places are read from the live page (plus known description blocks).
 *
 * The page is untrusted: only its text is kept (scripts and tags stripped, length capped), no link
 * on it is followed, nothing is typed, clicked, signed in to or submitted. Only http(s) URLs on
 * public addresses are fetched; every redirect and every request the rendered page makes is
 * checked the same way, so a job link can't be used to reach private or internal addresses.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** Fewer characters than this and the ad text counts as missing. */
export const MIN_DESCRIPTION_CHARS = 300;
/** The most we keep, matching the intake's own cap. */
export const MAX_DESCRIPTION_CHARS = 30000;
const MAX_HTML_BYTES = 3 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 12000;
const RENDER_TIMEOUT_MS = 25000;
const MAX_REDIRECTS = 5;
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 PaperHeron/1.0";

export type DescriptionResult =
  | { ok: true; text: string; via: "json-ld" | "workday-api" | "meta" | "main-text" | "rendered"; url: string }
  | { ok: false; reason: string };

export class BlockedUrl extends Error {}

// ---------- Address checks ----------

function privateV4(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function privateV6(ip: string): boolean {
  const x = ip.toLowerCase();
  if (x === "::" || x === "::1") return true;
  const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]);
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x) || x.startsWith("64:ff9b:") || x.startsWith("2001:db8");
}

export function isPrivateIp(ip: string): boolean {
  const v = isIP(ip);
  return v === 4 ? privateV4(ip) : v === 6 ? privateV6(ip) : true;
}

const hostCache = new Map<string, boolean>();

/** Throws BlockedUrl unless the URL is http(s), on a default port, and every address it resolves to is public. */
// Test hook only: lets the local test run against a page on this computer. No caller in the app sets it.
let allowPrivateForTests = false;
export function _allowPrivateForTests(on: boolean) {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL) throw new Error("Not in production.");
  allowPrivateForTests = on;
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedUrl("The link isn't a valid URL.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new BlockedUrl("Only http and https links are read.");
  if (url.username || url.password) throw new BlockedUrl("Links with a user name or password aren't read.");
  if (allowPrivateForTests) return url;
  if (url.port && url.port !== "80" && url.port !== "443") throw new BlockedUrl("Only links on the usual web ports are read.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host.includes(".") && !isIP(host)) throw new BlockedUrl("That host isn't a public address.");
  if (/\.(local|internal|localhost|lan|home|corp)$/i.test(host) || host.toLowerCase() === "localhost") throw new BlockedUrl("That host isn't a public address.");
  let ok = hostCache.get(host);
  if (ok === undefined) {
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true }).catch(() => []);
    ok = addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
    hostCache.set(host, ok);
  }
  if (!ok) throw new BlockedUrl("That link points to a private or unknown address, so it isn't read.");
  return url;
}

// ---------- Text clean-up ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', bull: "•", hellip: "..." };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** HTML to plain text with line breaks kept at block ends; scripts, styles and tags removed. */
export function htmlToText(html: string): string {
  const s = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|iframe|head|nav|footer|form|button|select)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/li\s*>/gi, "")
    .replace(/<\/(p|div|li|ul|ol|h[1-6]|tr|section|article|header|blockquote|pre|table)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return tidy(decodeEntities(s));
}

export function tidy(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\uFEFF]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\u00A0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_DESCRIPTION_CHARS);
}

export const usable = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim().length >= MIN_DESCRIPTION_CHARS;

// ---------- Extraction from HTML ----------

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return m ? (m[2] ?? m[3] ?? "") : null;
}

/** The description of a JSON-LD JobPosting on the page, if any. */
export function jobPostingFromJsonLd(blocks: string[]): string | null {
  const found: string[] = [];
  const visit = (v: unknown, depth: number) => {
    if (!v || typeof v !== "object" || depth > 6) return;
    if (Array.isArray(v)) return v.forEach((x) => visit(x, depth + 1));
    const o = v as Record<string, unknown>;
    const type = o["@type"];
    const types = Array.isArray(type) ? type : [type];
    if (types.some((t) => typeof t === "string" && t.toLowerCase() === "jobposting")) {
      const parts = [o.description, o.responsibilities, o.qualifications, o.skills, o.experienceRequirements, o.educationRequirements]
        .map((p) => (typeof p === "string" ? p : ""))
        .filter(Boolean);
      if (parts.length) found.push(parts.join("\n\n"));
    }
    if (o["@graph"]) visit(o["@graph"], depth + 1);
  };
  for (const raw of blocks) {
    try {
      visit(JSON.parse(raw.trim()), 0);
    } catch {
      // A broken block is skipped.
    }
  }
  const best = found.sort((a, b) => b.length - a.length)[0];
  return best ? htmlToText(decodeEntities(best)) : null;
}

export function metaDescription(html: string): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const values: string[] = [];
  for (const t of tags) {
    const key = (attr(t, "property") ?? attr(t, "name") ?? "").toLowerCase();
    if (key === "og:description" || key === "description" || key === "twitter:description") {
      const c = attr(t, "content");
      if (c) values.push(tidy(decodeEntities(c)));
    }
  }
  return values.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** The text of <main> or <article> when present, else the whole body. */
export function mainText(html: string): string | null {
  const pick = (tag: string) => {
    const all = [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, "gi"))].map((m) => htmlToText(m[1]));
    return all.sort((a, b) => b.length - a.length)[0] ?? "";
  };
  const candidates = [pick("main"), pick("article")];
  const body = html.match(/<body\b[^>]*>([\s\S]*)<\/body\s*>/i)?.[1];
  if (body) candidates.push(htmlToText(body));
  const best = candidates.filter(usable).sort((a, b) => a.length - b.length)[0];
  return best ?? null;
}

export function extractFromHtml(html: string): { text: string; via: "json-ld" | "meta" | "main-text" } | null {
  const ld = [...html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)].map((m) => m[1]);
  const fromLd = jobPostingFromJsonLd(ld);
  if (usable(fromLd)) return { text: fromLd!, via: "json-ld" };
  const meta = metaDescription(html);
  if (usable(meta)) return { text: meta!, via: "meta" };
  const main = mainText(html);
  if (usable(main)) return { text: main!, via: "main-text" };
  return null;
}

// ---------- Workday ----------

/** Workday's own job JSON (the page's text comes from here), for myworkdaysite / myworkdayjobs links. */
export function workdayApiUrl(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  // wd5.myworkdaysite.com/recruiting/{tenant}/{site}/job/...   and   {tenant}.wd5.myworkdayjobs.com/{locale?}/{site}/job/...
  if (/(^|\.)myworkdaysite\.com$/.test(host) && parts[0] === "recruiting" && parts.length >= 4) {
    const [, tenant, site, ...rest] = parts;
    const jobAt = rest.indexOf("job");
    if (jobAt < 0) return null;
    return `${url.origin}/wday/cxs/${tenant}/${site}/${rest.slice(jobAt).join("/")}`;
  }
  const m = host.match(/^([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com$/);
  if (m) {
    const jobAt = parts.indexOf("job");
    if (jobAt < 1) return null;
    const site = parts[jobAt - 1];
    return `${url.origin}/wday/cxs/${m[1]}/${site}/${parts.slice(jobAt).join("/")}`;
  }
  return null;
}

// ---------- Fetching ----------

async function readCapped(res: Response, cap: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > cap) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
}

/** GET with every redirect hop checked against the address rules. */
export async function safeGet(raw: string, accept = "text/html,application/xhtml+xml"): Promise<{ url: string; status: number; type: string; body: string }> {
  let current = (await assertPublicUrl(raw)).toString();
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(current, {
      redirect: "manual",
      headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "en" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel();
      if (!loc) throw new Error(`Redirect ${res.status} without a location.`);
      current = (await assertPublicUrl(new URL(loc, current).toString())).toString();
      continue;
    }
    return { url: current, status: res.status, type: res.headers.get("content-type") ?? "", body: await readCapped(res, MAX_HTML_BYTES) };
  }
  throw new Error("Too many redirects.");
}

async function plainFetch(link: string): Promise<DescriptionResult> {
  const page = await safeGet(link);
  if (page.status >= 400) return { ok: false, reason: `The page answered ${page.status}.` };
  const url = new URL(page.url);
  const api = workdayApiUrl(url);
  if (api) {
    try {
      const j = await safeGet(api, "application/json");
      if (j.status < 400) {
        const info = (JSON.parse(j.body) as { jobPostingInfo?: { jobDescription?: string; title?: string } }).jobPostingInfo;
        const text = info?.jobDescription ? htmlToText(info.jobDescription) : "";
        if (usable(text)) return { ok: true, text, via: "workday-api", url: page.url };
      }
    } catch {
      // Fall through to the page itself.
    }
  }
  if (!/html|xml|text\/plain/i.test(page.type) && page.type) return { ok: false, reason: `The link isn't a web page (${page.type.split(";")[0]}).` };
  const got = extractFromHtml(page.body);
  return got ? { ok: true, text: got.text, via: got.via, url: page.url } : { ok: false, reason: "The page's own HTML has no description." };
}

/** Renders the page in headless Chromium and reads the description from the live page. */
async function renderedFetch(link: string): Promise<DescriptionResult> {
  const start = await assertPublicUrl(link);
  const { getBrowser } = await import("@/lib/pdf/browser");
  const browser = await getBrowser();
  const context = await browser.newContext({ userAgent: UA, javaScriptEnabled: true, acceptDownloads: false, serviceWorkers: "block", viewport: { width: 1280, height: 1600 } });
  let navigated = false;
  try {
    await context.route("**/*", async (route) => {
      const req = route.request();
      const type = req.resourceType();
      if (["image", "media", "font", "websocket", "eventsource", "manifest"].includes(type)) return route.abort();
      if (req.method() !== "GET" && req.method() !== "POST" && req.method() !== "HEAD") return route.abort();
      try {
        await assertPublicUrl(req.url());
      } catch {
        return route.abort();
      }
      // Only the job page itself may be a top-level document; links it opens are not followed.
      if (navigated && req.isNavigationRequest() && req.frame().parentFrame() === null && req.redirectedFrom() === null) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    page.on("popup", (p) => void p.close());
    page.on("dialog", (d) => void d.dismiss());
    await page.goto(start.toString(), { waitUntil: "domcontentloaded", timeout: RENDER_TIMEOUT_MS });
    navigated = true;
    await page
      .waitForFunction(
        () => {
          const el = document.querySelector('[data-automation-id="jobPostingDescription"], [itemprop="description"], .job-description, #job-description, .jobDescription');
          return (el?.textContent ?? "").trim().length > 300 || (document.body?.innerText ?? "").length > 3000;
        },
        undefined,
        { timeout: 12000 },
      )
      .catch(() => undefined);
    const data = await page.evaluate(() => {
      const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent ?? "");
      const sel = ['[data-automation-id="jobPostingDescription"]', '[itemprop="description"]', ".job-description", "#job-description", ".jobDescription", ".description", "main", "article", '[role="main"]'];
      const blocks = sel
        .flatMap((s) => [...document.querySelectorAll<HTMLElement>(s)])
        .map((el) => el.innerText ?? "")
        .filter((t) => t.trim().length > 0);
      return { ld, blocks, body: document.body?.innerText ?? "", url: location.href };
    });
    const fromLd = jobPostingFromJsonLd(data.ld);
    if (usable(fromLd)) return { ok: true, text: fromLd!, via: "rendered", url: data.url };
    const block = data.blocks.map(tidy).find(usable);
    if (block) return { ok: true, text: block, via: "rendered", url: data.url };
    const body = tidy(data.body);
    if (usable(body)) return { ok: true, text: body, via: "rendered", url: data.url };
    return { ok: false, reason: "The rendered page shows no description." };
  } finally {
    await context.close().catch(() => undefined);
  }
}

/** Plain HTTP first, then the headless browser. Never throws. */
export async function readJobDescription(link: string, opts: { render?: boolean } = {}): Promise<DescriptionResult> {
  const reasons: string[] = [];
  try {
    const plain = await plainFetch(link);
    if (plain.ok) return plain;
    reasons.push(plain.reason);
  } catch (err) {
    if (err instanceof BlockedUrl) return { ok: false, reason: err.message };
    reasons.push(`Plain read failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (opts.render === false) return { ok: false, reason: reasons.join(" ") };
  try {
    const rendered = await renderedFetch(link);
    if (rendered.ok) return rendered;
    reasons.push(rendered.reason);
  } catch (err) {
    if (err instanceof BlockedUrl) return { ok: false, reason: err.message };
    reasons.push(`Browser read failed: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
  }
  return { ok: false, reason: reasons.join(" ").slice(0, 500) };
}
