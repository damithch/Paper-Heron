CREATE TABLE "skill_gaps" (
	"job_id" uuid NOT NULL,
	"skill_key" text NOT NULL,
	"skill" text NOT NULL,
	"phrases" jsonb NOT NULL,
	"importance" "term_importance" NOT NULL,
	"evidence" text NOT NULL,
	"cv_id" uuid,
	"master_version" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skill_gaps_job_id_skill_key_pk" PRIMARY KEY("job_id","skill_key")
);
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "ad_source" text;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "needs_description" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "ad_fetch_note" text;--> statement-breakpoint
ALTER TABLE "skill_gaps" ADD CONSTRAINT "skill_gaps_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_gaps" ADD CONSTRAINT "skill_gaps_cv_id_tailored_cvs_id_fk" FOREIGN KEY ("cv_id") REFERENCES "public"."tailored_cvs"("id") ON DELETE set null ON UPDATE no action;