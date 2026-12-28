ALTER TABLE "aidlc_designs" ADD COLUMN "calls" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "aidlc_designs" ADD COLUMN "basis" text DEFAULT 'app' NOT NULL;--> statement-breakpoint
ALTER TABLE "aidlc_designs" ADD COLUMN "kept_version" text;--> statement-breakpoint
ALTER TABLE "aidlc_designs" ADD CONSTRAINT "aidlc_designs_basis" CHECK ("aidlc_designs"."basis" in ('app', 'design'));