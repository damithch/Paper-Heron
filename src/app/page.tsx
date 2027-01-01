import { Suspense } from "react";
import { connection } from "next/server";
import { hasDatabase } from "@/db/client";
import { getStats } from "@/lib/stats";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Paper Heron</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          One master CV, tailored for each job. Phase 1: the database and the master CV import.
        </p>
      </header>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <Status />
      </Suspense>
    </main>
  );
}

async function Status() {
  await connection();

  if (!hasDatabase()) {
    return (
      <Panel title="No database yet">
        Set <code>DATABASE_URL</code> in <code>.env.local</code>, then run <code>npm run db:migrate</code>,{" "}
        <code>npm run db:seed-aliases</code> and <code>npm run cv:import -- private/master-cv.json</code>.
      </Panel>
    );
  }

  let stats: Awaited<ReturnType<typeof getStats>>;
  try {
    stats = await getStats();
  } catch (err) {
    return (
      <Panel title="Can't read the database">
        {err instanceof Error ? err.message : String(err)}. Have the migrations run? Try{" "}
        <code>npm run db:migrate</code>.
      </Panel>
    );
  }

  const rows: [string, string | number][] = stats.counts
    ? [
        ["Master CV version", stats.version ?? "none"],
        ["Work entries", stats.counts.work],
        ["Education entries", stats.counts.education],
        ["Projects", stats.counts.projects],
        ["Bullets", stats.counts.bullets],
        ["Distinct skill tags", stats.counts.skillTags],
        ["Lines marked draft", stats.counts.drafts],
        ["Skill aliases", stats.aliases],
        ["Jobs in the queue", stats.jobs],
      ]
    : [
        ["Master CV version", "none imported yet"],
        ["Skill aliases", stats.aliases],
        ["Jobs in the queue", stats.jobs],
      ];

  return (
    <Panel title="Database">
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-zinc-600 dark:text-zinc-400">{label}</dt>
            <dd className="text-right font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-zinc-200 p-6 dark:border-zinc-800">
      <h2 className="mb-4 text-lg font-medium">{title}</h2>
      <div className="text-sm leading-6">{children}</div>
    </section>
  );
}
