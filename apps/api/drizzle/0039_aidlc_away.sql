CREATE TABLE "aidlc_away" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"ended_early_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "aidlc_away_space_id_id_unique" UNIQUE("space_id","id"),
	CONSTRAINT "aidlc_away_period" CHECK ("aidlc_away"."ends_at" > "aidlc_away"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "aidlc_delegations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"space_id" uuid NOT NULL,
	"away_id" uuid NOT NULL,
	"role" text NOT NULL,
	"to_user_id" uuid NOT NULL,
	CONSTRAINT "aidlc_delegations_away_id_role_unique" UNIQUE("away_id","role"),
	CONSTRAINT "aidlc_delegations_role" CHECK ("aidlc_delegations"."role" in ('Requester', 'Owner', 'Approver', 'Admin', 'Observer'))
);
--> statement-breakpoint
ALTER TABLE "aidlc_away" ADD CONSTRAINT "aidlc_away_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_delegations" ADD CONSTRAINT "aidlc_delegations_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_delegations" ADD CONSTRAINT "aidlc_delegations_space_id_away_id_aidlc_away_space_id_id_fk" FOREIGN KEY ("space_id","away_id") REFERENCES "aidlc_away"("space_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "aidlc_away_user" ON "aidlc_away" USING btree ("space_id","user_id","ends_at");