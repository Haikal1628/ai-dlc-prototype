CREATE TABLE "aidlc_artifacts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"path" text NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aidlc_artifacts_run_id_path_sha256_unique" UNIQUE("run_id","path","sha256"),
	CONSTRAINT "aidlc_artifacts_sha256" CHECK ("aidlc_artifacts"."sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "aidlc_decisions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"gate" text NOT NULL,
	"choice" text NOT NULL,
	"person_id" uuid NOT NULL,
	"role" text NOT NULL,
	"bound_to" text,
	"reason" text DEFAULT '' NOT NULL,
	"via_escalation" boolean DEFAULT false NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aidlc_decisions_run_id_seq_unique" UNIQUE("run_id","seq"),
	CONSTRAINT "aidlc_decisions_gate" CHECK ("aidlc_decisions"."gate" in ('g1', 'g2', 'answer', 'parked', 'kill', 'path', 'review'))
);
--> statement-breakpoint
CREATE TABLE "aidlc_projects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"name" text NOT NULL,
	"repo_path" text NOT NULL,
	"high_risk_approvals" integer DEFAULT 2 NOT NULL,
	"sla_hours" integer DEFAULT 24 NOT NULL,
	"live" boolean DEFAULT false NOT NULL,
	"killed_at" timestamp with time zone,
	"killed_by" uuid,
	"kill_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aidlc_projects_space_id_unique" UNIQUE("space_id"),
	CONSTRAINT "aidlc_projects_space_id_id_unique" UNIQUE("space_id","id"),
	CONSTRAINT "aidlc_projects_high_risk_approvals" CHECK ("aidlc_projects"."high_risk_approvals" in (1, 2)),
	CONSTRAINT "aidlc_projects_sla_hours" CHECK ("aidlc_projects"."sla_hours" between 1 and 720)
);
--> statement-breakpoint
CREATE TABLE "aidlc_questions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"asked_by" text NOT NULL,
	"text" text NOT NULL,
	"options" jsonb NOT NULL,
	"answer" text,
	"answered_by" uuid,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "aidlc_run_events" (
	"space_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"event" jsonb NOT NULL,
	CONSTRAINT "aidlc_run_events_run_id_seq_pk" PRIMARY KEY("run_id","seq"),
	CONSTRAINT "aidlc_run_events_seq" CHECK ("aidlc_run_events"."seq" >= 1)
);
--> statement-breakpoint
CREATE TABLE "aidlc_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"title" text NOT NULL,
	"requester_id" uuid NOT NULL,
	"stage" text NOT NULL,
	"seq" integer DEFAULT 0 NOT NULL,
	"record" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aidlc_runs_project_id_number_unique" UNIQUE("project_id","number"),
	CONSTRAINT "aidlc_runs_space_id_id_unique" UNIQUE("space_id","id")
);
--> statement-breakpoint
ALTER TABLE "aidlc_artifacts" ADD CONSTRAINT "aidlc_artifacts_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_artifacts" ADD CONSTRAINT "aidlc_artifacts_space_id_run_id_aidlc_runs_space_id_id_fk" FOREIGN KEY ("space_id","run_id") REFERENCES "aidlc_runs"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_decisions" ADD CONSTRAINT "aidlc_decisions_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_decisions" ADD CONSTRAINT "aidlc_decisions_space_id_run_id_aidlc_runs_space_id_id_fk" FOREIGN KEY ("space_id","run_id") REFERENCES "aidlc_runs"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_questions" ADD CONSTRAINT "aidlc_questions_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_questions" ADD CONSTRAINT "aidlc_questions_space_id_run_id_aidlc_runs_space_id_id_fk" FOREIGN KEY ("space_id","run_id") REFERENCES "aidlc_runs"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_run_events" ADD CONSTRAINT "aidlc_run_events_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_run_events" ADD CONSTRAINT "aidlc_run_events_space_id_run_id_aidlc_runs_space_id_id_fk" FOREIGN KEY ("space_id","run_id") REFERENCES "aidlc_runs"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_runs" ADD CONSTRAINT "aidlc_runs_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_runs" ADD CONSTRAINT "aidlc_runs_space_id_project_id_aidlc_projects_space_id_id_fk" FOREIGN KEY ("space_id","project_id") REFERENCES "aidlc_projects"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "aidlc_decisions_person" ON "aidlc_decisions" USING btree ("space_id","person_id","decided_at");--> statement-breakpoint
CREATE INDEX "aidlc_questions_open" ON "aidlc_questions" USING btree ("space_id","run_id") WHERE "aidlc_questions"."answer" is null;--> statement-breakpoint
CREATE INDEX "aidlc_runs_space_stage" ON "aidlc_runs" USING btree ("space_id","stage","updated_at");--> statement-breakpoint
SELECT enable_space_rls('aidlc_projects');
--> statement-breakpoint
SELECT enable_space_rls('aidlc_runs');
--> statement-breakpoint
SELECT enable_space_rls('aidlc_run_events');
--> statement-breakpoint
SELECT enable_space_rls('aidlc_decisions');
--> statement-breakpoint
SELECT enable_space_rls('aidlc_questions');
--> statement-breakpoint
SELECT enable_space_rls('aidlc_artifacts');
--> statement-breakpoint
-- A run's events are append-only (PRD §12, E5.2): no row changes once written; a space's deletion still cascades.
create function aidlc_events_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'aidlc run events are append-only';
end $$;
--> statement-breakpoint
create trigger aidlc_run_events_append_only before update on aidlc_run_events for each row execute function aidlc_events_append_only();
