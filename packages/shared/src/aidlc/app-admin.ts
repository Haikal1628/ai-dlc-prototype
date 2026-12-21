/**
 * The app's Admin in AI-DLC (PRD 4.2: "Peran aplikasi, bukan peran project"; design's ruling on Q2 and Q4): a holder of
 * the global role Admin or Superadmin. Not the project's aidlc_admin space role. They receive escalations and turn the
 * organisation's kill switch.
 */
export const APP_ADMIN_ROLES: readonly string[] = ["Admin", "Superadmin"];
export const isAppAdmin = (roles: readonly string[]): boolean => roles.some((r) => APP_ADMIN_ROLES.includes(r));
