ALTER TABLE "aidlc_projects" ADD COLUMN "product_plan" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "aidlc_runs" ADD COLUMN "product" text;--> statement-breakpoint
ALTER TABLE "aidlc_runs" ADD COLUMN "product_request" text;--> statement-breakpoint
ALTER TABLE "aidlc_runs" ADD CONSTRAINT "aidlc_runs_product" CHECK ("aidlc_runs"."product" in ('idea', 'code'));--> statement-breakpoint
ALTER TABLE "aidlc_runs" ADD CONSTRAINT "aidlc_runs_product_request" CHECK ("aidlc_runs"."product" is null or "aidlc_runs"."product_request" is null);