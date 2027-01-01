/** Reads a finished PDF back with pdf.js: the page count and the text on each page. */

/** `size` is the text size in points, read from the text matrix. */
export type PdfItem = { str: string; x: number; y: number; size: number };
export type PdfPage = { width: number; height: number; items: PdfItem[] };
export type PdfText = { numPages: number; pages: PdfPage[] };

export async function readPdf(pdf: Uint8Array): Promise<PdfText> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(pdf),
    useSystemFonts: false,
    disableFontFace: true,
  });
  const doc = await task.promise;
  try {
    const pages: PdfPage[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const view = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items: PdfItem[] = [];
      for (const it of content.items) {
        if (!("str" in it)) continue;
        items.push({ str: it.str, x: it.transform[4], y: it.transform[5], size: Math.hypot(it.transform[2], it.transform[3]) });
      }
      pages.push({ width: view.width, height: view.height, items });
    }
    return { numPages: doc.numPages, pages };
  } finally {
    await task.destroy();
  }
}

/** Whitespace-free, NFKC text, so line breaks in the PDF don't stop a match. */
export function squash(s: string): string {
  return s.normalize("NFKC").replace(/[\s\u00ad]+/g, "");
}
