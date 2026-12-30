CREATE TABLE "aidlc_org" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"killed_at" timestamp with time zone,
	"killed_by" uuid,
	"kill_reason" text,
	CONSTRAINT "aidlc_org_one_row" CHECK ("aidlc_org"."id")
);
