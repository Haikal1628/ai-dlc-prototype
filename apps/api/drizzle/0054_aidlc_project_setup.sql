ALTER TABLE "aidlc_projects" ADD COLUMN "setup" text DEFAULT 'ready' NOT NULL;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "setup_error" text;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "setup_source" jsonb;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_setup" CHECK ("aidlc_projects"."setup" in ('ready', 'pending', 'failed'));