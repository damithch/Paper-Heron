/**
 * Paper Heron database tables (the ten tables from the README's Data model).
 * Drizzle turns this file into SQL migrations in /drizzle with `npm run db:generate`.
 */
import {
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const jobStatus = pgEnum("job_status", [
  "queued",
  "working",
  "ready",
  "approved",
  "skipped",
  "failed",
]);
export const draftState = pgEnum("draft_state", ["draft", "ready", "approved", "rejected"]);
export const eventActor = pgEnum("event_actor", ["claude", "owner", "check", "system"]);
export const termImportance = pgEnum("term_importance", ["must", "nice"]);
export const aliasRelation = pgEnum("alias_relation", ["same", "related"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** The master CV. Every save is a new row with the next version number; old ones are kept. */
export const masterCv = pgTable("master_cv", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  version: integer("version").notNull().unique(),
  doc: jsonb("doc").notNull(),
  note: text("note"),
  createdAt: createdAt(),
});

/** Settings for each React CV template. */
export const templates = pgTable("templates", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  pageLimit: integer("page_limit").notNull().default(2),
  marginsMm: jsonb("margins_mm").$type<{ top: number; right: number; bottom: number; left: number }>(),
  font: text("font"),
  accent: text("accent"),
  spacingMin: real("spacing_min"),
  active: boolean("active").notNull().default(true),
});

/** The job queue: one row per job. */
export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  pigeonFp: text("pigeon_fp").unique(),
  title: text("title").notNull(),
  org: text("org"),
  link: text("link"),
  adText: text("ad_text"),
  /** Where ad_text came from: loft (sent with the job), fetched (read from the job link), pasted or claude. */
  adSource: text("ad_source"),
  /** True when the job came without a usable description and reading the link failed too. */
  needsDescription: boolean("needs_description").notNull().default(false),
  /** Why the last read of the job link failed, in plain words (cleared on success). */
  adFetchNote: text("ad_fetch_note"),
  source: text("source").notNull().default("pasted"),
  pigeonFit: real("pigeon_fit"),
  status: jobStatus("status").notNull().default("queued"),
  /** Set when the owner deletes the job. The row stays as a tombstone so Loft can't add it again. */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Each tailored CV made for a job. Picks and rewrites point at ids in the master CV. */
export const tailoredCvs = pgTable("tailored_cvs", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobId: uuid("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  masterVersion: integer("master_version")
    .notNull()
    .references(() => masterCv.version),
  templateKey: text("template_key").references(() => templates.key),
  summary: text("summary"),
  picks: jsonb("picks"),
  rewrites: jsonb("rewrites"),
  pages: integer("pages"),
  trimLog: jsonb("trim_log"),
  pdfPath: text("pdf_path"),
  state: draftState("state").notNull().default("draft"),
  createdAt: createdAt(),
});

/** The cover letter for a job. */
export const coverLetters = pgTable("cover_letters", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobId: uuid("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  pdfPath: text("pdf_path"),
  state: draftState("state").notNull().default("draft"),
  createdAt: createdAt(),
});

/** Audit log: who did what, and to which job. */
export const events = pgTable("events", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  actor: eventActor("actor").notNull(),
  jobId: uuid("job_id").references(() => jobs.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  detail: jsonb("detail"),
});

/** Small key/value notes. */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value"),
});

/** The terms taken from each job ad. */
export const jobTerms = pgTable("job_terms", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  jobId: uuid("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  phrase: text("phrase").notNull(),
  skill: text("skill"),
  importance: termImportance("importance").notNull(),
  kind: text("kind"),
});

/** Spellings that mean the same skill, or a related one. */
export const skillAliases = pgTable(
  "skill_aliases",
  {
    skill: text("skill").notNull(),
    alias: text("alias").notNull(),
    relation: aliasRelation("relation").notNull().default("same"),
    approved: boolean("approved").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.skill, t.alias] })],
);

/** The ATS parse check and match score for each tailored CV. */
export const cvScores = pgTable("cv_scores", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  cvId: uuid("cv_id")
    .notNull()
    .references(() => tailoredCvs.id, { onDelete: "cascade" }),
  parseOk: boolean("parse_ok").notNull(),
  parseReport: jsonb("parse_report"),
  score: integer("score"),
  parts: jsonb("parts"),
  terms: jsonb("terms"),
  warnings: jsonb("warnings"),
  createdAt: createdAt(),
});

/**
 * Skills a job asked for that the master CV couldn't back when the CV was scored: one row per job
 * and skill, replaced each time that job is scored, so counts never double. Whether a gap is still
 * open is worked out when read, against the newest master CV.
 */
export const skillGaps = pgTable(
  "skill_gaps",
  {
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    /** Canonical skill (lower case) when known, else the ad's phrase in lower case. */
    skillKey: text("skill_key").notNull(),
    skill: text("skill").notNull(),
    phrases: jsonb("phrases").$type<string[]>().notNull(),
    importance: termImportance("importance").notNull(),
    /** gap: nothing backs it. related_only: only a related skill does. */
    evidence: text("evidence").notNull(),
    cvId: uuid("cv_id").references(() => tailoredCvs.id, { onDelete: "set null" }),
    masterVersion: integer("master_version"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.jobId, t.skillKey] })],
);

/**
 * OAuth for the MCP server (Phase 3). Claude registers itself as a client, the owner approves it
 * once on the consent page, and Claude then uses short-lived access tokens. Secrets, codes and
 * tokens are stored only as SHA-256 hashes.
 */
export const oauthClients = pgTable("oauth_clients", {
  id: text("id").primaryKey(),
  secretHash: text("secret_hash"),
  name: text("name"),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  createdAt: createdAt(),
});

export const oauthCodes = pgTable("oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  clientId: text("client_id")
    .notNull()
    .references(() => oauthClients.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  scope: text("scope"),
  resource: text("resource"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const oauthTokenKind = pgEnum("oauth_token_kind", ["access", "refresh"]);

export const oauthTokens = pgTable("oauth_tokens", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  tokenHash: text("token_hash").notNull().unique(),
  kind: oauthTokenKind("kind").notNull(),
  clientId: text("client_id")
    .notNull()
    .references(() => oauthClients.id, { onDelete: "cascade" }),
  scope: text("scope"),
  resource: text("resource"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: createdAt(),
});
