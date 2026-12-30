/**
 * What every page needs of Help before it opens (the sidebar mounts the closed panel): the key that opens it and the
 * viewer's role. Its own file, so the panel's questions, steps and words (help-v2.ts) stay out of the first load.
 */
/** The viewer's role in the open project as Help names it (PRD 0.43: Admin, Product Owner, Member). */
export type HelpRole = "Admin" | "Owner" | "Member";

/** The ? key opens Help on any page (PRD Help v2), never while typing in a field or with a modifier held. */
export function opensHelp(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; tag: string; editable: boolean }): boolean {
  return e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.editable && !["INPUT", "TEXTAREA", "SELECT"].includes(e.tag);
}

/** The viewer's role as Help names it: in the picked project, else their highest anywhere; no Admin or Owner role is a Member. */
export function helpRole(projects: readonly { id: string; roles: readonly string[] }[], picked: string | null): HelpRole {
  const roles = new Set((picked ? projects.filter((p) => p.id === picked) : projects).flatMap((p) => p.roles));
  return roles.has("Admin") ? "Admin" : roles.has("Owner") ? "Owner" : "Member";
}
