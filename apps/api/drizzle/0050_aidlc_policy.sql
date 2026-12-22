CREATE TABLE "aidlc_policy" (
	"version" integer PRIMARY KEY NOT NULL,
	"ci" integer NOT NULL,
	"rework" integer NOT NULL,
	"replan" integer NOT NULL,
	"light_max_files" integer NOT NULL,
	"light_max_lines" integer NOT NULL,
	"sla_hours" integer NOT NULL,
	"extra_areas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"agents_off" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "aidlc_policy_version" CHECK ("aidlc_policy"."version" >= 1),
	CONSTRAINT "aidlc_policy_ci" CHECK ("aidlc_policy"."ci" between 0 and 5),
	CONSTRAINT "aidlc_policy_rework" CHECK ("aidlc_policy"."rework" between 0 and 5),
	CONSTRAINT "aidlc_policy_replan" CHECK ("aidlc_policy"."replan" between 0 and 3),
	CONSTRAINT "aidlc_policy_light_files" CHECK ("aidlc_policy"."light_max_files" between 1 and 50),
	CONSTRAINT "aidlc_policy_light_lines" CHECK ("aidlc_policy"."light_max_lines" between 1 and 400),
	CONSTRAINT "aidlc_policy_sla" CHECK ("aidlc_policy"."sla_hours" between 1 and 720),
	CONSTRAINT "aidlc_policy_agents_off" CHECK ("aidlc_policy"."agents_off" <@ array['Architect', 'Designer', 'Security']::text[])
);
--> statement-breakpoint
-- A saved version never changes (a run keeps the version it was created under): an UPDATE raises.
create function aidlc_policy_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'aidlc_policy is append-only';
end $$;--> statement-breakpoint
create trigger aidlc_policy_append_only before update on aidlc_policy for each row execute function aidlc_policy_append_only();
