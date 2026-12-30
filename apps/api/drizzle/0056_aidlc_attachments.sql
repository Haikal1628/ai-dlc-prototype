CREATE TABLE "aidlc_attachments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"run_id" uuid,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attached_at" timestamp with time zone,
	CONSTRAINT "aidlc_attachments_kind" CHECK ("aidlc_attachments"."kind" in ('pdf', 'docx', 'md', 'png', 'jpeg', 'gif', 'webp')),
	CONSTRAINT "aidlc_attachments_size" CHECK ("aidlc_attachments"."size" between 1 and 10485760),
	CONSTRAINT "aidlc_attachments_sha256" CHECK ("aidlc_attachments"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "aidlc_attachments_name" CHECK (length("aidlc_attachments"."name") between 1 and 120)
);
--> statement-breakpoint
ALTER TABLE "aidlc_attachments" ADD CONSTRAINT "aidlc_attachments_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_attachments" ADD CONSTRAINT "aidlc_attachments_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_attachments" ADD CONSTRAINT "aidlc_attachments_space_id_run_id_aidlc_runs_space_id_id_fk" FOREIGN KEY ("space_id","run_id") REFERENCES "aidlc_runs"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "aidlc_attachments_staged" ON "aidlc_attachments" USING btree ("uploaded_by","created_at");--> statement-breakpoint
CREATE INDEX "aidlc_attachments_run" ON "aidlc_attachments" USING btree ("space_id","run_id");--> statement-breakpoint
SELECT enable_space_rls('aidlc_attachments');
