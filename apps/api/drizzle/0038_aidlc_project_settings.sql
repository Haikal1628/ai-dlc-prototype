ALTER TABLE "aidlc_projects" ADD COLUMN "high_risk_paths" text[];--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "light_max_files" integer;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "light_max_lines" integer;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_light_max_files" CHECK ("aidlc_projects"."light_max_files" >= 1);--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_light_max_lines" CHECK ("aidlc_projects"."light_max_lines" >= 1);