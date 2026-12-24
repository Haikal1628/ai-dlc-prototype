-- A saved version is never removed either: a run names the version it was created under ("org-<n>") for its whole life,
-- and a missing row would leave it with no rules. A DELETE raises; the app role holds no TRUNCATE (tests truncate as owner).
create function aidlc_policy_no_delete() returns trigger language plpgsql as $$
begin
  raise exception 'aidlc_policy is append-only';
end $$;--> statement-breakpoint
create trigger aidlc_policy_no_delete before delete on aidlc_policy for each row execute function aidlc_policy_no_delete();
