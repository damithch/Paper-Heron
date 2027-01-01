import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { TopBar } from "@/components/top-bar";
import { hasDatabase } from "@/db/client";
import { isOwner } from "@/lib/auth/guard";
import { listSkillGaps } from "@/lib/skill-gaps";
import { loadAliases } from "@/lib/tailor/service";

export const metadata = { title: "Skill gaps · Paper Heron" };

export default function SkillsPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-stone-50 font-sans text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <TopBar current="skills" />
      <main id="main" className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 pb-16 pt-8 sm:px-6">
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-stone-200/70 dark:bg-zinc-800/70" />}>
          <Gaps />
        </Suspense>
      </main>
    </div>
  );
}

async function Gaps() {
  await connection();
  if (!(await isOwner())) redirect("/login");
  if (!hasDatabase()) return <p className="text-sm">No database set up.</p>;
  const data = await listSkillGaps(await loadAliases(), { limit: 200, latestPerSkill: 50 });
  const max = Math.max(1, ...data.gaps.map((g) => g.jobs));

  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-[0.18em] text-teal-700 dark:text-teal-400">Skill gaps</p>
        <h1 className="text-2xl font-semibold tracking-tight">Skills the jobs ask for that your CV can&apos;t show yet</h1>
        <p className="text-sm leading-6 text-stone-600 dark:text-zinc-400">
          Every scored job adds the skills its ad asked for that your master CV has no evidence for. The most asked come first, so you can plan a project around
          them. A skill leaves this list by itself once a project or line in your master CV backs it.
        </p>
        <dl className="mt-2 grid grid-cols-3 gap-3 text-sm">
          <Stat label="Open gaps" value={data.totalOpen} />
          <Stat label="Jobs scored" value={data.jobsLogged} />
          <Stat label="Closed by your CV" value={data.closedByMasterCv} />
        </dl>
      </header>

      {data.gaps.length ? (
        <ol className="flex flex-col gap-3">
          {data.gaps.map((g, i) => (
            <li key={g.key} className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-base font-semibold tracking-tight">
                  <span className="mr-2 text-sm tabular-nums text-stone-400 dark:text-zinc-600">{i + 1}.</span>
                  {g.skill}
                  {g.relatedOnly && <span className="ml-2 text-xs font-normal text-stone-500 dark:text-zinc-500">(you have a related skill, not this one)</span>}
                </h2>
                <p className="shrink-0 text-sm tabular-nums text-stone-600 dark:text-zinc-400">
                  {g.jobs} job{g.jobs === 1 ? "" : "s"}
                  {g.mustHave ? <span className="text-amber-700 dark:text-amber-400"> · {g.mustHave} must-have</span> : null}
                </p>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-zinc-800" aria-hidden="true">
                <div className={`h-full rounded-full ${g.mustHave ? "bg-amber-500" : "bg-stone-400 dark:bg-zinc-500"}`} style={{ width: `${(g.jobs / max) * 100}%` }} />
              </div>
              {g.phrases.length > 1 || g.phrases[0] !== g.skill ? (
                <p className="mt-2 text-xs text-stone-500 dark:text-zinc-500">Ads called it: {g.phrases.map((p) => `"${p}"`).join(", ")}</p>
              ) : null}
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {g.latest.map((j) => (
                  <li key={j.jobId} className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-700 dark:bg-zinc-800 dark:text-zinc-300">
                    {j.title}
                    {j.company ? ` · ${j.company}` : ""}
                    {j.importance === "must" ? <span className="text-amber-700 dark:text-amber-400"> (must)</span> : null}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-6 text-sm dark:border-zinc-700 dark:bg-zinc-900/40">
          No open gaps. Once Claude scores a CV for a job, the skills it couldn&apos;t back show up here.
        </p>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
      <dt className="text-xs text-stone-500 dark:text-zinc-500">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
