-- PRD 0.84 (design ruling, 18 Dec 2026): the kill switch row in the sidebar. A Product Owner stops and turns on AI in
-- their own project without settings rights, so the kill switch gets its own space permission, aidlc.kill, carried by
-- the AI-DLC product owner and project admin roles. Additive and data only; the seed keeps the catalog in its order.
INSERT INTO permissions (name, position) SELECT 'aidlc.kill', coalesce(max(position), 0) + 1 FROM permissions ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO role_permissions (role_id, permission) SELECT id, 'aidlc.kill' FROM roles WHERE key IN ('aidlc_owner', 'aidlc_admin') ON CONFLICT DO NOTHING;
