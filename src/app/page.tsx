import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { hasDatabase } from "@/db/client";
import { isOwner } from "@/lib/auth/guard";
import { getDashboard } from "@/lib/dashboard";
import { listSkillGaps } from "@/lib/skill-gaps";
import { getStats } from "@/lib/stats";
import { loadAliases } from "@/lib/tailor/service";
import { DashboardView, type ViewJob } from "./dashboard-view";

export const metadata = { title: "Dashboard · Paper Heron" };

export default function Home() {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-stone-50 font-sans text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <TopBar />
      <main id="main" className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 pb-16 pt-8 sm:px-6">
        <Suspense fallback={<Skeleton />}>
          <Content />
        </Suspense>
      </main>
    </div>
  );
}

function TopBar() {
  return (
    <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-stone-50/80 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/80">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:rounded focus:bg-teal-700 focus:px-3 focus:py-1.5 focus:text-white">
        Skip to content
      </a>
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight" aria-label="Paper Heron dashboard">
          <HeronMark />
          <span className="hidden sm:inline">Paper Heron</span>
        </Link>
        <nav aria-label="Main" className="ml-auto flex items-center gap-1 text-sm">
          <Link
            href="/"
            aria-current="page"
            className="rounded-full bg-stone-900 px-3 py-1.5 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Dashboard
          </Link>
          <Link href="/editor" className="rounded-full px-3 py-1.5 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
            Master CV
          </Link>
          <form method="post" action="/logout">
            <button className="rounded-full px-3 py-1.5 text-stone-600 hover:bg-stone-200/70 hover:text-stone-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
              Sign out
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}

/** An original mark: a folded-paper heron made of three triangles. */
function HeronMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-teal-700 dark:fill-teal-500" />
      <path d="M9 23 L17 9 L19 17 Z" fill="white" fillOpacity="0.95" />
      <path d="M17 9 L24 11 L19 12.5 Z" fill="white" fillOpacity="0.7" />
      <path d="M9 23 L19 17 L22 24 Z" fill="white" fillOpacity="0.55" />
    </svg>
  );
}

async function Content() {
  await connection();
  if (!(await isOwner())) redirect("/login");

  if (!hasDatabase()) {
    return (
      <Notice title="No database yet">
        Set <code>DATABASE_URL</code> in <code>.env.local</code>, then run <code>npm run db:migrate</code>,{" "}
        <code>npm run db:seed-aliases</code> and <code>npm run cv:import -- private/master-cv.json</code>.
      </Notice>
    );
  }

  let data: Awaited<ReturnType<typeof getDashboard>>;
  let stats: Awaited<ReturnType<typeof getStats>>;
  let gaps: Awaited<ReturnType<typeof listSkillGaps>> | null;
  try {
    [data, stats, gaps] = await Promise.all([
      getDashboard(),
      getStats(),
      loadAliases()
        .then((a) => listSkillGaps(a, { limit: 30 }))
        .catch((err) => (console.error("Skill gaps failed", err), null)),
    ]);
  } catch (err) {
    return (
      <Notice title="Can't read the database">
        {err instanceof Error ? err.message : String(err)}. Have the migrations run? Try <code>npm run db:migrate</code>.
      </Notice>
    );
  }

  const jobs: ViewJob[] = data.jobs.map((j) => ({
    ...j,
    // Only http(s) links are shown; job ads are untrusted text.
    link: j.link && /^https?:\/\//i.test(j.link) ? j.link : null,
    createdAt: j.createdAt.toISOString(),
    updatedAt: j.updatedAt.toISOString(),
    cv: j.cv ? { ...j.cv, createdAt: j.cv.createdAt.toISOString() } : null,
    letter: j.letter ? { ...j.letter, createdAt: j.letter.createdAt.toISOString() } : null,
  }));

  return (
    <DashboardView
      jobs={jobs}
      totals={data.totals}
      skillGaps={
        gaps
          ? {
              totalOpen: gaps.totalOpen,
              closed: gaps.closedByMasterCv,
              jobsLogged: gaps.jobsLogged,
              gaps: gaps.gaps.map((g) => ({
                skill: g.skill,
                key: g.key,
                jobs: g.jobs,
                mustHave: g.mustHave,
                relatedOnly: g.relatedOnly,
                latest: g.latest.map((l) => ({ title: l.title, company: l.company })),
              })),
            }
          : null
      }
      master={
        data.master
          ? {
              version: data.master.version,
              savedAt: data.master.savedAt.toISOString(),
              projects: stats.counts?.projects ?? null,
              bullets: stats.counts?.bullets ?? null,
              drafts: stats.counts?.drafts ?? null,
            }
          : null
      }
    />
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h1 className="mb-2 text-lg font-semibold">{title}</h1>
      <div className="text-sm leading-6 text-stone-600 dark:text-zinc-400">{children}</div>
    </section>
  );
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="Loading the dashboard">
      <div className="h-24 animate-pulse rounded-2xl bg-stone-200/70 dark:bg-zinc-800/70" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-stone-200/70 dark:bg-zinc-800/70" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-stone-200/70 dark:bg-zinc-800/70" />
    </div>
  );
}
