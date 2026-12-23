import type { AdminPersonDto } from "@starterkit/shared/contracts/aidlc-admin";
import type { UserRowDto } from "@starterkit/shared/contracts/users";
import { ADMIN_PEOPLE, type AdminPeopleFilters, type TableDef, type UserFilters, USERS } from "@/lib/shared/queries";

/**
 * People and access / Users (F-B3): one row per person. An app Admin reads the people list (their projects and roles);
 * anyone else with user.view reads the users list, which has no projects: `projects` is null there and the column goes.
 */
export type PersonRow = Pick<AdminPersonDto, "id" | "name" | "email" | "adminRole" | "isActive" | "lastLoginAt"> & {
  projects: AdminPersonDto["projects"] | null;
  /** Let create projects (the people list only; null in the users list, which doesn't say). */
  creator: boolean | null;
};

/** The table the viewer reads: the people list for an app Admin only; never for anyone else (it answers them 403). */
export function peopleTable(admin: true): TableDef<AdminPeopleFilters>;
export function peopleTable(admin: false): TableDef<UserFilters>;
export function peopleTable(admin: boolean): TableDef<AdminPeopleFilters> | TableDef<UserFilters> {
  return admin ? ADMIN_PEOPLE : USERS;
}

/** A users-list row as a person: Superadmin over Admin, as the people list says it. */
export function fromUserRow(u: UserRowDto): PersonRow {
  const adminRole = u.roles.includes("Superadmin") ? "Superadmin" : u.roles.includes("Admin") ? "Admin" : null;
  return { id: u.id, name: u.name, email: u.email, adminRole, isActive: u.isActive, lastLoginAt: u.lastLoginAt, projects: null, creator: null };
}

/** Projects shown before "N more": every project stays one press away, never cut without saying so. */
export const PROJECTS_SHOWN = 3;
export function projectLines<P>(projects: readonly P[], open: boolean): { shown: readonly P[]; more: number } {
  if (open || projects.length <= PROJECTS_SHOWN) return { shown: projects, more: 0 };
  return { shown: projects.slice(0, PROJECTS_SHOWN), more: projects.length - PROJECTS_SHOWN };
}

/** Whether search or a filter narrows the list (the empty state then says "No one matches"). */
export const narrowed = (values: Readonly<Record<string, string>>) => Object.values(values).some((v) => v !== "");
