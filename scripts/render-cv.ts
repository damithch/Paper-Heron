/**
 * Render a master CV to a PDF from the command line, with the page check, trim order and parse check.
 *
 *   npm run cv:render -- --out /tmp/cv.pdf                       # latest master CV in the database
 *   npm run cv:render -- private/master-cv.json --out /tmp/cv.pdf  # a file instead (nothing saved)
 *
 * Options: --template <key>, --pages <limit>, --must "Docker,Kubernetes" (must-have terms),
 * --json (print the full report as JSON). Keep the PDF out of git: it holds personal details.
 */
import { config } from "dotenv";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { closeDb } from "../src/db/client";
import { masterCvSchema, type MasterCv } from "../src/lib/master-cv-schema";
import { getLatestMasterCv } from "../src/lib/master-cv-store";
import { closeBrowser } from "../src/lib/pdf/browser";
import { renderCv } from "../src/lib/pdf/render-cv";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main() {
  const args = process.argv.slice(2);
  const flagValues = new Set(["--out", "--template", "--pages", "--must"].map((f) => arg(args, f)));
  const file = args.find((a) => !a.startsWith("--") && !flagValues.has(a));
  const out = arg(args, "--out");
  if (!out) {
    console.error("Usage: npm run cv:render -- [master-cv.json] --out <file.pdf> [--template key] [--pages 2] [--must \"A,B\"] [--json]");
    process.exit(1);
  }

  let cv: MasterCv;
  if (file) {
    cv = masterCvSchema.parse(JSON.parse(await readFile(path.resolve(file), "utf8")));
  } else {
    const latest = await getLatestMasterCv();
    if (!latest) throw new Error("No master CV in the database yet. Run npm run cv:import first.");
    cv = latest.cv;
  }

  const result = await renderCv(cv, {
    templateKey: arg(args, "--template"),
    pageLimit: arg(args, "--pages") ? Number(arg(args, "--pages")) : undefined,
    mustHave: arg(args, "--must")?.split(",").map((s) => s.trim()).filter(Boolean),
  });
  await writeFile(path.resolve(out), result.pdf);

  const { pdf: _pdf, ...report } = result;
  void _pdf;
  if (args.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  console.log(`${result.pages} page(s), limit ${result.pageLimit}: ${result.fits ? "fits" : "DOES NOT FIT"} (${result.renders} render(s))`);
  if (result.trimLog.length) {
    console.log("Trimmed:");
    for (const t of result.trimLog) console.log(`  step ${t.step} ${t.action} ${t.label} -> ${t.pagesAfter} page(s)`);
  } else {
    console.log("Nothing trimmed.");
  }
  if (result.stoppedBecause) console.log(result.stoppedBecause);
  console.log(`Parse check: ${result.parse.ok ? "passed" : "FAILED"}`);
  for (const c of result.parse.checks) console.log(`  ${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? ` (${c.detail})` : ""}`);
  console.log(`Saved ${out} (${Math.round(result.pdf.length / 1024)} KB, suggested name ${result.fileName})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeBrowser();
    await closeDb();
  });
