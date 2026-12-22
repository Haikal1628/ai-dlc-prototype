ALTER TABLE "aidlc_projects" ADD COLUMN "agent_roles" text[];--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "step_turns" integer;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "step_minutes" integer;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "step_usd_cents" integer;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "run_limit_cents" integer;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_agent_roles" CHECK ("aidlc_projects"."agent_roles" <@ array['Architect', 'Designer', 'Security']::text[]);--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_step_limits" CHECK (coalesce("aidlc_projects"."step_turns", 1) > 0 and coalesce("aidlc_projects"."step_minutes", 1) > 0 and coalesce("aidlc_projects"."step_usd_cents", 1) > 0 and coalesce("aidlc_projects"."run_limit_cents", 1) > 0);