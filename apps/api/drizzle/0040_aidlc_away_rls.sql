-- PRD 4.4 away and delegation (0039): both are space tables, so row level security is forced with the one space_visible policy.
SELECT enable_space_rls('aidlc_away');
--> statement-breakpoint
SELECT enable_space_rls('aidlc_delegations');
