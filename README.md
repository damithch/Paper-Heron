# Paper Heron

A personal CV builder with an MCP server. Paper Heron keeps one master CV, and for each job it helps make a CV and cover letter tailored to that job. Claude does the tailoring through MCP tools; a person reviews and approves every CV, and sends every application themselves.

> **Status: Phase 3 code in place, deployed locked (1 Jan 2027).** Owner-only GitHub sign-in, the OAuth-protected MCP server with the fourteen tools, the match score and cover letters are built and tested end to end on a local Postgres with a sample job. It is on Vercel at https://paper-heron.vercel.app and stays locked until the owner's GitHub OAuth app keys are set. Choices marked *open* are not decided.

## Where it stands now

| Item | State |
| --- | --- |
| Repo | On GitHub (`damithch/Paper-Heron`), currently **public** |
| App code | Phase 1 (tables, master CV import, alias list), Phase 2 (editor, live A4 preview, Heron Classic template, PDF with page check, trim order and parse check) and Phase 3 (sign-in, OAuth, MCP server, tailoring rules, match score, cover letters) |
| Neon project | `paper-heron`, with every table (migrations 0000 and 0001), the alias list, the template row and master CV version 1 |
| Vercel project | `paper-heron`, live at https://paper-heron.vercel.app. Locked (503 everywhere) until `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` are set |
| Architecture | Designed (this README) |
| ATS check and score | Designed (see [ATS check and score](#ats-check-and-score)) |
| Next step | Owner creates the GitHub OAuth app and adds its keys in Vercel, then adds Paper Heron as a custom connector in Claude. Then Phase 4 (queue and review screen) |

## Running it

1. `npm install`
2. Create a free Neon project named `paper-heron`, copy its pooled connection string, and put it in `.env.local` as `DATABASE_URL=...` (see `.env.example`).
3. `npm run db:migrate` creates the ten tables.
4. `npm run db:seed-aliases` loads the starter alias list, and `npm run db:seed-templates` writes the template settings.
5. Put the master CV JSON in `private/` (git-ignored) and run `npm run cv:import -- private/master-cv.json`. Add `--dry-run` to check the file without saving.
6. Sign-in is GitHub, owner only. Make a GitHub OAuth app with the callback `http://localhost:3000/auth/github/callback` and put `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `OWNER_GITHUB_ID` (your numeric GitHub id) and `AUTH_SECRET` (any long random string) in `.env.local`. Without them the app stays local-only.
7. `npm run dev` and open http://localhost:3000, sign in with GitHub, then **Open the editor**. Edit on the left, watch the A4 preview on the right, **Save** to store a new version, **Check pages** to print it and see the real page count and parse check, **Download PDF** for the file.
8. From the command line: `npm run cv:render -- --out /tmp/cv.pdf` prints the latest saved master CV (or pass a JSON file first). Add `--pages 1` to see the trim order work, or `--must "Docker,Kubernetes"` to protect lines with those skills.

PDFs are printed by headless Chromium. On Linux (and later on Vercel) the build in `@sparticuz/chromium` is used. On a Mac or Windows laptop, set `CHROMIUM_PATH` in `.env.local` to your Chrome, for example `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.

Other scripts: `npm run typecheck`, `npm run lint`, `npm run build`, and `npm run db:generate` after a change to `src/db/schema.ts`.

| Path | What it is |
| --- | --- |
| `src/db/schema.ts` | The ten tables |
| `src/db/client.ts` | Database connection (Neon HTTP driver for Neon, `pg` for other Postgres) |
| `drizzle/` | Generated SQL migrations |
| `src/lib/master-cv-schema.ts` | The master CV format: JSON Resume plus ids, skill tags, short wording and priority on every bullet |
| `src/lib/skill-aliases.ts` | Starter alias list (no personal data) |
| `scripts/import-master-cv.ts` | Validates a master CV file and saves it as a new version |
| `scripts/seed-aliases.ts` | Loads the alias list into the database |
| `src/app/page.tsx` | Home page with the master CV counts and links to the editor and the PDF |
| `src/lib/master-cv-store.ts` | Reads the latest master CV and saves new versions |
| `src/templates/heron-classic.tsx` | The Heron Classic template: settings, CSS, the React component, and `cvModel` (what it prints) |
| `src/templates/index.ts` | The template list |
| `src/lib/cv-format.ts` | Date format, link display and the PDF file name |
| `src/app/editor/` | The editor page, its form (`editor.tsx`) and the save action |
| `src/components/a4-preview.tsx` | Live A4 preview that splits the CV into pages the way Chromium does |
| `src/app/api/cv/render/route.ts` | Prints a CV to PDF (POST the editor's copy, or GET the saved master CV) |
| `src/lib/pdf/render-cv.ts` | Page check and trim order |
| `src/lib/pdf/parse-check.ts` | Parse check on the finished PDF |
| `src/lib/pdf/browser.ts`, `html.tsx`, `fonts.ts`, `pdf-text.ts` | Chromium, the HTML page it prints, the embedded font, and reading the PDF back with pdf.js |
| `src/proxy.ts` | Owner-only gate: pages go to `/login`, API routes get 401, the OAuth and MCP endpoints stay open (MCP checks its own token). Local-only if sign-in isn't set up |
| `src/lib/auth/` | GitHub sign-in (owner's numeric id only), signed session cookie, checks for routes and server actions |
| `src/app/login/`, `src/app/auth/github/`, `src/app/logout/` | Sign-in page, the GitHub sign-in and callback routes, and sign-out |
| `src/lib/oauth/`, `src/app/oauth/`, `src/app/.well-known/` | The OAuth server for MCP: discovery documents, client registration, consent page, token endpoint |
| `src/app/api/mcp/route.ts` | The MCP endpoint (Streamable HTTP, stateless). Needs an OAuth access token |
| `src/lib/mcp/server.ts`, `instructions.ts` | The fourteen tools and the instructions Claude gets with them |
| `src/lib/tailor/skills.ts` | Alias index, the evidence map of the master CV, and the checks for claimed skills and new numbers |
| `src/lib/tailor/build.ts` | Builds a tailored CV from picks and rewordings, and refuses anything that breaks the rules |
| `src/lib/tailor/score.ts` | The 0 to 100 match score, term statuses, gaps and suggestions |
| `src/lib/tailor/letter.ts` | Cover letter rules and the one-page PDF |
| `src/lib/tailor/service.ts` | Jobs, terms, tailored CVs, scores and letters in the database |
| `src/app/api/cvs/[id]/pdf`, `src/app/api/letters/[id]/pdf` | PDF downloads for the signed-in owner |
| `scripts/render-cv.ts`, `scripts/seed-templates.ts` | Print a CV from the command line; save template settings |

## Goals

- **FlowCV-quality layouts:** A4, margins set in millimetres, clean templates.
- **A hard page limit:** a CV never spills onto page three. The page count is checked on every render.
- **ATS-friendly by default:** every CV has a clean text layer, one reading order and plain section headings, and gets a parse check and a 0 to 100 match score against the job before it reaches review.
- **Truthful tailoring:** Claude picks and rewords lines from the master CV. It does not invent experience, numbers or skills.
- **Human in the loop:** every tailored CV and letter is a draft until it is approved on the review screen. Nothing applies to a job automatically.
- **Free tiers only:** the whole system should run at no monthly cost.

## Architecture at a glance

Paper Heron is **one Next.js app on Vercel**. That one app holds:

| Part | Route / place | What it does |
| --- | --- | --- |
| Loft intake API | `/api/intake/jobs` | Takes jobs in from Loft (server to server, shared secret), reports their status and hands over the ready PDFs |
| MCP server | `/api/mcp` | The tools Claude uses to read jobs and the master CV, save picks and render PDFs. OAuth sign-in, owner only |
| Editor and review | web UI | Edit the master CV with a live A4 preview; review, edit and approve tailored CVs |
| PDF renderer | serverless function | Headless Chromium prints the same React template the preview shows, then counts pages and runs the parse check |
| ATS scorer | server module | Compares the job's terms with the tailored CV and returns the match score and the found and not-found lists |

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
        ATS[ATS scorer<br/>parse check + match score]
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
    MCP -- score_cv --> ATS
    PDF --> ATS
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
3. **Claude reads both sides.** `get_job` returns the ad, and Claude saves its terms with `save_job_requirements` (must-have or nice-to-have, kind, the ad's exact phrase). `get_master_cv` returns every entry and bullet with its id, skill tags, priority, and short and long wording.
4. **Claude picks and rewords.** `save_tailored_cv` sends entry and bullet ids, a new summary and any reworded lines. The server rejects ids that don't exist, keeps the original next to every rewording, warns when a rewording adds a number that isn't in the original, and refuses a skill that the master CV has no evidence for.
5. **The renderer checks the pages and the parsing.** `render_cv` prints the A4 PDF, counts the pages, trims in a fixed order until it fits, runs the parse check, and reports what it cut.
6. **Claude scores and fixes.** `score_cv` returns the match score, each term's status and the gaps. If a term you have evidence for is missing, Claude adds it in the ad's wording and goes back to step 4. Two rounds at most.
7. **Claude writes the letter.** `save_cover_letter` stores copy-ready text and a matching PDF. `mark_ready` sets the job to ready, with its score, and sends the Telegram ping.
8. **Review and decide.** The review screen highlights every reworded line against its original and shows the score, the found and not-found terms and any gaps. Edit, approve or skip. Applying is done by hand, outside this system.

## Data model

The master CV is one [JSON Resume](https://jsonresume.org/) document with a stable id and skill tags on every entry and bullet, so tailored CVs can point at them and the scorer can find evidence for each skill. Every save creates a new version and keeps the old one.

| Table | Purpose | Main columns |
| --- | --- | --- |
| `master_cv` | The master CV, versioned | `id`, `version`, `doc` (jsonb), `note`, `created_at` |
| `templates` | Settings per React template | `key`, `name`, `page_limit`, `margins_mm`, `font`, `accent`, `spacing_min`, `active` |
| `jobs` | The queue, one row per job | `id`, `pigeon_fp` (unique, nullable), `title`, `org`, `link`, `ad_text`, `source`, `pigeon_fit`, `status`, timestamps |
| `tailored_cvs` | Each tailored version for a job | `id`, `job_id`, `master_version`, `template_key`, `summary`, `picks`, `rewrites`, `pages`, `trim_log`, `pdf_path`, `state` |
| `cover_letters` | The letter for a job | `id`, `job_id`, `body`, `pdf_path`, `state` |
| `events` | Audit log | `id`, `at`, `actor` (claude / owner / check), `job_id`, `action`, `detail` |
| `settings` | Small key/value notes | `key`, `value` |
| `job_terms` | The terms taken from each ad | `id`, `job_id`, `phrase`, `skill`, `importance` (must / nice), `kind` |
| `skill_aliases` | Spellings that mean the same skill, or a related one | `skill`, `alias`, `relation` (same / related), `approved` |
| `cv_scores` | The ATS result for each tailored CV | `id`, `cv_id`, `parse_ok`, `parse_report`, `score`, `parts`, `terms`, `warnings`, `created_at` |

Job `status`: `queued` → `working` → `ready` → `approved` / `skipped` / `failed`.

## Connecting Claude

Once the app is online (for example at `https://paper-heron.vercel.app`) with `DATABASE_URL`, `APP_URL`, `AUTH_SECRET`, `OWNER_GITHUB_ID`, `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` set:

1. In Claude, open Settings > Connectors and add a custom connector with the URL `https://<your-app>/api/mcp`.
2. Claude registers itself and opens Paper Heron's sign-in page. Sign in with GitHub and press **Allow**.
3. Ask Claude "make CVs for my queue", or paste a job ad and ask for a CV and cover letter.

Access tokens last an hour and refresh for 30 days. To cut every client off at once, delete the rows in `oauth_tokens` (or change `AUTH_SECRET` to sign yourself out of the web app).

## MCP tools

Fourteen tools, built in Phase 3. None of them can send email or apply for a job, and approving a CV is not a tool: only the owner can approve, on the review screen.

| Tool | Input | Output |
| --- | --- | --- |
| `get_master_cv` | – | Current version and the full master CV with ids |
| `update_master_cv` | One change and a reason | New version number (old one kept). Only on the owner's request |
| `list_templates` | – | Template keys, names and page limits |
| `list_jobs` | `status` (default `queued`) | Jobs with id, title, company, link, queued time |
| `get_job` | `job_id` | Title, company, link, ad text, Pigeon fit and skills if known |
| `add_job` | Link or pasted ad, title, company | `job_id` |
| `save_job_requirements` | `job_id`, terms (phrase, must / nice, kind) | Saved terms, each mapped to a skill where the alias list knows it |
| `save_tailored_cv` | `job_id`, template, summary, picks, rewrites, skills | `cv_id` plus warnings (unknown ids, new numbers). Refuses a skill with no evidence in the master CV |
| `render_cv` | `cv_id` or master, template, max pages | PDF link, page count, what was trimmed, fits yes/no, parse check result |
| `score_cv` | `cv_id` | Match score and its six parts, each term's status and where it appears, unused terms you have evidence for, gaps, warnings |
| `save_cover_letter` | `job_id`, letter text | `letter_id`, PDF link, copy-ready text |
| `mark_ready` | `job_id` | Status set to ready with the score. Refused unless the latest CV fits, passed the parse check and is scored, and a letter is saved. (The Telegram ping comes with Phase 5) |
| `skip_job` | `job_id`, reason | Status set to skipped |
| `list_versions` | Limit, optional company or job | Tailored CVs so far, with job, date and state |

The rules are enforced by the server, not left to the caller:

- `save_tailored_cv` refuses ids that don't exist (or sit under another entry), a rewording that adds a number or a skill its own line and entry don't back, or is much longer than the original, and a headline, summary or Skills line that claims a skill the master CV has no evidence for. Education can't be dropped. At most three CVs per job (a first try and two improvement rounds).
- Job terms the master CV can't back are reported as gaps by `score_cv` and never added. Years-of-experience terms are listed for the owner to check and left out of the score.
- `render_cv` always applies the template's page limit, the trim order and the parse check, and names the file `Firstname_Lastname_CV_Company.pdf`.
- `save_cover_letter` refuses placeholders, fewer than 150 or more than 450 words, skills without evidence, numbers that aren't in the master CV or the ad, and a letter that doesn't fit one page. Its file is `Firstname_Lastname_Cover_Letter_Company.pdf`.
- `get_master_cv` leaves out contact details and references, and `get_job` marks the ad text as untrusted.
- PDFs are not stored yet: the links re-render the saved CV or letter for the signed-in owner. Vercel Blob can come later.

## Page limit

- Page size and margins are set in CSS per template: `@page { size: A4; margin: …mm }`. Fonts are served from the app so preview and PDF match.
- The editor preview and the PDF use the same React template.
- Every job and project block has `break-inside: avoid`.
- The renderer reads the page count from the finished PDF before saving it.

Trim order when a CV runs over the limit (default two pages, set per template):

1. Drop priority-3 bullets (the first to go) that carry no must-have term, last section first.
2. Never drop the only bullet that backs a must-have term; switch it to its short version instead. Switch other long bullets to their short versions too.
3. Tighten spacing, one step at a time, within the template's limits. Text size never changes.
4. Drop priority-2 bullets without a must-have term, never an entry's last line. Priority-1 bullets are never dropped. If it still doesn't fit, stop and report it. (Phase 3 adds a re-score after every trim.)

Trimming only changes the printed copy; the master CV stays as it is. The parse check also confirms the body text printed at the template's size, because Chromium quietly shrinks a whole page when something is too wide.

## ATS check and score

Applicant tracking systems such as Workday, Greenhouse, Lever, SmartRecruiters, iCIMS and Taleo parse a CV into fields, pull out skills, and show the recruiter a match label against the job's skills. Their documentation says a recruiter makes the decision, so Paper Heron aims for a CV that parses cleanly and shows the job's real requirements, not one that games a number.

### Layout rules for every template

| Rule | How |
| --- | --- |
| Real, selectable text | Chromium prints HTML to PDF with fonts embedded; no text inside images or SVG |
| One reading order | Main content in one column; any side strip comes after it in the HTML |
| Standard headings | About Me (summary), Experience, Education, Skills, Projects, References; printed in capitals, read back case-insensitively |
| Contact in the body | Name, email, phone, city, LinkedIn and GitHub as plain text at the top of page 1, not in a page header or footer |
| One date format | `09/2025 – 03/2026` (as on the owner's own CV), `Present` for current |
| Predictable entries | Title, company, location, dates on the first lines of each entry, same order every time |
| No layout tables or text boxes | Plain CSS layout; icons always sit next to their text. The owner's photo (round, top right) is loaded from the database at render time and never stored in this repo |
| Clean characters | `font-variant-ligatures: none`, simple bullets, an embedded font (Heron Classic uses Alegreya, matching the owner's CV) |
| Sensible file | PDF under 1 MB, named `Firstname_Lastname_CV.pdf` for the master CV, `Firstname_Lastname_CV_Company.pdf` for a job, and `Firstname_Lastname_Cover_Letter_Company.pdf` for a letter |

### Parse check

After each render the server pulls the text back out of the PDF (pdf.js) and checks that the text comes out with no garbled characters, that email and phone are near the top of page 1, that the headings come out in page order, that every chosen bullet is found under its section, that dates follow the one format, and that the page count is within the limit. A failure blocks `mark_ready`.

### Matching the job's own words

- Claude saves each requirement from the ad as a term: the ad's exact phrase, must-have or nice-to-have, and its kind.
- An alias table maps spellings of the same skill (`Kubernetes` = `K8s`, `CI/CD` = `continuous delivery`). Related skills (`Docker` for `Kubernetes`) never count as the term.
- A term counts only where the master CV backs it. When you have the skill, the CV uses the ad's exact wording at least once, and spells out an acronym the first time.

### Match score (0 to 100)

| Part | Weight |
| --- | --- |
| Must-have coverage | 40 |
| Evidence depth (must-haves shown in Experience or Project bullets) | 15 |
| Nice-to-have coverage | 15 |
| Title fit (headline uses the job title's main words, truthfully) | 10 |
| Stated requirements (degree, years, location answered plainly) | 10 |
| Recency (must-haves backed by work from the last two years) | 10 |

Each term earns 1.0 in Skills and a bullet, 0.8 in a bullet only, 0.5 in Skills only, and 0 if only a related skill or nothing backs it. A term used more than three times loses 2 points per extra use (up to 10), and a Skills section of more than about 25 items loses 5. Skills without evidence, hidden or white text, and text below the minimum size are refused before scoring.

| Score | Label |
| --- | --- |
| 80 to 100 | Strong |
| 65 to 79 | Good, gaps listed |
| 50 to 64 | Stretch |
| Below 50 | Weak fit, you decide |

### Limits of the score

It approximates, not copies, a real ATS: each vendor has its own parser and skill list, Greenhouse scores against what the recruiter set up, iCIMS ranks against other applicants, SmartRecruiters reads the application form first, and form questions such as work authorisation sit outside the CV. A high score is not a promise of an interview.

## Nosy Pigeon and Loft

Paper Heron sits beside the existing Nosy Pigeon job-alert bot and its Loft dashboard. They only hand jobs over:

- **Link key:** Nosy Pigeon's job fingerprint (`fp`). `jobs.pigeon_fp` is unique, so one job never gets two queue rows.
- **Loft calls Paper Heron's intake API** from its server (never from the phone app or a browser), with `Authorization: Bearer <LOFT_INTAKE_SECRET>`:
  - `POST /api/intake/jobs` queues a job (idempotent on `fingerprint`; 201 new, 200 already there).
  - `GET /api/intake/jobs/{fingerprint}` returns the status and, once ready, the score and both file names.
  - `GET /api/intake/jobs/{fingerprint}/cv` and `/cover-letter` return the PDF bytes. Loft passes them on behind its own sign-in, so the PDFs are never at a public or shareable address.
- **Separate databases, no shared credentials.** They talk only through the queue API.
- **Every Loft job gets a CV and cover letter.** Loft pushes each alert to the intake; Claude works the queue when the owner says "make CVs for the queue".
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
- The whole app sits behind GitHub sign-in that lets in only the account whose numeric id is `OWNER_GITHUB_ID` (state checked against a short-lived cookie; the GitHub token is read once and dropped), then a signed 30-day session cookie. Other accounts are turned away and logged.
- The MCP server sits behind Paper Heron's own OAuth server: dynamic client registration, PKCE (S256) required, consent by the signed-in owner, redirects only to Claude's hosts (and localhost), one-time codes, 1-hour access tokens and rotating refresh tokens, all stored as SHA-256 hashes.
- The app connects with its own least-privilege database role, not the owner role.
- PDFs are stored as private files where possible, otherwise under long random names that are never listed.
- Job ads are untrusted text. Claude treats them as data, the server only accepts ids that exist in the master CV, and no tool can send email or apply.
- The `events` table records who did what on each job.
- The repo is public right now, so nothing personal goes into it: no CV content, seed files, rendered PDFs, real job ads or `.env` files.
- If `AUTH_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` or `OWNER_GITHUB_ID` is missing, `src/proxy.ts` answers only requests to localhost and refuses everything on Vercel, because the editor and PDF routes show the whole CV.

## Roadmap

| Phase | Scope |
| --- | --- |
| 0. Repo and design | Done: repo created, README with the architecture and the ATS plan |
| 1. Foundation | Done: Next.js app, the ten tables, master CV import with ids and skill tags on every bullet, the starter alias list, Neon project with the master CV |
| 2. Editor and one template | Code done: editor with live A4 preview, the Heron Classic template built to the layout rules, PDF download with page check, trim order and parse check |
| 3. Sign-in, MCP server and Claude tailoring | Code done and deployed (locked): owner-only GitHub sign-in, OAuth for MCP, the fourteen tools with the rules enforced on the server, the match score, cover letters. Tested locally with a sample job. Tailoring starts when the owner asks Claude to "make CVs for the queue" |
| 4. Queue and review screen | Jobs table, paste-an-ad, saved versions per job, review screen that highlights rewordings and shows the score with found and not-found terms |
| 5. Nosy Pigeon and Loft hookup | Queue API key for Loft, *Make CV* button and CV link in Loft and the phone app, Telegram ping, score label on the card (if wanted) |
| 6. Polish | More templates passing the same parse check, fonts and colours, the alias list growing from use |
| Later | An hourly scheduled Claude run that works the queue (hours to confirm, roughly 6:00 to midnight Colombo time). It needs the tools online first; `list_jobs` and the instructions are built for it |

## Decided (1 Jan 2027)

- **Repo visibility:** stays public.
- **Which jobs get a tailored CV:** every job Loft gets, each with its own CV and cover letter.
- **File names:** `Firstname_Lastname_CV_Company.pdf` and `Firstname_Lastname_Cover_Letter_Company.pdf`.

## Open decisions

- **Auto-queue from Nosy Pigeon:** whether the bot queues strong fits on its own.
- **Stopping score:** the score at which Claude stops improving a CV (suggested 75, with the two-round cap either way).
- **Template style:** every template single-column, or also one two-column template marked as riskier for email-only jobs.
- **Where the score shows:** review screen only, or also on the Loft card and the Telegram ping.
- **Weak fits:** below 50, still make the CV, or skip it and only report it.
- **Word export:** add DOCX beside PDF for portals that ask for Word.

## Risks

- **Chromium on Vercel** is heavy for a serverless function. Fallback: render in a GitHub Action. `react-pdf` is a last resort, since it can't match FlowCV-style CSS layouts.
- **Stretched wording:** Claude may overstate a line. The id check, the number warning, the refusal of skills without evidence and the highlighted review screen guard against it.
- **Chasing the score:** a number invites keyword stuffing. The repetition and keyword-dump deductions, the evidence rule and the two-round cap keep the CV readable for the person who decides.
- **Free limits:** no short-timer polling of the database.
