"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DeleteJobButton } from "@/components/delete-job-button";
import type { DashboardJob, ScoreLabel } from "@/lib/dashboard";

export type ViewJob = Omit<DashboardJob, "createdAt" | "updatedAt" | "cv" | "letter"> & {
  createdAt: string;
  updatedAt: string;
  cv: (Omit<NonNullable<DashboardJob["cv"]>, "createdAt"> & { createdAt: string }) | null;
  letter: (Omit<NonNullable<DashboardJob["letter"]>, "createdAt"> & { createdAt: string }) | null;
};

type Totals = { jobs: number; ready: number; inQueue: number; averageScore: number | null; scored: number };
export type ViewSkillGaps = {
  totalOpen: number;
  closed: number;
  jobsLogged: number;
  gaps: { skill: string; key: string; jobs: number; mustHave: number; relatedOnly: boolean; latest: { title: string; company: string | null }[] }[];
} | null;

type Master = { version: number; savedAt: string; projects: number | null; bullets: number | null; drafts: number | null } | null;

type Filter = "all" | "ready" | "queue" | "approved" | "closed";
const FILTERS: { key: Filter; label: string; match: (s: ViewJob["status"]) => boolean }[] = [
  { key: "all", label: "All", match: () => true },
  { key: "ready", label: "Ready to review", match: (s) => s === "ready" },
  { key: "queue", label: "In the queue", match: (s) => s === "queued" || s === "working" },
  { key: "approved", label: "Approved", match: (s) => s === "approved" },
  { key: "closed", label: "Skipped or failed", match: (s) => s === "skipped" || s === "failed" },
];

type Sort = "newest" | "score";

const STATUS_STYLE: Record<ViewJob["status"], { text: string; cls: string; dot: string }> = {
  queued: { text: "Queued", cls: "bg-stone-100 text-stone-700 ring-stone-300 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700", dot: "bg-stone-400" },
  working: { text: "Working", cls: "bg-sky-50 text-sky-800 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-900", dot: "bg-sky-500 animate-pulse" },
  ready: { text: "Ready to review", cls: "bg-teal-50 text-teal-800 ring-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-900", dot: "bg-teal-500" },
  approved: { text: "Approved", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-900", dot: "bg-emerald-500" },
  skipped: { text: "Skipped", cls: "bg-stone-100 text-stone-500 ring-stone-200 dark:bg-zinc-900 dark:text-zinc-500 dark:ring-zinc-800", dot: "bg-stone-300 dark:bg-zinc-600" },
  failed: { text: "Failed", cls: "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-900", dot: "bg-rose-500" },
};

const SCORE_TONE: Record<ScoreLabel, { ring: string; text: string; soft: string }> = {
  Strong: { ring: "stroke-emerald-500", text: "text-emerald-700 dark:text-emerald-400", soft: "bg-emerald-500" },
  "Good, gaps listed": { ring: "stroke-sky-500", text: "text-sky-700 dark:text-sky-400", soft: "bg-sky-500" },
  Stretch: { ring: "stroke-amber-500", text: "text-amber-700 dark:text-amber-400", soft: "bg-amber-500" },
  "Weak fit, you decide": { ring: "stroke-rose-500", text: "text-rose-700 dark:text-rose-400", soft: "bg-rose-500" },
};

export function DashboardView({ jobs, totals, master, skillGaps }: { jobs: ViewJob[]; totals: Totals; master: Master; skillGaps: ViewSkillGaps }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("newest");
  const [query, setQuery] = useState("");
  // Jobs deleted in this visit are hidden at once; Undo brings them back.
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const hide = (id: string, on: boolean) =>
    setRemoved((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const liveJobs = useMemo(() => jobs.filter((j) => !removed.has(j.id)), [jobs, removed]);
  const q = useDeferredValue(query.trim().toLowerCase());

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, liveJobs.filter((j) => f.match(j.status)).length])) as Record<Filter, number>, [liveJobs]);

  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!;
    const list = liveJobs.filter(
      (j) => f.match(j.status) && (!q || j.title.toLowerCase().includes(q) || (j.company ?? "").toLowerCase().includes(q) || j.gaps.some((g) => g.phrase.toLowerCase().includes(q))),
    );
    if (sort === "score") list.sort((a, b) => (b.score?.value ?? -1) - (a.score?.value ?? -1));
    return list;
  }, [liveJobs, filter, q, sort]);

  return (
    <>
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-800 via-teal-700 to-cyan-700 px-6 py-8 text-white shadow-lg shadow-teal-900/10 sm:px-8 dark:from-teal-900 dark:via-teal-800 dark:to-cyan-900">
        <Folds />
        <div className="relative flex flex-col gap-2">
          <p className="text-sm font-medium uppercase tracking-[0.18em] text-teal-100/80">Applications</p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Every job, its CV and its cover letter</h1>
          <p className="max-w-2xl text-sm leading-6 text-teal-50/85">
            Claude tailors a CV and a letter for each job through the MCP tools. Review them here, open the PDFs, and check the gaps before you apply.
          </p>
        </div>
      </section>

      <section aria-label="Totals" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Jobs" value={totals.jobs} hint={`${totals.inQueue} in the queue`} icon={<IconBriefcase />} />
        <Stat label="Ready to review" value={totals.ready} hint={totals.ready ? "CV and letter made" : "Nothing waiting"} icon={<IconCheck />} accent />
        <ScoreStat average={totals.averageScore} scored={totals.scored} />
        <Stat
          label="Master CV"
          value={master ? `v${master.version}` : "None"}
          hint={master ? <>Saved <LocalDate iso={master.savedAt} /></> : "Import one first"}
          icon={<IconDoc />}
          extra={
            master && master.projects !== null ? (
              <p className="mt-1 text-xs text-stone-500 dark:text-zinc-500">
                {master.projects} projects · {master.bullets} lines{master.drafts ? ` · ${master.drafts} drafts` : ""}
              </p>
            ) : null
          }
        />
      </section>

      {skillGaps && <SkillGapsPanel data={skillGaps} />}

      <section aria-labelledby="jobs-heading" className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <h2 id="jobs-heading" className="text-lg font-semibold tracking-tight">
            Jobs
          </h2>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative block">
              <span className="sr-only">Search jobs</span>
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, company or gap"
                className="w-full rounded-full border border-stone-200 bg-white py-2 pl-9 pr-4 text-sm shadow-sm outline-none transition placeholder:text-stone-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 sm:w-72 dark:border-zinc-800 dark:bg-zinc-900 dark:placeholder:text-zinc-600"
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-stone-600 dark:text-zinc-400">
              <span>Sort</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as Sort)}
                className="rounded-full border border-stone-200 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <option value="newest">Newest first</option>
                <option value="score">Highest score</option>
              </select>
            </label>
          </div>
        </div>

        <div role="group" aria-label="Filter jobs by status" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f.key)}
                className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                  active
                    ? "bg-stone-900 text-white shadow-sm dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-stone-600 hover:bg-stone-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800"
                }`}
              >
                {f.label}
                <span
                  className={`rounded-full px-1.5 text-xs tabular-nums ${active ? "bg-white/20 dark:bg-zinc-900/15" : "bg-stone-200 text-stone-600 dark:bg-zinc-800 dark:text-zinc-400"}`}
                >
                  {counts[f.key]}
                </span>
              </button>
            );
          })}
        </div>

        {shown.length ? (
          <ul className="grid gap-4 lg:grid-cols-2" aria-live="polite">
            {shown.map((j) => (
              <JobCard key={j.id} job={j} onDeleted={() => hide(j.id, true)} onRestored={() => hide(j.id, false)} />
            ))}
          </ul>
        ) : (
          <EmptyState hasJobs={liveJobs.length > 0} />
        )}
      </section>
    </>
  );
}

function JobCard({ job, onDeleted, onRestored }: { job: ViewJob; onDeleted: () => void; onRestored: () => void }) {
  const st = STATUS_STYLE[job.status];
  const must = job.gaps.filter((g) => g.importance === "must");
  const nice = job.gaps.filter((g) => g.importance === "nice");
  const ordered = [...must, ...nice];
  const first = ordered.slice(0, 6);
  const rest = ordered.slice(6);

  return (
    <li className="group flex flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700">
      <div className="flex items-start gap-4">
        <ScoreRing score={job.score} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${st.cls}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} aria-hidden="true" />
              {st.text}
            </span>
            {job.score && <span className={`text-xs font-medium ${SCORE_TONE[job.score.label].text}`}>{job.score.label}</span>}
            {job.needsDescription && (
              <span
                title={job.adFetchNote ?? undefined}
                className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900"
              >
                Needs the ad pasted
              </span>
            )}
          </div>
          <h3 className="mt-1.5 truncate text-base font-semibold tracking-tight" title={job.title}>
            {job.title}
          </h3>
          <p className="truncate text-sm text-stone-600 dark:text-zinc-400">
            {job.company ? (
              <>
                {job.company}
                <span aria-hidden="true"> · </span>
              </>
            ) : null}
            <span className="text-stone-500 dark:text-zinc-500">
              Added <LocalDate iso={job.createdAt} />
            </span>
          </p>
        </div>
        <div className="-mr-2 -mt-1 shrink-0">
          <DeleteJobButton jobId={job.id} title={job.title} company={job.company} onDeleted={onDeleted} onRestored={onRestored} />
        </div>
      </div>

      {job.cv ? (
      <dl className="grid grid-cols-3 gap-2 rounded-xl bg-stone-50 p-3 text-xs dark:bg-zinc-950/60">
        <Meta label="CV" value={`${job.cv.pages ?? "?"} page${job.cv.pages === 1 ? "" : "s"}`} sub={`${job.cv.versions} version${job.cv.versions === 1 ? "" : "s"}`} />
        <Meta label="Letter" value={job.letter ? `${job.letter.words} words` : "Being written"} />
        <Meta
          label="Parse check"
          value={job.score ? (job.score.parseOk ? "Passed" : "Failed") : "Checking"}
          tone={job.score ? (job.score.parseOk ? "ok" : "bad") : undefined}
          sub={job.cv.trimmed ? `${job.cv.trimmed} trimmed` : undefined}
        />
      </dl>
      ) : (
        <p className="rounded-xl bg-stone-50 p-3 text-sm text-stone-600 dark:bg-zinc-950/60 dark:text-zinc-400">
          {job.needsDescription ? "Paste the job ad so Claude can tailor a CV." : "Waiting for Claude to tailor a CV and letter."}
        </p>
      )}

      {job.score && (
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-stone-500 dark:text-zinc-500">
            {job.gaps.length ? `Gaps (${job.gaps.length})` : "Gaps"}
          </p>
          {job.gaps.length ? (
            <div className="flex flex-wrap gap-1.5">
              {first.map((g) => (
                <GapChip key={g.phrase} gap={g} />
              ))}
              {rest.length > 0 && (
                <details className="contents [&[open]>summary]:hidden">
                  <summary className="cursor-pointer list-none rounded-full px-2 py-0.5 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
                    +{rest.length} more
                  </summary>
                  {rest.map((g) => (
                    <GapChip key={g.phrase} gap={g} />
                  ))}
                </details>
              )}
            </div>
          ) : (
            <p className="text-sm text-stone-600 dark:text-zinc-400">None. The master CV backs every term in the ad.</p>
          )}
        </div>
      )}

      {(job.cv || job.letter || job.link) && (
      <div className="mt-auto flex flex-wrap gap-2 border-t border-stone-100 pt-4 dark:border-zinc-800">
        {job.cv ? (
          <ActionLink href={`/api/cvs/${job.cv.id}/pdf`} primary icon={<IconDoc />}>
            CV PDF
          </ActionLink>
        ) : null}
        {job.letter ? (
          <ActionLink href={`/api/letters/${job.letter.id}/pdf`} icon={<IconMail />}>
            Cover letter
          </ActionLink>
        ) : null}
        {job.cv && (
          <Link
            href={`/apply/${job.id}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Apply kit
          </Link>
        )}
        {job.link && (
          <a
            href={job.link}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            Job ad
            <IconExternal />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        )}
      </div>
      )}
    </li>
  );
}

function SkillGapsPanel({ data }: { data: NonNullable<ViewSkillGaps> }) {
  const top = data.gaps.slice(0, 6);
  const max = Math.max(1, ...data.gaps.map((g) => g.jobs));
  const Row = ({ g }: { g: NonNullable<ViewSkillGaps>["gaps"][number] }) => (
    <li className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="truncate font-medium" title={g.latest.map((l) => [l.title, l.company].filter(Boolean).join(" at ")).join("; ")}>
          {g.skill}
          {g.relatedOnly && <span className="ml-1.5 text-xs font-normal text-stone-500 dark:text-zinc-500">(related skill only)</span>}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-stone-500 dark:text-zinc-500">
          {g.jobs} job{g.jobs === 1 ? "" : "s"}
          {g.mustHave ? ` · ${g.mustHave} must-have` : ""}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-zinc-800" aria-hidden="true">
        <div className={`h-full rounded-full ${g.mustHave ? "bg-amber-500" : "bg-stone-400 dark:bg-zinc-500"}`} style={{ width: `${(g.jobs / max) * 100}%` }} />
      </div>
    </li>
  );
  return (
    <section aria-labelledby="gaps-heading" className="flex flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h2 id="gaps-heading" className="text-lg font-semibold tracking-tight">
          Skills to build
        </h2>
        <p className="text-xs text-stone-500 dark:text-zinc-500">
          {data.totalOpen} open across {data.jobsLogged} scored job{data.jobsLogged === 1 ? "" : "s"}
          {data.closed ? ` · ${data.closed} closed by your master CV` : ""}
        </p>
      </div>
      {top.length ? (
        <>
          <p className="text-sm text-stone-600 dark:text-zinc-400">
            Skills jobs asked for that your master CV can&apos;t show yet, most asked first. A skill leaves this list once a project or line in the master CV backs it.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {top.map((g) => (
              <Row key={g.key} g={g} />
            ))}
          </ul>
          <Link href="/skills" className="self-start text-sm font-medium text-teal-700 hover:underline dark:text-teal-400">
            See all {data.totalOpen} skill gaps and the jobs they came from →
          </Link>
        </>
      ) : (
        <p className="text-sm text-stone-600 dark:text-zinc-400">No open gaps. Scored jobs will list the skills they asked for that your master CV can&apos;t back.</p>
      )}
    </section>
  );
}

function ScoreRing({ score }: { score: ViewJob["score"] }) {
  const r = 24;
  const c = 2 * Math.PI * r;
  const value = score?.value ?? 0;
  const tone = score ? SCORE_TONE[score.label] : null;
  return (
    <div className="relative h-16 w-16 shrink-0" role="img" aria-label={score ? `Match score ${value} of 100, ${score.label}` : "Not scored yet"}>
      <svg viewBox="0 0 60 60" className="h-16 w-16 -rotate-90">
        <circle cx="30" cy="30" r={r} fill="none" strokeWidth="6" className="stroke-stone-100 dark:stroke-zinc-800" />
        {score && (
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - value / 100)}
            className={`${tone!.ring} transition-[stroke-dashoffset] duration-700`}
          />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-lg font-semibold tabular-nums" aria-hidden="true">
        {score ? value : "–"}
      </span>
    </div>
  );
}

function ScoreStat({ average, scored }: { average: number | null; scored: number }) {
  const label = average === null ? null : average >= 80 ? "Strong" : average >= 65 ? "Good, gaps listed" : average >= 50 ? "Stretch" : "Weak fit, you decide";
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between text-sm text-stone-500 dark:text-zinc-500">
        <span>Average score</span>
        <IconGauge />
      </div>
      <div>
        <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">
          {average ?? "–"}
          {average !== null && <span className="text-base font-normal text-stone-400 dark:text-zinc-600">/100</span>}
        </p>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-zinc-800" aria-hidden="true">
          {label && <div className={`h-full rounded-full ${SCORE_TONE[label].soft}`} style={{ width: `${average}%` }} />}
        </div>
        <p className="mt-1.5 text-xs text-stone-500 dark:text-zinc-500">{scored ? `Across ${scored} scored CV${scored === 1 ? "" : "s"}` : "No CVs scored yet"}</p>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  icon,
  accent,
  extra,
}: {
  label: string;
  value: React.ReactNode;
  hint: React.ReactNode;
  icon: React.ReactNode;
  accent?: boolean;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between text-sm text-stone-500 dark:text-zinc-500">
        <span>{label}</span>
        <span className={accent ? "text-teal-600 dark:text-teal-400" : ""}>{icon}</span>
      </div>
      <div>
        <p className={`mt-2 text-3xl font-semibold tabular-nums tracking-tight ${accent ? "text-teal-700 dark:text-teal-400" : ""}`}>{value}</p>
        <p className="mt-1 text-xs text-stone-500 dark:text-zinc-500">{hint}</p>
        {extra}
      </div>
    </div>
  );
}

function Meta({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "ok" | "bad" }) {
  return (
    <div className="min-w-0">
      <dt className="text-stone-500 dark:text-zinc-500">{label}</dt>
      <dd className={`truncate font-medium ${tone === "ok" ? "text-emerald-700 dark:text-emerald-400" : tone === "bad" ? "text-rose-700 dark:text-rose-400" : ""}`}>{value}</dd>
      {sub && <dd className="truncate text-stone-500 dark:text-zinc-500">{sub}</dd>}
    </div>
  );
}

function GapChip({ gap }: { gap: ViewJob["gaps"][number] }) {
  return gap.importance === "must" ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900">
      <span className="sr-only">Must-have: </span>
      {gap.phrase}
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600 ring-1 ring-inset ring-stone-200 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-zinc-700">
      <span className="sr-only">Nice to have: </span>
      {gap.phrase}
    </span>
  );
}

function ActionLink({ href, children, primary, icon }: { href: string; children: React.ReactNode; primary?: boolean; icon: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
        primary
          ? "bg-teal-700 text-white hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500"
          : "border border-stone-200 text-stone-700 hover:bg-stone-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
      }`}
    >
      {icon}
      {children}
      <span className="sr-only">(PDF, opens in a new tab)</span>
    </a>
  );
}

function EmptyState({ hasJobs }: { hasJobs: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-stone-300 bg-white/60 px-6 py-14 text-center dark:border-zinc-700 dark:bg-zinc-900/40">
      <IconBriefcase />
      <p className="font-medium">{hasJobs ? "No jobs match" : "No jobs yet"}</p>
      <p className="max-w-sm text-sm text-stone-500 dark:text-zinc-500">
        {hasJobs ? "Try another filter or search." : (
          <>
            Add a job with the <code className="rounded bg-stone-100 px-1 dark:bg-zinc-800">add_job</code> tool, then ask Claude to make CVs for the queue. You can also edit the{" "}
            <Link href="/editor" className="text-teal-700 underline dark:text-teal-400">master CV</Link>.
          </>
        )}
      </p>
    </div>
  );
}

/** Shows a date in the reader's own time zone once the page has loaded (UTC before that). */
function LocalDate({ iso }: { iso: string }) {
  const [text, setText] = useState(() => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso)));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- switch to the reader's time zone after hydration
    setText(new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso)));
  }, [iso]);
  return <time dateTime={iso}>{text}</time>;
}

function Folds() {
  return (
    <svg className="pointer-events-none absolute -right-10 -top-10 h-64 w-64 opacity-20 sm:right-4" viewBox="0 0 200 200" aria-hidden="true">
      <path d="M40 170 L120 30 L135 110 Z" fill="white" />
      <path d="M120 30 L180 45 L135 60 Z" fill="white" fillOpacity="0.7" />
      <path d="M40 170 L135 110 L160 180 Z" fill="white" fillOpacity="0.5" />
    </svg>
  );
}

function svgProps(className = "h-4 w-4") {
  return { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
}
function IconBriefcase() {
  return (
    <svg {...svgProps()}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18" />
    </svg>
  );
}
function IconCheck() {
  return (
    <svg {...svgProps()}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}
function IconGauge() {
  return (
    <svg {...svgProps()}>
      <path d="M4 16a8 8 0 1 1 16 0" />
      <path d="m12 16 4-5" />
    </svg>
  );
}
function IconDoc() {
  return (
    <svg {...svgProps()}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
  );
}
function IconMail() {
  return (
    <svg {...svgProps()}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}
function IconExternal() {
  return (
    <svg {...svgProps("h-3.5 w-3.5")}>
      <path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
    </svg>
  );
}
function IconSearch({ className }: { className?: string }) {
  return (
    <svg {...svgProps(className)}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
