/**
 * Load the starter alias list (src/lib/skill-aliases.ts) into the skill_aliases table.
 * Safe to run again: existing rows are left as they are.
 *
 *   npm run db:seed-aliases
 */
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { closeDb, getDb, schema } from "../src/db/client";
import { aliasRows } from "../src/lib/skill-aliases";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

async function main() {
  const db = getDb();
  const rows = aliasRows().map((r) => ({ ...r, approved: true }));
  const inserted = await db
    .insert(schema.skillAliases)
    .values(rows)
    .onConflictDoNothing()
    .returning({ skill: schema.skillAliases.skill });
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(schema.skillAliases);
  console.log(`Added ${inserted.length} alias rows; the table now holds ${total}.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDb);
