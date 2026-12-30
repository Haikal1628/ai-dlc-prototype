CREATE TABLE "aidlc_parts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"sentence" text NOT NULL,
	"paths" text[] NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aidlc_parts_space_id_id_unique" UNIQUE("space_id","id"),
	CONSTRAINT "aidlc_parts_key" UNIQUE("project_id","key"),
	CONSTRAINT "aidlc_parts_key_shape" CHECK ("aidlc_parts"."key" ~ '^[a-z0-9-]+$')
);
--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "parts_suggests" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "parts_write" text DEFAULT 'idle' NOT NULL;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "parts_write_error" text;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "parts_write_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD COLUMN "parts_commit" text;--> statement-breakpoint
ALTER TABLE "aidlc_runs" ADD COLUMN "area" text;--> statement-breakpoint
ALTER TABLE "aidlc_parts" ADD CONSTRAINT "aidlc_parts_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_parts" ADD CONSTRAINT "aidlc_parts_project_fkey" FOREIGN KEY ("space_id","project_id") REFERENCES "aidlc_projects"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_parts_write" CHECK ("aidlc_projects"."parts_write" in ('idle', 'pending', 'failed', 'written'));--> statement-breakpoint
ALTER TABLE "aidlc_projects" ADD CONSTRAINT "aidlc_projects_parts_suggests" CHECK ("aidlc_projects"."parts_suggests" between 0 and 5);--> statement-breakpoint
-- A space table: row level security forced with the one space_visible policy.
SELECT enable_space_rls('aidlc_parts');
--> statement-breakpoint
-- PRD 0.85: only the project's Product Owner and Admin change its parts (aidlc.parts); members see the cards.
INSERT INTO permissions (name, position) SELECT 'aidlc.parts', coalesce(max(position), 0) + 1 FROM permissions ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO role_permissions (role_id, permission) SELECT id, 'aidlc.parts' FROM roles WHERE key IN ('aidlc_owner', 'aidlc_admin') ON CONFLICT DO NOTHING;
