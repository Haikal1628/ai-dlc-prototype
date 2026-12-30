CREATE TABLE "aidlc_activity" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"actor" text NOT NULL,
	"block" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aidlc_activity_run_seq" UNIQUE("run_id","seq")
);
--> statement-breakpoint
ALTER TABLE "aidlc_activity" ADD CONSTRAINT "aidlc_activity_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_activity" ADD CONSTRAINT "aidlc_activity_space_id_run_id_aidlc_runs_space_id_id_fk" FOREIGN KEY ("space_id","run_id") REFERENCES "aidlc_runs"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "aidlc_activity_space_run" ON "aidlc_activity" USING btree ("space_id","run_id","seq");--> statement-breakpoint
CREATE INDEX "aidlc_activity_at" ON "aidlc_activity" USING btree ("at");--> statement-breakpoint
SELECT enable_space_rls('aidlc_activity');