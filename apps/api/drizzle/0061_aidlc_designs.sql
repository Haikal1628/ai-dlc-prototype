CREATE TABLE "aidlc_design_pictures" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"design_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"key" text NOT NULL,
	"sha256" text NOT NULL,
	"size" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	CONSTRAINT "aidlc_design_pictures_key" UNIQUE("design_id","key"),
	CONSTRAINT "aidlc_design_pictures_position" UNIQUE("design_id","position"),
	CONSTRAINT "aidlc_design_pictures_count" CHECK ("aidlc_design_pictures"."position" >= 0 and "aidlc_design_pictures"."position" < 202),
	CONSTRAINT "aidlc_design_pictures_key_shape" CHECK ("aidlc_design_pictures"."key" ~ '^(design-system/(light|dark)|(?!design-system/)[a-z0-9][a-z0-9-]{0,39}/(data|loading|empty|error|stale)-(light|dark))$'),
	CONSTRAINT "aidlc_design_pictures_sha256" CHECK ("aidlc_design_pictures"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "aidlc_design_pictures_size" CHECK ("aidlc_design_pictures"."size" between 1 and 10485760),
	CONSTRAINT "aidlc_design_pictures_sides" CHECK ("aidlc_design_pictures"."width" between 1 and 20000 and "aidlc_design_pictures"."height" between 1 and 20000)
);
--> statement-breakpoint
CREATE TABLE "aidlc_designs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"run_id" uuid,
	"state" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"version" text,
	"screens" jsonb NOT NULL,
	"not_in_code" text[],
	"checked" jsonb,
	"frames" jsonb,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"calls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"basis" text DEFAULT 'app' NOT NULL,
	"round" integer DEFAULT 0 NOT NULL,
	"kept_version" text,
	"commit" text,
	"cost_lower_bound" boolean DEFAULT false NOT NULL,
	"ms" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"requested_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "aidlc_designs_space_id_id_unique" UNIQUE("space_id","id"),
	CONSTRAINT "aidlc_designs_version" UNIQUE("project_id","version"),
	CONSTRAINT "aidlc_designs_state" CHECK ("aidlc_designs"."state" in ('pending', 'running', 'failed', 'done', 'skipped')),
	CONSTRAINT "aidlc_designs_reason" CHECK (case "aidlc_designs"."state" when 'failed' then "aidlc_designs"."reason" is not null when 'skipped' then "aidlc_designs"."reason" is null or "aidlc_designs"."reason" = 'off' else "aidlc_designs"."reason" is null end and "aidlc_designs"."reason" ~ '^[A-Za-z]{1,40}$'),
	CONSTRAINT "aidlc_designs_version_shape" CHECK (("aidlc_designs"."version" is not null) = ("aidlc_designs"."state" = 'done') and "aidlc_designs"."version" ~ '^[0-9]{1,5}[.][0-9]{1,5}[.][0-9]{1,5}$'),
	CONSTRAINT "aidlc_designs_screens" CHECK (case when jsonb_typeof("aidlc_designs"."screens") = 'array' then jsonb_array_length("aidlc_designs"."screens") between ("aidlc_designs"."state" = 'done')::int and 20 else false end),
	CONSTRAINT "aidlc_designs_times" CHECK (("aidlc_designs"."finished_at" is not null) = ("aidlc_designs"."state" in ('failed', 'done', 'skipped')) and ("aidlc_designs"."started_at" is not null or "aidlc_designs"."state" in ('pending', 'failed'))),
	CONSTRAINT "aidlc_designs_basis" CHECK ("aidlc_designs"."basis" in ('app', 'design')),
	CONSTRAINT "aidlc_designs_spent" CHECK ("aidlc_designs"."cost_usd" >= 0 and "aidlc_designs"."ms" >= 0 and "aidlc_designs"."attempts" >= 0 and ("aidlc_designs"."round" > 0) = ("aidlc_designs"."basis" = 'design'))
);
--> statement-breakpoint
ALTER TABLE "aidlc_decisions" ADD COLUMN "design_id" uuid;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "figma" text DEFAULT 'unasked' NOT NULL;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "figma_file_key" text;--> statement-breakpoint
ALTER TABLE "aidlc_runs" ADD COLUMN "figma" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "aidlc_design_pictures" ADD CONSTRAINT "aidlc_design_pictures_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_design_pictures" ADD CONSTRAINT "aidlc_design_pictures_design_fkey" FOREIGN KEY ("space_id","design_id") REFERENCES "aidlc_designs"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_designs" ADD CONSTRAINT "aidlc_designs_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_designs" ADD CONSTRAINT "aidlc_designs_project_fkey" FOREIGN KEY ("space_id","project_id") REFERENCES "aidlc_projects"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_designs" ADD CONSTRAINT "aidlc_designs_run_fkey" FOREIGN KEY ("space_id","run_id") REFERENCES "aidlc_runs"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "aidlc_designs_running" ON "aidlc_designs" USING btree ("project_id") WHERE "aidlc_designs"."state" = 'running';--> statement-breakpoint
CREATE INDEX "aidlc_designs_project" ON "aidlc_designs" USING btree ("space_id","project_id","created_at");--> statement-breakpoint
CREATE INDEX "aidlc_designs_run" ON "aidlc_designs" USING btree ("space_id","run_id");--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_figma_file_key_unique" UNIQUE("figma_file_key");--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_figma" CHECK ("aidlc_projects"."figma" in ('on', 'off', 'unasked'));--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_figma_file_key" CHECK ("aidlc_projects"."figma_file_key" ~ '^[0-9A-Za-z]{22,128}$');--> statement-breakpoint
SELECT enable_space_rls('aidlc_designs');--> statement-breakpoint
SELECT enable_space_rls('aidlc_design_pictures');--> statement-breakpoint
-- A design that is done never changes, so a plan's approval can name the design it was given for: drawing again makes a
-- new row. A stored picture never changes at all, and none is added once its design is done.
CREATE FUNCTION aidlc_designs_done_stays() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'a finished aidlc design never changes';
END $$;--> statement-breakpoint
CREATE TRIGGER aidlc_designs_done_stays BEFORE UPDATE ON aidlc_designs FOR EACH ROW WHEN (old.state = 'done') EXECUTE FUNCTION aidlc_designs_done_stays();--> statement-breakpoint
CREATE FUNCTION aidlc_design_pictures_stay() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR EXISTS (SELECT 1 FROM aidlc_designs d WHERE d.id = new.design_id AND d.state = 'done') THEN
    RAISE EXCEPTION 'a finished aidlc design never changes';
  END IF;
  RETURN new;
END $$;--> statement-breakpoint
CREATE TRIGGER aidlc_design_pictures_stay BEFORE INSERT OR UPDATE ON aidlc_design_pictures FOR EACH ROW EXECUTE FUNCTION aidlc_design_pictures_stay();
