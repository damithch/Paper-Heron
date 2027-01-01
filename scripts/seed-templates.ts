/**
 * Writes each template's settings (src/templates) into the templates table, so tailored CVs
 * can point at a template key. Safe to run again: it updates rows in place.
 *
 *   npm run db:seed-templates
 */
import { config } from "dotenv";
import { closeDb, getDb, schema } from "../src/db/client";
import { templates } from "../src/templates";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

async function main() {
  const db = getDb();
  for (const { settings: t } of Object.values(templates)) {
    const row = {
      name: t.name,
      pageLimit: t.pageLimit,
      marginsMm: t.marginsMm,
      font: t.font,
      accent: t.accent,
      spacingMin: t.spacingSteps[t.spacingSteps.length - 1],
      active: true,
    };
    await db.insert(schema.templates).values({ key: t.key, ...row }).onConflictDoUpdate({ target: schema.templates.key, set: row });
    console.log(`Saved template ${t.key}.`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDb);
