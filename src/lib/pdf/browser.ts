/**
 * Headless Chromium for printing PDFs.
 * - On Linux (and on Vercel) it uses the Chromium build shipped in @sparticuz/chromium.
 * - Elsewhere (for example on a Mac or Windows laptop), set CHROMIUM_PATH to a local Chrome or
 *   Chromium binary, e.g. "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome".
 */
import type { Browser } from "playwright-core";

let launching: Promise<Browser> | undefined;

export async function getBrowser(): Promise<Browser> {
  if (launching) {
    const b = await launching;
    if (b.isConnected()) return b;
  }
  launching = (async () => {
    const { chromium } = await import("playwright-core");
    const local = process.env.CHROMIUM_PATH;
    if (local) return chromium.launch({ executablePath: local, headless: true });
    if (process.platform !== "linux") {
      throw new Error("Set CHROMIUM_PATH to a local Chrome or Chromium to print PDFs on this computer.");
    }
    const sparticuz = (await import("@sparticuz/chromium")).default;
    return chromium.launch({ executablePath: await sparticuz.executablePath(), args: sparticuz.args, headless: true });
  })();
  return launching;
}

export async function closeBrowser(): Promise<void> {
  const b = await launching?.catch(() => undefined);
  launching = undefined;
  await b?.close();
}

/** Prints one HTML page to an A4 PDF, using the page size and margins from the CSS @page rule. */
export async function printPdf(html: string): Promise<Buffer> {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true, outline: false });
    return Buffer.from(pdf);
  } finally {
    await page.close();
  }
}
