/**
 * The template font (Inter, from @fontsource/inter) as @font-face rules with the files inlined,
 * so Chromium embeds the same font the editor preview uses. Latin and Latin Extended only.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

const WEIGHTS = [400, 600, 700] as const;
const SUBSETS = ["latin", "latin-ext"] as const;
let cached: string | undefined;

function fontDir(): string {
  return path.join(process.cwd(), "node_modules", "@fontsource", "inter");
}

export async function interFontFaces(): Promise<string> {
  if (cached) return cached;
  const rules: string[] = [];
  for (const weight of WEIGHTS) {
    const css = await readFile(path.join(fontDir(), `${weight}.css`), "utf8");
    for (const block of css.split("@font-face").slice(1)) {
      const file = /url\(\.\/files\/([^)]+\.woff2)\)/.exec(block)?.[1];
      const range = /unicode-range:\s*([^;]+);/.exec(block)?.[1];
      if (!file || !range || !SUBSETS.some((s) => file === `inter-${s}-${weight}-normal.woff2`)) continue;
      const data = await readFile(path.join(fontDir(), "files", file));
      rules.push(
        `@font-face { font-family: "Inter"; font-style: normal; font-weight: ${weight}; font-display: block;` +
          ` src: url(data:font/woff2;base64,${data.toString("base64")}) format("woff2"); unicode-range: ${range}; }`,
      );
    }
  }
  cached = rules.join("\n");
  return cached;
}
