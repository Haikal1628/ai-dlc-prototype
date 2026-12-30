import type { SpacePermission } from "../permissions";

/**
 * The app's Admin in AI-DLC (PRD 4.2: "Peran aplikasi, bukan peran project"; design's ruling on Q2 and Q4): a holder of
 * the global role Admin or Superadmin, never a project role (Q17). They receive escalations and turn the organisation's
 * kill switch. Deciding in a project is the global role Admin only (apps/api aidlc/app-admin.ts, FR-UI-03).
 */
/** The global role that is the app's Admin, by name: rbac keeps the name on it and off every other role (Q17). */
export const APP_ADMIN_ROLE = "Admin";
export const APP_ADMIN_ROLES: readonly string[] = [APP_ADMIN_ROLE, "Superadmin"];
export const isAppAdmin = (roles: readonly string[]): boolean => roles.some((r) => APP_ADMIN_ROLES.includes(r));
/**
 * What the global role Admin holds, and only that, in every space that holds an AI-DLC project (Q17; the API's guard grant,
 * apps/api aidlc/app-admin.ts). A Superadmin without the role Admin gets none of it: they decide through a project role.
 */
export const APP_ADMIN_CAPS: readonly SpacePermission[] = ["aidlc.view", "aidlc.manage", "aidlc.kill", "aidlc.parts", "aidlc.members"];
