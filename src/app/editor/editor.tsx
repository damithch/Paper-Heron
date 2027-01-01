"use client";
/**
 * The master CV editor: a form on the left, the live A4 preview on the right.
 * Edits stay in the browser until Save, which stores a new master CV version (old ones are kept).
 * "Check pages" and "Download PDF" print the current copy, saved or not, with the page check,
 * trim order and parse check.
 */
import Link from "next/link";
import { useCallback, useDeferredValue, useMemo, useState, useTransition } from "react";
import { A4Preview } from "@/components/a4-preview";
import { masterCvSchema, type Bullet, type MasterCv } from "@/lib/master-cv-schema";
import type { RenderReport } from "@/app/api/cv/render/route";
import { saveMasterCv } from "./actions";

type Tab = "details" | "experience" | "education" | "projects" | "skills" | "references" | "json";
const TABS: [Tab, string][] = [
  ["details", "Details"],
  ["experience", "Experience"],
  ["education", "Education"],
  ["projects", "Projects"],
  ["skills", "Skills"],
  ["references", "References"],
  ["json", "JSON"],
];

const list = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

function allIds(cv: MasterCv): Set<string> {
  const ids = new Set<string>();
  for (const e of [...cv.work, ...cv.education, ...cv.projects]) {
    ids.add(e.id);
    e.highlights.forEach((b) => ids.add(b.id));
  }
  cv.skills.forEach((g) => ids.add(g.id));
  cv.references.forEach((r) => ids.add(r.id));
  return ids;
}

function newId(cv: MasterCv, prefix: string): string {
  const ids = allIds(cv);
  for (let n = 1; ; n++) if (!ids.has(`${prefix}-${n}`)) return `${prefix}-${n}`;
}

export function Editor({
  initial,
  initialVersion,
  templateKey,
  photo,
}: {
  initial: MasterCv;
  initialVersion: number;
  templateKey: string;
  /** The owner's photo as a data: URL, when one is saved. */
  photo?: string;
}) {
  const [cv, setCv] = useState<MasterCv>(initial);
  const [saved, setSaved] = useState({ version: initialVersion, json: JSON.stringify(initial) });
  const [tab, setTab] = useState<Tab>("details");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [reportData, setReport] = useState<RenderReport | null>(null);
  const [busy, setBusy] = useState<"check" | "pdf" | null>(null);
  const [previewPages, setPreviewPages] = useState(0);
  const [zoom, setZoom] = useState(0.8);
  const [saving, startSave] = useTransition();
  const preview = useDeferredValue(cv);
  const dirty = useMemo(() => JSON.stringify(cv) !== saved.json, [cv, saved.json]);
  const onPages = useCallback((n: number) => setPreviewPages(n), []);

  const edit = (fn: (draft: MasterCv) => void) =>
    setCv((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });

  function save() {
    const check = masterCvSchema.safeParse(cv);
    if (!check.success) {
      setMessage({ kind: "error", text: check.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
      return;
    }
    startSave(async () => {
      const res = await saveMasterCv(cv, note);
      if (!res.ok) return setMessage({ kind: "error", text: res.errors.join("; ") });
      setSaved({ version: res.version, json: JSON.stringify(cv) });
      setNote("");
      setMessage({ kind: "ok", text: res.changed ? `Saved as version ${res.version}.` : "No changes to save." });
    });
  }

  async function render(format: "json" | "pdf") {
    setBusy(format === "json" ? "check" : "pdf");
    setMessage(null);
    try {
      const res = await fetch("/api/cv/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doc: cv, templateKey, format }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        throw new Error([err.error, ...(err.issues ?? [])].join(" "));
      }
      if (format === "json") {
        setReport(await res.json());
      } else {
        const header = res.headers.get("X-Paper-Heron-Report");
        const rep: RenderReport | null = header ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(header), (c) => c.charCodeAt(0)))) : null;
        setReport(rep);
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement("a");
        a.href = url;
        a.download = rep?.fileName ?? "CV.pdf";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex h-screen flex-col bg-zinc-50 text-zinc-900">
      <header className="flex flex-wrap items-center gap-3 border-b border-zinc-200 bg-white px-4 py-2 text-sm">
        <Link href="/" className="font-semibold">
          Paper Heron
        </Link>
        <span className="text-zinc-500">
          Master CV v{saved.version}
          {dirty ? " · unsaved changes" : ""}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What changed (optional)"
            className="w-48 rounded border border-zinc-300 px-2 py-1"
          />
          <button onClick={save} disabled={!dirty || saving} className="rounded bg-zinc-900 px-3 py-1 text-white disabled:opacity-40">
            {saving ? "Saving…" : "Save"}
          </button>
          <button onClick={() => render("json")} disabled={busy !== null} className="rounded border border-zinc-300 px-3 py-1 disabled:opacity-40">
            {busy === "check" ? "Checking…" : "Check pages"}
          </button>
          <button onClick={() => render("pdf")} disabled={busy !== null} className="rounded border border-zinc-300 px-3 py-1 disabled:opacity-40">
            {busy === "pdf" ? "Printing…" : "Download PDF"}
          </button>
        </div>
      </header>
      {message ? (
        <p className={`px-4 py-2 text-sm ${message.kind === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{message.text}</p>
      ) : null}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(380px,520px)_1fr]">
        <section className="min-h-0 overflow-y-auto border-r border-zinc-200 bg-white">
          <nav className="sticky top-0 z-10 flex flex-wrap gap-1 border-b border-zinc-200 bg-white p-2 text-sm">
            {TABS.map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`rounded px-2 py-1 ${tab === key ? "bg-zinc-900 text-white" : "hover:bg-zinc-100"}`}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="flex flex-col gap-4 p-4 text-sm">
            {tab === "details" ? <Details cv={cv} edit={edit} /> : null}
            {tab === "experience" ? <WorkList cv={cv} edit={edit} /> : null}
            {tab === "education" ? <EducationList cv={cv} edit={edit} /> : null}
            {tab === "projects" ? <ProjectList cv={cv} edit={edit} /> : null}
            {tab === "skills" ? <SkillList cv={cv} edit={edit} /> : null}
            {tab === "references" ? <ReferenceList cv={cv} edit={edit} /> : null}
            {tab === "json" ? <JsonTab cv={cv} setCv={setCv} /> : null}
          </div>
        </section>

        <section className="min-h-0 overflow-y-auto p-6">
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-zinc-600">
            <span>
              Preview: {previewPages} page{previewPages === 1 ? "" : "s"} (estimate)
            </span>
            <label className="flex items-center gap-1">
              Zoom
              <input type="range" min={0.4} max={1.2} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
            </label>
          </div>
          {reportData ? <Report report={reportData} onClose={() => setReport(null)} /> : null}
          <A4Preview cv={preview} templateKey={templateKey} zoom={zoom} onPages={onPages} photo={photo} />
        </section>
      </div>
    </div>
  );
}

type EditProps = { cv: MasterCv; edit: (fn: (d: MasterCv) => void) => void };

function Report({ report, onClose }: { report: RenderReport; onClose: () => void }) {
  return (
    <div className="mb-6 rounded-lg border border-zinc-200 bg-white p-4 text-sm">
      <div className="flex items-start justify-between gap-4">
        <p className="font-medium">
          Printed PDF: {report.pages} page{report.pages === 1 ? "" : "s"} of {report.pageLimit} allowed,{" "}
          {report.fits ? "fits" : "does not fit"} · {report.sizeKb} KB · {report.fileName}
        </p>
        <button onClick={onClose} className="text-zinc-500 hover:text-zinc-900" aria-label="Close report">
          ✕
        </button>
      </div>
      {report.trimLog.length ? (
        <div className="mt-2">
          <p className="text-zinc-600">Trimmed to fit (your master CV is unchanged):</p>
          <ul className="ml-5 list-disc">
            {report.trimLog.map((t, i) => (
              <li key={i}>
                {t.action === "drop" ? "Left out" : t.action === "short" ? "Short wording for" : "Tightened spacing:"} {t.label}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-2 text-zinc-600">Nothing was trimmed.</p>
      )}
      {report.stoppedBecause ? <p className="mt-2 text-red-700">{report.stoppedBecause}</p> : null}
      <p className="mt-2 font-medium">Parse check: {report.parse.ok ? "passed" : "failed"}</p>
      <ul className="ml-5 list-disc">
        {report.parse.checks.map((c) => (
          <li key={c.name} className={c.ok ? "text-zinc-700" : "text-red-700"}>
            {c.ok ? "OK" : "Failed"}: {c.name}
            {c.detail ? ` (${c.detail})` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  multiline,
  placeholder,
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string) => void;
  multiline?: boolean;
  placeholder?: string;
}) {
  const cls = "w-full rounded border border-zinc-300 px-2 py-1";
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-zinc-500">{label}</span>
      {multiline ? (
        <textarea className={`${cls} min-h-20`} value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className={cls} value={value ?? ""} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

/** undefined for an empty field, so optional fields stay out of the JSON. */
const opt = (v: string) => (v.trim() ? v : undefined);

function Details({ cv, edit }: EditProps) {
  const b = cv.basics;
  return (
    <>
      <Field label="Name" value={b.name} onChange={(v) => edit((d) => void (d.basics.name = v))} />
      <Field label="Headline" value={b.label} onChange={(v) => edit((d) => void (d.basics.label = v))} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Email" value={b.email} onChange={(v) => edit((d) => void (d.basics.email = opt(v)))} />
        <Field label="Phone" value={b.phone} onChange={(v) => edit((d) => void (d.basics.phone = opt(v)))} />
        <Field label="City" value={b.location?.city} onChange={(v) => edit((d) => void (d.basics.location = { ...d.basics.location, city: opt(v) }))} />
        <Field label="Region" value={b.location?.region} onChange={(v) => edit((d) => void (d.basics.location = { ...d.basics.location, region: opt(v) }))} />
      </div>
      <Field label="Website" value={b.url} onChange={(v) => edit((d) => void (d.basics.url = opt(v)))} />
      {b.profiles.map((p, i) => (
        <div key={i} className="grid grid-cols-[120px_1fr_auto] items-end gap-2">
          <Field label="Profile" value={p.network} onChange={(v) => edit((d) => void (d.basics.profiles[i].network = v))} />
          <Field label="Link" value={p.url} onChange={(v) => edit((d) => void (d.basics.profiles[i].url = v))} />
          <button className="pb-1 text-red-700" onClick={() => edit((d) => void d.basics.profiles.splice(i, 1))}>
            Remove
          </button>
        </div>
      ))}
      <button className="self-start underline" onClick={() => edit((d) => void d.basics.profiles.push({ network: "", url: "" }))}>
        Add profile link
      </button>
      <Field label="Summary" multiline value={b.summary} onChange={(v) => edit((d) => void (d.basics.summary = v))} />
    </>
  );
}

function Bullets({
  bullets,
  onChange,
  idPrefix,
  cv,
}: {
  bullets: Bullet[];
  onChange: (fn: (list: Bullet[]) => void) => void;
  idPrefix: string;
  cv: MasterCv;
}) {
  return (
    <div className="flex flex-col gap-3">
      {bullets.map((b, i) => (
        <div key={b.id} className={`rounded border p-2 ${b.draft ? "border-amber-400 bg-amber-50" : "border-zinc-200"}`}>
          <div className="mb-1 flex items-center gap-2 text-xs text-zinc-500">
            <span>Line {i + 1}</span>
            {b.draft ? <span className="rounded bg-amber-200 px-1 text-amber-900">draft</span> : null}
            <label className="ml-auto flex items-center gap-1">
              Priority
              <select
                value={b.priority}
                onChange={(e) => onChange((l) => void (l[i].priority = Number(e.target.value)))}
                className="rounded border border-zinc-300"
                title="1 = keep whenever possible, 3 = first to go when trimming"
              >
                <option value={1}>1 keep</option>
                <option value={2}>2</option>
                <option value={3}>3 drop first</option>
              </select>
            </label>
            <button disabled={i === 0} onClick={() => onChange((l) => void l.splice(i - 1, 0, l.splice(i, 1)[0]))} className="disabled:opacity-30">
              ↑
            </button>
            <button disabled={i === bullets.length - 1} onClick={() => onChange((l) => void l.splice(i + 1, 0, l.splice(i, 1)[0]))} className="disabled:opacity-30">
              ↓
            </button>
            <button className="text-red-700" onClick={() => onChange((l) => void l.splice(i, 1))}>
              Remove
            </button>
          </div>
          <Field label="Text" multiline value={b.text} onChange={(v) => onChange((l) => void (l[i].text = v))} />
          <Field label="Short wording (used when trimming)" value={b.short} onChange={(v) => onChange((l) => void (l[i].short = opt(v)))} />
          <Field label="Skill tags (comma separated)" value={b.skills.join(", ")} onChange={(v) => onChange((l) => void (l[i].skills = list(v)))} />
        </div>
      ))}
      <button
        className="self-start underline"
        onClick={() => onChange((l) => void l.push({ id: newId(cv, idPrefix), text: "New line", skills: [], priority: 2 }))}
      >
        Add line
      </button>
    </div>
  );
}

function EntryShell({
  title,
  draft,
  index,
  count,
  onMove,
  onRemove,
  onChecked,
  children,
}: {
  title: string;
  draft?: boolean;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
  onChecked: () => void;
  children: React.ReactNode;
}) {
  return (
    <details className={`rounded-lg border ${draft ? "border-amber-400" : "border-zinc-200"}`}>
      <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 font-medium">
        <span className="flex-1 truncate">{title || "Untitled"}</span>
        {draft ? <span className="rounded bg-amber-200 px-1 text-xs text-amber-900">draft</span> : null}
      </summary>
      <div className="flex flex-col gap-3 border-t border-zinc-200 p-3">
        <div className="flex flex-wrap gap-3 text-xs">
          <button disabled={index === 0} onClick={() => onMove(index - 1)} className="underline disabled:opacity-30">
            Move up
          </button>
          <button disabled={index === count - 1} onClick={() => onMove(index + 1)} className="underline disabled:opacity-30">
            Move down
          </button>
          {draft ? (
            <button onClick={onChecked} className="text-amber-800 underline">
              I&apos;ve checked this: remove the draft mark
            </button>
          ) : null}
          <button onClick={onRemove} className="ml-auto text-red-700 underline">
            Remove entry
          </button>
        </div>
        {children}
      </div>
    </details>
  );
}

function move<T>(arr: T[], from: number, to: number) {
  arr.splice(to, 0, arr.splice(from, 1)[0]);
}

function clearDraft(e: { draft?: boolean; highlights: Bullet[] }) {
  delete e.draft;
  e.highlights.forEach((b) => delete b.draft);
}

function WorkList({ cv, edit }: EditProps) {
  return (
    <>
      {cv.work.map((w, i) => (
        <EntryShell
          key={w.id}
          title={`${w.position}, ${w.name}`}
          draft={w.draft || w.highlights.some((b) => b.draft)}
          index={i}
          count={cv.work.length}
          onMove={(to) => edit((d) => move(d.work, i, to))}
          onRemove={() => confirm("Remove this entry?") && edit((d) => void d.work.splice(i, 1))}
          onChecked={() => edit((d) => clearDraft(d.work[i]))}
        >
          <Field label="Job title" value={w.position} onChange={(v) => edit((d) => void (d.work[i].position = v))} />
          <Field label="Company" value={w.name} onChange={(v) => edit((d) => void (d.work[i].name = v))} />
          <Field label="Location" value={w.location} onChange={(v) => edit((d) => void (d.work[i].location = opt(v)))} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start (YYYY-MM)" value={w.startDate} onChange={(v) => edit((d) => void (d.work[i].startDate = v))} />
            <Field label="End (empty = Present)" value={w.endDate} onChange={(v) => edit((d) => void (d.work[i].endDate = opt(v)))} />
          </div>
          <Field label="Tech (comma separated)" value={w.tech?.join(", ")} onChange={(v) => edit((d) => void (d.work[i].tech = list(v)))} />
          <Bullets cv={cv} idPrefix={w.id} bullets={w.highlights} onChange={(fn) => edit((d) => fn(d.work[i].highlights))} />
        </EntryShell>
      ))}
      <button
        className="self-start underline"
        onClick={() =>
          edit((d) => void d.work.push({ id: newId(d, "work"), position: "Job title", name: "Company", startDate: "2027-01", skills: [], highlights: [] }))
        }
      >
        Add job
      </button>
    </>
  );
}

function EducationList({ cv, edit }: EditProps) {
  return (
    <>
      {cv.education.map((e, i) => (
        <EntryShell
          key={e.id}
          title={`${e.studyType} ${e.area ?? ""}, ${e.institution}`}
          draft={e.draft}
          index={i}
          count={cv.education.length}
          onMove={(to) => edit((d) => move(d.education, i, to))}
          onRemove={() => confirm("Remove this entry?") && edit((d) => void d.education.splice(i, 1))}
          onChecked={() => edit((d) => clearDraft(d.education[i]))}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Qualification" value={e.studyType} onChange={(v) => edit((d) => void (d.education[i].studyType = v))} />
            <Field label="Subject" value={e.area} onChange={(v) => edit((d) => void (d.education[i].area = opt(v)))} />
          </div>
          <Field label="School or university" value={e.institution} onChange={(v) => edit((d) => void (d.education[i].institution = v))} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start (YYYY)" value={e.startDate} onChange={(v) => edit((d) => void (d.education[i].startDate = opt(v)))} />
            <Field label="End (YYYY)" value={e.endDate} onChange={(v) => edit((d) => void (d.education[i].endDate = opt(v)))} />
            <Field label="Status" value={e.status} onChange={(v) => edit((d) => void (d.education[i].status = opt(v)))} />
            <Field label="Location" value={e.location} onChange={(v) => edit((d) => void (d.education[i].location = opt(v)))} />
          </div>
          <Field label="Result line (e.g. GPA)" value={e.score} onChange={(v) => edit((d) => void (d.education[i].score = opt(v)))} />
          <Bullets cv={cv} idPrefix={e.id} bullets={e.highlights} onChange={(fn) => edit((d) => fn(d.education[i].highlights))} />
        </EntryShell>
      ))}
      <button
        className="self-start underline"
        onClick={() => edit((d) => void d.education.push({ id: newId(d, "edu"), institution: "School", studyType: "Qualification", skills: [], highlights: [] }))}
      >
        Add education
      </button>
    </>
  );
}

function ProjectList({ cv, edit }: EditProps) {
  return (
    <>
      {cv.projects.map((p, i) => (
        <EntryShell
          key={p.id}
          title={p.name}
          draft={p.draft || p.highlights.some((b) => b.draft)}
          index={i}
          count={cv.projects.length}
          onMove={(to) => edit((d) => move(d.projects, i, to))}
          onRemove={() => confirm("Remove this project?") && edit((d) => void d.projects.splice(i, 1))}
          onChecked={() => edit((d) => clearDraft(d.projects[i]))}
        >
          <Field label="Project name" value={p.name} onChange={(v) => edit((d) => void (d.projects[i].name = v))} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Label (e.g. Client Project)" value={p.type} onChange={(v) => edit((d) => void (d.projects[i].type = opt(v)))} />
            <Field label="Repo or link" value={p.url} onChange={(v) => edit((d) => void (d.projects[i].url = opt(v)))} />
            <Field label="Start (YYYY-MM, optional)" value={p.startDate} onChange={(v) => edit((d) => void (d.projects[i].startDate = opt(v)))} />
            <Field label="End (optional)" value={p.endDate} onChange={(v) => edit((d) => void (d.projects[i].endDate = opt(v)))} />
          </div>
          <Field label="Note after the link" value={p.urlNote} onChange={(v) => edit((d) => void (d.projects[i].urlNote = opt(v)))} />
          <Field label="Tech (comma separated)" value={p.tech?.join(", ")} onChange={(v) => edit((d) => void (d.projects[i].tech = list(v)))} />
          <Bullets cv={cv} idPrefix={p.id} bullets={p.highlights} onChange={(fn) => edit((d) => fn(d.projects[i].highlights))} />
        </EntryShell>
      ))}
      <button className="self-start underline" onClick={() => edit((d) => void d.projects.push({ id: newId(d, "proj"), name: "New project", skills: [], highlights: [] }))}>
        Add project
      </button>
    </>
  );
}

function SkillList({ cv, edit }: EditProps) {
  return (
    <>
      {cv.skills.map((g, i) => (
        <div key={g.id} className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-3">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Field label="Group" value={g.name} onChange={(v) => edit((d) => void (d.skills[i].name = v))} />
            </div>
            <button className="pb-1 text-xs text-red-700 underline" onClick={() => edit((d) => void d.skills.splice(i, 1))}>
              Remove
            </button>
          </div>
          <Field label="Skills (comma separated)" multiline value={g.keywords.join(", ")} onChange={(v) => edit((d) => void (d.skills[i].keywords = list(v)))} />
        </div>
      ))}
      <button className="self-start underline" onClick={() => edit((d) => void d.skills.push({ id: newId(d, "skills"), name: "New group", keywords: [] }))}>
        Add skill group
      </button>
    </>
  );
}

function ReferenceList({ cv, edit }: EditProps) {
  return (
    <>
      {cv.references.map((r, i) => (
        <div key={r.id} className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-3">
          <Field label="Name and role" value={r.name} onChange={(v) => edit((d) => void (d.references[i].name = v))} />
          <Field label="Details (one per line)" multiline value={r.reference} onChange={(v) => edit((d) => void (d.references[i].reference = v))} />
          <button className="self-start text-xs text-red-700 underline" onClick={() => edit((d) => void d.references.splice(i, 1))}>
            Remove
          </button>
        </div>
      ))}
      <button className="self-start underline" onClick={() => edit((d) => void d.references.push({ id: newId(d, "ref"), name: "Name, Role", reference: "" }))}>
        Add reference
      </button>
    </>
  );
}

function JsonTab({ cv, setCv }: { cv: MasterCv; setCv: (cv: MasterCv) => void }) {
  const [text, setText] = useState(() => JSON.stringify(cv, null, 2));
  const [error, setError] = useState<string | null>(null);
  function apply() {
    try {
      const parsed = masterCvSchema.safeParse(JSON.parse(text));
      if (!parsed.success) return setError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
      setError(null);
      setCv(parsed.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }
  return (
    <>
      <p className="text-zinc-600">The whole master CV as JSON, for anything the form doesn&apos;t cover. Apply puts it in the editor; Save stores it.</p>
      <textarea className="min-h-[60vh] w-full rounded border border-zinc-300 p-2 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} />
      {error ? <p className="text-red-700">{error}</p> : null}
      <div className="flex gap-2">
        <button onClick={apply} className="rounded bg-zinc-900 px-3 py-1 text-white">
          Apply
        </button>
        <button onClick={() => setText(JSON.stringify(cv, null, 2))} className="rounded border border-zinc-300 px-3 py-1">
          Reload from editor
        </button>
      </div>
    </>
  );
}
