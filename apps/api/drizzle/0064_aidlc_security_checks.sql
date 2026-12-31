CREATE TABLE "aidlc_security_activity" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid,
	"check_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"step" text NOT NULL,
	"what" jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aidlc_security_activity_seq" UNIQUE("check_id","seq")
);
--> statement-breakpoint
CREATE TABLE "aidlc_security_checks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid,
	"project_id" uuid,
	"kind" text NOT NULL,
	"location" text,
	"sign_in" boolean DEFAULT false NOT NULL,
	"name" text NOT NULL,
	"language" text NOT NULL,
	"kinds" text[] NOT NULL,
	"started_by" uuid,
	"state" text DEFAULT 'pending' NOT NULL,
	"failure" text,
	"steps" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"report" jsonb,
	"counts" jsonb,
	"unchecked" integer,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"cost_lower_bound" boolean DEFAULT false NOT NULL,
	"ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "aidlc_security_checks_target" CHECK (("aidlc_security_checks"."space_id" is null) = ("aidlc_security_checks"."project_id" is null) and ("aidlc_security_checks"."project_id" is null) = ("aidlc_security_checks"."location" is not null) and "aidlc_security_checks"."kind" in ('project', 'github', 'folder') and ("aidlc_security_checks"."kind" = 'project') = ("aidlc_security_checks"."project_id" is not null)),
	CONSTRAINT "aidlc_security_checks_state" CHECK ("aidlc_security_checks"."state" in ('pending', 'running', 'done', 'failed')),
	CONSTRAINT "aidlc_security_checks_end" CHECK (("aidlc_security_checks"."failure" is not null) = ("aidlc_security_checks"."state" = 'failed') and ("aidlc_security_checks"."report" is not null) = ("aidlc_security_checks"."state" = 'done') and ("aidlc_security_checks"."finished_at" is not null) = ("aidlc_security_checks"."state" in ('done', 'failed')) and ("aidlc_security_checks"."counts" is null) = ("aidlc_security_checks"."report" is null) and ("aidlc_security_checks"."unchecked" is null) = ("aidlc_security_checks"."report" is null)),
	CONSTRAINT "aidlc_security_checks_kinds" CHECK ("aidlc_security_checks"."kinds" <@ array['code', 'secret', 'library']::text[] and cardinality("aidlc_security_checks"."kinds") between 1 and 3),
	CONSTRAINT "aidlc_security_checks_language" CHECK ("aidlc_security_checks"."language" in ('id', 'en')),
	CONSTRAINT "aidlc_security_checks_spent" CHECK ("aidlc_security_checks"."cost_usd" >= 0 and "aidlc_security_checks"."ms" >= 0)
);
--> statement-breakpoint
CREATE TABLE "aidlc_security_fixes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"check_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"findings" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aidlc_security_fixes_run" UNIQUE("run_id"),
	CONSTRAINT "aidlc_security_fixes_findings" CHECK (cardinality("aidlc_security_fixes"."findings") between 1 and 50)
);
--> statement-breakpoint
ALTER TABLE "aidlc_security_activity" ADD CONSTRAINT "aidlc_security_activity_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_security_activity" ADD CONSTRAINT "aidlc_security_activity_check_id_aidlc_security_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "aidlc_security_checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_security_checks" ADD CONSTRAINT "aidlc_security_checks_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_security_checks" ADD CONSTRAINT "aidlc_security_checks_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_security_checks" ADD CONSTRAINT "aidlc_security_checks_project_fkey" FOREIGN KEY ("space_id","project_id") REFERENCES "aidlc_projects"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_security_fixes" ADD CONSTRAINT "aidlc_security_fixes_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_security_fixes" ADD CONSTRAINT "aidlc_security_fixes_check_id_aidlc_security_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "aidlc_security_checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_security_fixes" ADD CONSTRAINT "aidlc_security_fixes_run_fkey" FOREIGN KEY ("space_id","run_id") REFERENCES "aidlc_runs"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "aidlc_security_activity_at" ON "aidlc_security_activity" USING btree ("at");--> statement-breakpoint
CREATE UNIQUE INDEX "aidlc_security_checks_project_going" ON "aidlc_security_checks" USING btree ("project_id") WHERE "aidlc_security_checks"."state" in ('pending', 'running');--> statement-breakpoint
CREATE UNIQUE INDEX "aidlc_security_checks_location_going" ON "aidlc_security_checks" USING btree ("started_by","location") WHERE "aidlc_security_checks"."state" in ('pending', 'running') and "aidlc_security_checks"."project_id" is null;--> statement-breakpoint
CREATE INDEX "aidlc_security_checks_space" ON "aidlc_security_checks" USING btree ("space_id","created_at");--> statement-breakpoint
CREATE INDEX "aidlc_security_checks_started" ON "aidlc_security_checks" USING btree ("started_by","created_at");--> statement-breakpoint
CREATE INDEX "aidlc_security_fixes_check" ON "aidlc_security_fixes" USING btree ("check_id","created_at");--> statement-breakpoint
CREATE INDEX "aidlc_security_fixes_space" ON "aidlc_security_fixes" USING btree ("space_id");--> statement-breakpoint
SELECT enable_space_rls('aidlc_security_fixes');--> statement-breakpoint
-- A check without a project belongs to no space (space_id null): the app reads it for who started it and the app's Admins only.
alter table aidlc_security_checks enable row level security;--> statement-breakpoint
alter table aidlc_security_checks force row level security;--> statement-breakpoint
create policy aidlc_security_checks_space_or_global on aidlc_security_checks using (space_or_global(space_id)) with check (space_or_global(space_id));--> statement-breakpoint
alter table aidlc_security_activity enable row level security;--> statement-breakpoint
alter table aidlc_security_activity force row level security;--> statement-breakpoint
create policy aidlc_security_activity_space_or_global on aidlc_security_activity using (space_or_global(space_id)) with check (space_or_global(space_id));
