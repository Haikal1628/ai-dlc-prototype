/**
 * The product's user form (PRD decision 31) gives one app role, Admin. Turning it on or off keeps every other role the
 * person holds (Viewer, Maker and so on) as it was, in its order.
 */
export const ADMIN_ROLE = "Admin";
export function withAdmin(roles: readonly string[], on: boolean): string[] {
  const rest = roles.filter((r) => r !== ADMIN_ROLE);
  return on ? [...rest, ADMIN_ROLE] : rest;
}

/**
 * Whether the actor may give or take Admin: an Admin or a Superadmin holds every permission Admin carries, anyone else
 * may not (no escalation; the server checks the permissions themselves and has the last word).
 */
export const mayGiveAdmin = (actorRoles: readonly string[]) => actorRoles.includes(ADMIN_ROLE) || actorRoles.includes("Superadmin");
