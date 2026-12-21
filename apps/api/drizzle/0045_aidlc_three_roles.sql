CREATE TABLE "aidlc_member_flags" (
	"space_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"can_request" boolean DEFAULT true NOT NULL,
	"can_approve_own" boolean DEFAULT true NOT NULL,
	CONSTRAINT "aidlc_member_flags_pkey" PRIMARY KEY("space_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "aidlc_delegations" DROP CONSTRAINT "aidlc_delegations_role";--> statement-breakpoint
ALTER TABLE "aidlc_member_flags" ADD CONSTRAINT "aidlc_member_flags_space_id_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "aidlc_member_flags" ADD CONSTRAINT "aidlc_member_flags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Q17 (PRD 4.3, 1.18; Alvien's OK relayed by design, 21 Dec 2026): a project's people are its Product Owners and
-- Members; the app's Admin is the global role Admin, never a project row. The five old space roles map onto the two:
-- requester and approver become Member with both permissions on (no flags row), observer becomes Member with both off;
-- project admin becomes Product Owner, except an active app Admin, who keeps a Product Owner row only where the space
-- would otherwise have none. The flags are written before row level security is forced (the owner too).
-- An approval workflow whose groups name an old role would lose its approvers when the role goes: refuse instead.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM workflow_versions WHERE spec::text ~ 'aidlc_(requester|approver|observer|admin)')
    OR EXISTS (SELECT 1 FROM approval_requests WHERE chain::text ~ 'aidlc_(requester|approver|observer|admin)') THEN
    RAISE EXCEPTION 'an approval workflow names an old AI-DLC role: point it at aidlc_owner or aidlc_member first';
  END IF;
END $$;
--> statement-breakpoint
-- Only a role with the same key is taken as already there; another role already named "AI-DLC member" fails the
-- migration (roles_name_key) instead of leaving the old Members with no role to move to.
INSERT INTO roles (id, key, name)
  SELECT gen_random_uuid(), 'aidlc_member', 'AI-DLC member' WHERE EXISTS (SELECT 1 FROM roles WHERE key = 'aidlc_owner')
  ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint
INSERT INTO role_permissions (role_id, permission)
  SELECT r.id, p.name FROM roles r JOIN permissions p ON p.name = 'aidlc.view' WHERE r.key = 'aidlc_member'
  ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO role_permissions (role_id, permission)
  SELECT r.id, p.name FROM roles r JOIN permissions p ON p.name IN ('aidlc.manage', 'member.manage') WHERE r.key = 'aidlc_owner'
  ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO aidlc_member_flags (space_id, user_id, can_request, can_approve_own)
  SELECT space_id, user_id, false, false FROM space_members
  WHERE role IN ('aidlc_requester', 'aidlc_approver', 'aidlc_observer')
  GROUP BY space_id, user_id
  HAVING bool_and(role = 'aidlc_observer');
--> statement-breakpoint
SELECT enable_space_rls('aidlc_member_flags');
--> statement-breakpoint
INSERT INTO space_members (space_id, user_id, role)
  SELECT DISTINCT space_id, user_id, 'aidlc_member' FROM space_members
  WHERE role IN ('aidlc_requester', 'aidlc_approver', 'aidlc_observer') AND EXISTS (SELECT 1 FROM roles WHERE key = 'aidlc_member')
  ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Project admins who are not app Admins become Product Owners.
INSERT INTO space_members (space_id, user_id, role)
  SELECT m.space_id, m.user_id, 'aidlc_owner' FROM space_members m
  WHERE m.role = 'aidlc_admin' AND NOT EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles g ON g.id = ur.role_id JOIN users u ON u.id = ur.user_id
    WHERE ur.user_id = m.user_id AND g.name = 'Admin' AND u.is_active)
  ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- An app Admin who was a project admin keeps a Product Owner row only where the space has no Product Owner yet: one
-- per such space (the lowest user id), since one is enough.
INSERT INTO space_members (space_id, user_id, role)
  SELECT DISTINCT ON (m.space_id) m.space_id, m.user_id, 'aidlc_owner' FROM space_members m
  WHERE m.role = 'aidlc_admin' AND NOT EXISTS (SELECT 1 FROM space_members o WHERE o.space_id = m.space_id AND o.role = 'aidlc_owner')
  ORDER BY m.space_id, m.user_id
  ON CONFLICT DO NOTHING;
--> statement-breakpoint
DELETE FROM space_members WHERE role IN ('aidlc_requester', 'aidlc_approver', 'aidlc_observer', 'aidlc_admin')
  AND EXISTS (SELECT 1 FROM roles WHERE key = 'aidlc_member');
--> statement-breakpoint
DELETE FROM roles WHERE key IN ('aidlc_requester', 'aidlc_approver', 'aidlc_observer', 'aidlc_admin')
  AND EXISTS (SELECT 1 FROM roles WHERE key = 'aidlc_member');
--> statement-breakpoint
-- Away periods lend the two new roles: an old project admin's lent role becomes Owner, the other three Member; two
-- rows of one away period that land on the same role keep the first. aidlc_delegations is space data under forced row
-- level security, so this transaction sees every space for these statements (local to the transaction).
SELECT set_config('app.space_ids', coalesce((SELECT string_agg(id::text, ',') FROM spaces), ''), true);
--> statement-breakpoint
DELETE FROM aidlc_delegations a USING aidlc_delegations b
  WHERE a.away_id = b.away_id AND a.id > b.id
    AND (CASE WHEN a.role IN ('Owner', 'Admin') THEN 'Owner' ELSE 'Member' END) = (CASE WHEN b.role IN ('Owner', 'Admin') THEN 'Owner' ELSE 'Member' END);
--> statement-breakpoint
UPDATE aidlc_delegations SET role = CASE WHEN role IN ('Owner', 'Admin') THEN 'Owner' ELSE 'Member' END;
--> statement-breakpoint
-- A lent role whose lender no longer holds it would lend nothing (an app Admin's old "Admin" in a space that kept
-- another Product Owner): the row goes rather than stay as a delegation that silently does nothing.
DELETE FROM aidlc_delegations d USING aidlc_away a
  WHERE a.id = d.away_id AND a.space_id = d.space_id AND NOT EXISTS (
    SELECT 1 FROM space_members m WHERE m.space_id = a.space_id AND m.user_id = a.user_id
      AND m.role = CASE d.role WHEN 'Owner' THEN 'aidlc_owner' ELSE 'aidlc_member' END);
--> statement-breakpoint
ALTER TABLE "aidlc_delegations" ADD CONSTRAINT "aidlc_delegations_role" CHECK ("aidlc_delegations"."role" in ('Owner', 'Member'));
