/**
 * Import the master CV JSON into the database as a new version.
 *
 *   npm run cv:import -- private/master-cv.json            # validate and save
 *   npm run cv:import -- private/master-cv.json --dry-run  # validate only, no database
 *
 * The file is checked against the master CV schema, ids must be unique, and skill tags that
 * aren't in the alias list are reported (not refused). If the file matches the latest saved
 * version exactly, nothing is written. Keep the file out of git: it holds personal details.
 */
import { config } from "dotenv";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { desc } from "drizzle-orm";
import { closeDb, getDb, schema } from "../src/db/client";
import { countCv, duplicateIds, masterCvSchema, skillTags } from "../src/lib/master-cv-schema";
import { skillAliases } from "../src/lib/skill-aliases";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

function stable(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const file = args.find((a) => !a.startsWith("--"));
  const noteIndex = args.indexOf("--note");
  const note = noteIndex >= 0 ? args[noteIndex + 1] : undefined;
  if (!file) {
    console.error("Usage: npm run cv:import -- <path to master-cv.json> [--dry-run] [--note \"why\"]");
    process.exit(1);
  }

  const raw = JSON.parse(await readFile(path.resolve(file), "utf8"));
  const parsed = masterCvSchema.safeParse(raw);
  if (!parsed.success) {
    console.error("The file doesn't match the master CV schema:");
    for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
    process.exit(1);
  }
  const cv = parsed.data;

  const dupes = duplicateIds(cv);
  if (dupes.length) {
    console.error(`Duplicate ids: ${dupes.join(", ")}`);
    process.exit(1);
  }

  const counts = countCv(cv);
  console.log("Master CV is valid:", counts);
  const known = new Set(Object.keys(skillAliases));
  const unknown = skillTags(cv).filter((t) => !known.has(t));
  if (unknown.length) console.warn(`Skill tags not in the alias list (fine, but check spelling): ${unknown.join(", ")}`);
  if (counts.untaggedBullets) console.warn(`${counts.untaggedBullets} bullet(s) have no skill tags.`);
  if (counts.drafts) console.warn(`${counts.drafts} entry or bullet(s) are marked draft and still need the owner's check.`);

  if (dryRun) {
    console.log("Dry run: nothing saved.");
    return;
  }

  const db = getDb();
  const [latest] = await db.select().from(schema.masterCv).orderBy(desc(schema.masterCv.version)).limit(1);
  if (latest && stable(latest.doc) === stable(cv)) {
    console.log(`No change: the database already holds this CV as version ${latest.version}.`);
    return;
  }
  const version = (latest?.version ?? 0) + 1;
  await db.insert(schema.masterCv).values({ version, doc: cv, note: note ?? `Imported from ${path.basename(file)}` });
  await db.insert(schema.events).values({ actor: "owner", action: "master_cv_imported", detail: { version, counts } });
  console.log(`Saved master CV version ${version}.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDb);
