CREATE TYPE "public"."alias_relation" AS ENUM('same', 'related');--> statement-breakpoint
CREATE TYPE "public"."draft_state" AS ENUM('draft', 'ready', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."event_actor" AS ENUM('claude', 'owner', 'check', 'system');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('queued', 'working', 'ready', 'approved', 'skipped', 'failed');--> statement-breakpoint
CREATE TYPE "public"."term_importance" AS ENUM('must', 'nice');--> statement-breakpoint
CREATE TABLE "cover_letters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"body" text NOT NULL,
	"pdf_path" text,
	"state" "draft_state" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cv_scores" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "cv_scores_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"cv_id" uuid NOT NULL,
	"parse_ok" boolean NOT NULL,
	"parse_report" jsonb,
	"score" integer,
	"parts" jsonb,
	"terms" jsonb,
	"warnings" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" "event_actor" NOT NULL,
	"job_id" uuid,
	"action" text NOT NULL,
	"detail" jsonb
);
--> statement-breakpoint
CREATE TABLE "job_terms" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "job_terms_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"job_id" uuid NOT NULL,
	"phrase" text NOT NULL,
	"skill" text,
	"importance" "term_importance" NOT NULL,
	"kind" text
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pigeon_fp" text,
	"title" text NOT NULL,
	"org" text,
	"link" text,
	"ad_text" text,
	"source" text DEFAULT 'pasted' NOT NULL,
	"pigeon_fit" real,
	"status" "job_status" DEFAULT 'queued' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jobs_pigeon_fp_unique" UNIQUE("pigeon_fp")
);
--> statement-breakpoint
CREATE TABLE "master_cv" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "master_cv_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"version" integer NOT NULL,
	"doc" jsonb NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "master_cv_version_unique" UNIQUE("version")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb
);
--> statement-breakpoint
CREATE TABLE "skill_aliases" (
	"skill" text NOT NULL,
	"alias" text NOT NULL,
	"relation" "alias_relation" DEFAULT 'same' NOT NULL,
	"approved" boolean DEFAULT false NOT NULL,
	CONSTRAINT "skill_aliases_skill_alias_pk" PRIMARY KEY("skill","alias")
);
--> statement-breakpoint
CREATE TABLE "tailored_cvs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"master_version" integer NOT NULL,
	"template_key" text,
	"summary" text,
	"picks" jsonb,
	"rewrites" jsonb,
	"pages" integer,
	"trim_log" jsonb,
	"pdf_path" text,
	"state" "draft_state" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "templates" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"page_limit" integer DEFAULT 2 NOT NULL,
	"margins_mm" jsonb,
	"font" text,
	"accent" text,
	"spacing_min" real,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cover_letters" ADD CONSTRAINT "cover_letters_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cv_scores" ADD CONSTRAINT "cv_scores_cv_id_tailored_cvs_id_fk" FOREIGN KEY ("cv_id") REFERENCES "public"."tailored_cvs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_terms" ADD CONSTRAINT "job_terms_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tailored_cvs" ADD CONSTRAINT "tailored_cvs_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tailored_cvs" ADD CONSTRAINT "tailored_cvs_master_version_master_cv_version_fk" FOREIGN KEY ("master_version") REFERENCES "public"."master_cv"("version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tailored_cvs" ADD CONSTRAINT "tailored_cvs_template_key_templates_key_fk" FOREIGN KEY ("template_key") REFERENCES "public"."templates"("key") ON DELETE no action ON UPDATE no action;