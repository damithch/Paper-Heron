/** Builds the full HTML page Chromium prints: the template's markup, its CSS and the font. */
import type { MasterCv } from "@/lib/master-cv-schema";
import { getPhotoDataUrl } from "@/lib/photo";
import { getTemplate, type RenderOptions } from "@/templates";
import { fontFaces } from "./fonts";

export async function buildCvHtml(cv: MasterCv, templateKey: string, options: RenderOptions = {}): Promise<string> {
  const { settings, Component, css } = getTemplate(templateKey);
  // Loaded at call time: Next.js refuses a static react-dom/server import in app code, but this
  // runs only on the server, to build a standalone HTML page for Chromium.
  const { renderToStaticMarkup } = await import("react-dom/server");
  const photo = await getPhotoDataUrl();
  const body = renderToStaticMarkup(<Component cv={cv} settings={settings} options={options} photo={photo} />);
  const title = `${cv.basics.name} CV`.replace(/[<>&"]/g, "");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>${await fontFaces(settings.font)}
${css(settings, options, true)}</style></head><body>${body}</body></html>`;
}
