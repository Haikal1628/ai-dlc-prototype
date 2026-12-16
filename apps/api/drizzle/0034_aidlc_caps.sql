ALTER TABLE "aidlc_projects" ADD COLUMN "run_cap_cents" integer;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "day_cap_cents" integer;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_run_cap" CHECK ("aidlc_projects"."run_cap_cents" between 10 and 5000);--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_day_cap" CHECK ("aidlc_projects"."day_cap_cents" between 10 and 50000);