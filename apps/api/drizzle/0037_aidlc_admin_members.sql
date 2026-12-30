-- PRD 4.3: the AI-DLC project Admin manages the project's members. Additive and data only (Alvien's OK, relayed by design,
-- 17 Dec 2026): the aidlc_admin space role gets member.manage; spaces/delegation.ts bounds it to the five aidlc_* roles.
INSERT INTO role_permissions (role_id, permission) SELECT id, 'member.manage' FROM roles WHERE key = 'aidlc_admin' ON CONFLICT DO NOTHING;
