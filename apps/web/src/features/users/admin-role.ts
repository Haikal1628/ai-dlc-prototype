/**
 * The product's user form (PRD decision 31) gives one app role, Admin. Turning it on or off keeps every other role the
 * person holds (Viewer, Maker and so on) as it was, in its order.
 */
export const ADMIN_ROLE = "Admin";
export function withAdmin(roles: readonly string[], on: boolean): string[] {
  const rest = roles.filter((r) => r !== ADMIN_ROLE);
  return on ? [...rest, ADMIN_ROLE] : rest;
}
