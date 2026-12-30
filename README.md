# Paper Heron

A personal CV builder with an MCP server. Paper Heron keeps one master CV, and for each job it helps make a CV and cover letter tailored to that job. Claude does the tailoring through MCP tools; a person reviews and approves every CV, and sends every application themselves.

> **Status: planning.** Nothing is built yet. This README describes the proposed architecture. Choices marked *open* are not decided.

## Goals

- **FlowCV-quality layouts:** A4, margins set in millimetres, clean templates.
- **A hard page limit:** a CV never spills onto page three. The page count is checked on every render.
- **Truthful tailoring:** Claude picks and rewords lines from the master CV. It does not invent experience, numbers or skills.
- **Human in the loop:** every tailored CV and letter is a draft until it is approved on the review screen. Nothing applies to a job automatically.
- **Free tiers only:** the whole system should run at no monthly cost.

## Architecture at a glance

Paper Heron is **one Next.js app on Vercel**. That one app holds:

| Part | Route / place | What it does |
| --- | --- | --- |
| Job queue API | `/api/jobs` | Takes jobs in (from Loft, a pasted ad, or later from Nosy Pigeon) and reports their status |
| MCP server | `/api/mcp` | The tools Claude uses to read jobs and the master CV, save picks and render PDFs. OAuth sign-in, owner only |
| Editor and review | web UI | Edit the master CV with a live A4 preview; review, edit and approve tailored CVs |
| PDF renderer | serverless function | Headless Chromium prints the same React template the preview shows, then counts pages |

Storage:

- **Neon Postgres**, in its own free project (separate from Nosy Pigeon's database). Sleeps when idle.
- **Vercel Blob** for CV and cover letter PDFs.

```mermaid
flowchart LR
    subgraph Inputs
        NP[Nosy Pigeon<br/>job alerts]
        LOFT[Loft + phone app<br/>job cards]
        YOU[Pasted ad /<br/>master CV edits]
    end

    subgraph PH[Paper Heron - Next.js on Vercel]
        Q[Job queue API<br/>/api/jobs]
        MCP[MCP server<br/>/api/mcp - OAuth]
        ED[Editor + review]
        PDF[PDF renderer<br/>Chromium, A4, page check]
    end

    CLAUDE[Claude<br/>reads, picks, rewords,<br/>writes letter]
    CHECK[30-min check<br/>later, optional]

    DB[(Neon Postgres<br/>own free project)]
    BLOB[(Vercel Blob<br/>PDFs)]
    TG[Telegram<br/>'CV ready' ping]
    REVIEW[Your review<br/>edit, approve,<br/>apply yourself]

    NP --> LOFT
    NP -. auto-queue? open .-> Q
    LOFT -- Make CV --> Q
    Q -- CV link + letter --> LOFT
    YOU --> ED

    CHECK -. wakes .-> CLAUDE
    CLAUDE <-- MCP tool calls --> MCP
    Q <--> MCP
    MCP -- render_cv --> PDF
    ED <--> PDF

    PH <-- SQL --> DB
    PDF -- saves PDF --> BLOB
    MCP -- mark_ready --> TG
    TG --> REVIEW
```

Dashed lines are later or still undecided.

## One job, from alert to approval

1. **A job enters the queue.** Tap *Make CV* on a Loft card, or paste an ad into Paper Heron. The queue row carries the Nosy Pigeon fingerprint (`fp`), title, company, link and ad text.
2. **Claude is asked to work the queue.** For example: "make CVs for my queue". Claude calls `list_jobs` and takes the jobs one at a time.
3. **Claude reads both sides.** `get_job` returns the ad; `get_master_cv` returns every entry and bullet with its id, tags, priority, and short and long wording.
4. **Claude picks and rewords.** `save_tailored_cv` sends entry and bullet ids, a new summary and any reworded lines. The server rejects ids that don't exist, keeps the original next to every rewording, and warns when a rewording adds a number or skill that isn't in the original.
5. **The renderer checks the pages.** `render_cv` prints the A4 PDF, counts the pages, trims in a fixed order until it fits, and reports what it cut.
6. **Claude writes the letter.** `save_cover_letter` stores copy-ready text and a matching PDF. `mark_ready` sets the job to ready and sends the Telegram ping.
7. **Review and decide.** The review screen highlights every reworded line against its original. Edit, approve or skip. Applying is done by hand, outside this system.

## Data model

The master CV is one [JSON Resume](https://jsonresume.org/) document with a stable id on every entry and bullet, so tailored CVs can point at them. Every save creates a new version and keeps the old one.

| Table | Purpose | Main columns |
| --- | --- | --- |
| `master_cv` | The master CV, versioned | `id`, `version`, `doc` (jsonb), `note`, `created_at` |
| `templates` | Settings per React template | `key`, `name`, `page_limit`, `margins_mm`, `font`, `accent`, `spacing_min`, `active` |
| `jobs` | The queue, one row per job | `id`, `pigeon_fp` (unique, nullable), `title`, `org`, `link`, `ad_text`, `source`, `pigeon_fit`, `status`, timestamps |
| `tailored_cvs` | Each tailored version for a job | `id`, `job_id`, `master_version`, `template_key`, `summary`, `picks`, `rewrites`, `pages`, `trim_log`, `pdf_path`, `state` |
| `cover_letters` | The letter for a job | `id`, `job_id`, `body`, `pdf_path`, `state` |
| `events` | Audit log | `id`, `at`, `actor` (claude / owner / check), `job_id`, `action`, `detail` |
| `settings` | Small key/value notes | `key`, `value` |

Job `status`: `queued` → `working` → `ready` → `approved` / `skipped` / `failed`.

## MCP tools

Twelve tools. None of them can send email or apply for a job, and approving a CV is not a tool: only the owner can approve, on the review screen.

| Tool | Input | Output |
| --- | --- | --- |
| `get_master_cv` | – | Current version and the full master CV with ids |
| `update_master_cv` | One change and a reason | New version number (old one kept). Only on the owner's request |
| `list_templates` | – | Template keys, names and page limits |
| `list_jobs` | `status` (default `queued`) | Jobs with id, title, company, link, queued time |
| `get_job` | `job_id` | Title, company, link, ad text, Pigeon fit and skills if known |
| `add_job` | Link or pasted ad, title, company | `job_id` |
| `save_tailored_cv` | `job_id`, template, summary, picks, rewrites, skills | `cv_id` plus warnings (unknown ids, new numbers or skills) |
| `render_cv` | `cv_id` or master, template, max pages | PDF link, page count, what was trimmed, fits yes/no |
| `save_cover_letter` | `job_id`, letter text | `letter_id`, PDF link, copy-ready text |
| `mark_ready` | `job_id` | Status set to ready; Telegram ping sent |
| `skip_job` | `job_id`, reason | Status set to skipped |
| `list_versions` | Limit, optional company or job | Tailored CVs so far, with job, date and state |

## Page limit

- Page size and margins are set in CSS per template: `@page { size: A4; margin: …mm }`. Fonts are served from the app so preview and PDF match.
- The editor preview and the PDF use the same React template.
- Every job and project block has `break-inside: avoid`.
- The renderer reads the page count from the finished PDF before saving it.

Trim order when a CV runs over the limit (default two pages, set per template):

1. Drop the lowest-priority bullets.
2. Switch long bullets to their short versions.
3. Tighten spacing slightly, within the template's limits.
4. If it still doesn't fit, stop and report what it would cut. Text is never shrunk below the template's size.

## Nosy Pigeon and Loft

Paper Heron sits beside the existing Nosy Pigeon job-alert bot and its Loft dashboard. They only hand jobs over:

- **Link key:** Nosy Pigeon's job fingerprint (`fp`). `jobs.pigeon_fp` is unique, so one job never gets two queue rows.
- **Loft calls Paper Heron's API** from its server (never from the phone app): `POST /api/jobs` to queue, `GET /api/jobs?fp=…` for status, CV link and letter.
- **Separate databases, no shared credentials.** They talk only through the queue API.
- **No change to Nosy Pigeon in the first build.** Loft later gets a *Make CV* button and the CV link on its cards. Auto-queueing from Pigeon is *open*.
- **Telegram:** the "CV ready" ping goes through the same bot, using Paper Heron's own copy of the token as a secret.

## Tech stack

| Area | Choice |
| --- | --- |
| App | Next.js (App Router), TypeScript, React templates |
| Hosting | Vercel Hobby |
| Database | Neon Postgres (own free project) |
| Files | Vercel Blob |
| PDF | Headless Chromium in a Vercel function (fallback: render in a GitHub Action) |
| MCP | TypeScript MCP server at `/api/mcp`, OAuth sign-in (Better Auth's MCP plugin to evaluate) |
| Tailoring | Claude, through the MCP tools. No separate AI API key |
| Notifications | Telegram bot |

## Hosting and cost

Everything is expected to fit free tiers (Rs 0 a month). The one thing to watch is Neon compute: a free project gets about 100 compute-hours a month and sleeps when idle. Nothing in Paper Heron polls the database on a short timer. If the later 30-minute check is added, it can read a small "queue not empty" flag outside the database (for example Vercel Edge Config) so an empty queue never wakes Neon.

## Security

- Secrets (database URL, Blob token, Loft API key, Telegram token, OAuth secret) live only in Vercel and GitHub settings. `.env` is git-ignored; the repo keeps a `.env.example` with names and no values. Turn on GitHub secret scanning and push protection.
- CV content (contact details and every bullet) lives in the database, never in the repo. The import file used to seed the master CV stays out of git.
- The MCP server sits behind OAuth that lets only the owner's account in.
- The app connects with its own least-privilege database role, not the owner role.
- PDFs are stored as private files where possible, otherwise under long random names that are never listed.
- Job ads are untrusted text. Claude treats them as data, the server only accepts ids that exist in the master CV, and no tool can send email or apply.
- The `events` table records who did what on each job.

## Roadmap

| Phase | Scope |
| --- | --- |
| 1. Foundation | Repo, Next.js app, Neon project, the seven tables, master CV imported with ids on every bullet |
| 2. Editor and one template | Editor with live A4 preview, one FlowCV-quality template, PDF download with page check and trim order |
| 3. Queue and review screen | Jobs table, paste-an-ad, saved versions per job, review screen that highlights rewordings |
| 4. MCP server and Claude tailoring | The twelve tools, OAuth for the owner only, first CVs and letters from pasted jobs |
| 5. Nosy Pigeon and Loft hookup | Queue API key for Loft, *Make CV* button and CV link in Loft and the phone app, Telegram ping |
| 6. Polish | More templates, fonts and colours, a CV-vs-job keyword (ATS) score |
| Later (optional) | A scheduled check, 7:30 to 22:00 Colombo time, that asks Claude to work the queue. Not built until asked for |

## Open decisions

- **Which jobs get a tailored CV:** only jobs tapped *Make CV*, every liked alert, or only Pigeon's strong fits.
- **Master CV source:** which file to import first (for example a FlowCV export or a current PDF).
- **Auto-queue from Nosy Pigeon:** whether the bot queues strong fits on its own.
- **Repo visibility:** public or private.

## Risks

- **Chromium on Vercel** is heavy for a serverless function. Fallback: render in a GitHub Action. `react-pdf` is a last resort, since it can't match FlowCV-style CSS layouts.
- **Stretched wording:** Claude may overstate a line. The id check, the number-and-skill warning and the highlighted review screen guard against it.
- **Free limits:** no short-timer polling of the database.
