/** Numbers for the home page: the latest master CV and what the database holds. */
import { desc, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { countCv, masterCvSchema } from "@/lib/master-cv-schema";

export async function getStats() {
  const db = getDb();
  const [latest] = await db
    .select()
    .from(schema.masterCv)
    .orderBy(desc(schema.masterCv.version))
    .limit(1);
  const [{ aliases }] = await db.select({ aliases: sql<number>`count(*)::int` }).from(schema.skillAliases);
  const [{ jobs }] = await db.select({ jobs: sql<number>`count(*)::int` }).from(schema.jobs).where(isNull(schema.jobs.deletedAt));

  const parsed = latest ? masterCvSchema.safeParse(latest.doc) : undefined;
  return {
    version: latest?.version ?? null,
    savedAt: latest?.createdAt ?? null,
    counts: parsed?.success ? countCv(parsed.data) : null,
    aliases,
    jobs,
  };
}
