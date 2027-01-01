/**
 * Template fonts as @font-face rules with the files inlined, so Chromium embeds the same font the
 * editor preview uses. Latin and Latin Extended only.
 *
 * - Alegreya (from @fontsource/alegreya): the CV template, matching the owner's original CV.
 * - Inter (from @fontsource/inter): kept for anything that still asks for it.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

type Face = { weight: number; style: "normal" | "italic" };

const FAMILIES: Record<string, { pkg: string; faces: Face[] }> = {
  Alegreya: {
    pkg: "alegreya",
    faces: [
      { weight: 400, style: "normal" },
      { weight: 400, style: "italic" },
      { weight: 700, style: "normal" },
      { weight: 700, style: "italic" },
    ],
  },
  Inter: {
    pkg: "inter",
    faces: [
      { weight: 400, style: "normal" },
      { weight: 600, style: "normal" },
      { weight: 700, style: "normal" },
    ],
  },
};
const SUBSETS = ["latin", "latin-ext"] as const;
const cache = new Map<string, string>();

function fontDir(pkg: string): string {
  return path.join(process.cwd(), "node_modules", "@fontsource", pkg);
}

export async function fontFaces(family: string): Promise<string> {
  const hit = cache.get(family);
  if (hit) return hit;
  const spec = FAMILIES[family];
  if (!spec) throw new Error(`No font files for "${family}". Known: ${Object.keys(FAMILIES).join(", ")}`);
  const rules: string[] = [];
  for (const { weight, style } of spec.faces) {
    const cssFile = style === "italic" ? `${weight}-italic.css` : `${weight}.css`;
    const css = await readFile(path.join(fontDir(spec.pkg), cssFile), "utf8");
    for (const block of css.split("@font-face").slice(1)) {
      const file = /url\(\.\/files\/([^)]+\.woff2)\)/.exec(block)?.[1];
      const range = /unicode-range:\s*([^;]+);/.exec(block)?.[1];
      if (!file || !range || !SUBSETS.some((s) => file === `${spec.pkg}-${s}-${weight}-${style}.woff2`)) continue;
      const data = await readFile(path.join(fontDir(spec.pkg), "files", file));
      rules.push(
        `@font-face { font-family: "${family}"; font-style: ${style}; font-weight: ${weight}; font-display: block;` +
          ` src: url(data:font/woff2;base64,${data.toString("base64")}) format("woff2"); unicode-range: ${range}; }`,
      );
    }
  }
  const out = rules.join("\n");
  cache.set(family, out);
  return out;
}

/** Kept for older callers. */
export function interFontFaces(): Promise<string> {
  return fontFaces("Inter");
}
