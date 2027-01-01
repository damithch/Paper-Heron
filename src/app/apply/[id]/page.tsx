import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { isOwner } from "@/lib/auth/guard";
import { getApplyKit, type KitEntry, type KitField } from "@/lib/apply-kit";
import { CopyButton } from "./copy-button";
import { DeleteHere } from "./delete-here";

export const metadata = { title: "Apply kit · Paper Heron" };

export default function ApplyKitPage({ params }: PageProps<"/apply/[id]">) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-stone-50 font-sans text-stone-900 dark:bg-zinc-950 dark:text-zinc-100">
      <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pb-16 pt-8 sm:px-6">
        <Link href="/" className="text-sm text-teal-700 hover:underline dark:text-teal-400">
          ← Dashboard
        </Link>
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-stone-200/70 dark:bg-zinc-800/70" />}>
          <Kit params={params} />
        </Suspense>
      </main>
    </div>
  );
}

async function Kit({ params }: { params: PageProps<"/apply/[id]">["params"] }) {
  await connection();
  if (!(await isOwner())) redirect("/login");
  const { id } = await params;
  let kit: Awaited<ReturnType<typeof getApplyKit>>;
  try {
    kit = await getApplyKit(id);
  } catch (err) {
    return <p className="rounded-2xl border border-stone-200 bg-white p-6 text-sm dark:border-zinc-800 dark:bg-zinc-900">{err instanceof Error ? err.message : String(err)}</p>;
  }

  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-[0.18em] text-teal-700 dark:text-teal-400">Apply kit</p>
        <h1 className="text-2xl font-semibold tracking-tight">
          {kit.job.title}
          {kit.job.company ? <span className="text-stone-500 dark:text-zinc-400"> · {kit.job.company}</span> : null}
        </h1>
        <p className="text-sm leading-6 text-stone-600 dark:text-zinc-400">
          Every answer comes from this job&apos;s tailored CV and cover letter, in Workday&apos;s order, ready to copy into the application form. Nothing here fills in or
          sends the form. Voluntary disclosures, work authorization and declarations are yours to answer.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {kit.job.link ? (
            <a href={kit.job.link} target="_blank" rel="noopener noreferrer nofollow" className="rounded-full px-3 py-1.5 text-sm text-stone-600 hover:bg-stone-100 dark:text-zinc-400 dark:hover:bg-zinc-800">
              Open the job ad ↗
            </a>
          ) : null}
          <span className="ml-auto">
            <DeleteHere jobId={kit.job.id} title={kit.job.title} company={kit.job.company} />
          </span>
        </div>
        {kit.cvState === "draft" ? <p className="text-xs text-amber-700 dark:text-amber-400">This CV is still a draft (not marked ready).</p> : null}
      </header>

      {!kit.cvId ? (
        <p className="rounded-2xl border border-dashed border-stone-300 bg-white/60 p-6 text-sm dark:border-zinc-700 dark:bg-zinc-900/40">
          No tailored CV for this job yet. Ask Claude to make CVs for the queue first.
        </p>
      ) : (
        <>
          <Section title="My information" note="Address, phone, date of birth, citizenship, voluntary disclosures and terms are left out: answer those yourself.">
            <Fields fields={kit.personal} />
          </Section>
          {kit.work.length ? (
            <Section title="1. Work experience">
              <Entries entries={kit.work} />
            </Section>
          ) : null}
          {kit.education.length ? (
            <Section title="2. Education">
              <Entries entries={kit.education} />
            </Section>
          ) : null}
          <Section title="3. Languages">
            {kit.languages.length ? (
              <Fields fields={kit.languages} />
            ) : (
              <p className="text-sm text-stone-600 dark:text-zinc-400">
                Your master CV has no languages yet. Add them once in the Master CV editor&apos;s JSON tab (for example Sinhala and English with your level) and they&apos;ll show here.
              </p>
            )}
          </Section>
          {kit.skillTags.length ? (
            <Section title="4. Skills" note="Workday takes skills one at a time: copy each tag, or the whole list.">
              <div className="flex flex-wrap gap-1.5">
                {kit.skillTags.map((t) => (
                  <span key={t} className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 py-0.5 pl-2.5 pr-0.5 text-xs dark:bg-zinc-800">
                    {t}
                    <CopyButton value={t} label={t} />
                  </span>
                ))}
              </div>
              <Fields fields={[{ label: "All skills, comma separated", value: kit.allSkills }]} />
            </Section>
          ) : null}
          {kit.links.length ? (
            <Section title="5. Websites and LinkedIn">
              <Fields fields={kit.links} />
            </Section>
          ) : null}
          <Section title="6. CV and cover letter">
            <div className="flex flex-wrap gap-2">
              <a href={`/api/cvs/${kit.cvId}/pdf?download`} className="rounded-full bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800">
                Download CV PDF
              </a>
              {kit.letterId ? (
                <a href={`/api/letters/${kit.letterId}/pdf?download`} className="rounded-full border border-stone-200 px-3 py-1.5 text-sm font-medium hover:bg-stone-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
                  Download cover letter PDF
                </a>
              ) : null}
            </div>
            {kit.letter ? <Fields fields={[{ label: "Cover letter text", value: kit.letter }]} /> : null}
          </Section>
          {kit.summary ? (
            <Section title="About me">
              <Fields fields={[{ label: "Summary", value: kit.summary }]} />
            </Section>
          ) : null}
          {kit.projects.length ? (
            <Section title="Projects">
              <Entries entries={kit.projects} />
            </Section>
          ) : null}
        </>
      )}
    </>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      {note ? <p className="-mt-2 text-xs text-stone-500 dark:text-zinc-500">{note}</p> : null}
      {children}
    </section>
  );
}

function Fields({ fields }: { fields: KitField[] }) {
  return (
    <dl className="flex flex-col divide-y divide-stone-100 dark:divide-zinc-800">
      {fields.map((f, i) => (
        <div key={`${f.label}-${i}`} className="flex items-start gap-3 py-2">
          <div className="min-w-0 flex-1">
            <dt className="text-xs text-stone-500 dark:text-zinc-500">{f.label}</dt>
            <dd className="whitespace-pre-wrap break-words text-sm">{f.value}</dd>
            {f.hint ? <dd className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">{f.hint}</dd> : null}
          </div>
          <CopyButton value={f.value} label={f.label} />
        </div>
      ))}
    </dl>
  );
}

function Entries({ entries }: { entries: KitEntry[] }) {
  return (
    <div className="flex flex-col gap-4">
      {entries.map((e, i) => (
        <div key={`${e.heading}-${i}`} className="rounded-xl bg-stone-50 p-3 dark:bg-zinc-950/60">
          <p className="text-sm font-semibold">{e.heading}</p>
          {e.sub ? <p className="text-xs text-stone-500 dark:text-zinc-500">{e.sub}</p> : null}
          <Fields fields={e.fields} />
        </div>
      ))}
    </div>
  );
}
