CREATE TABLE "aidlc_deploy_keys" (
	"space_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"value_enc" text NOT NULL,
	"set_by" uuid NOT NULL,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aidlc_deploy_keys_pkey" PRIMARY KEY("project_id","name"),
	CONSTRAINT "aidlc_deploy_keys_name" CHECK ("aidlc_deploy_keys"."name" ~ '^[A-Z_][A-Z0-9_]{0,63}$')
);
--> statement-breakpoint
ALTER TABLE "aidlc_deploy_keys" ADD CONSTRAINT "aidlc_deploy_keys_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_deploy_keys" ADD CONSTRAINT "aidlc_deploy_keys_project_fkey" FOREIGN KEY ("space_id","project_id") REFERENCES "aidlc_projects"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- A space table: row level security forced with the one space_visible policy.
SELECT enable_space_rls('aidlc_deploy_keys');
