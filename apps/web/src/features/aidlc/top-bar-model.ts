/**
 * The AI-DLC top bar (PRD 12.4 "Bar atas"), pure: which project the picker shows, the mode beside the bell, the kill
 * switch banners and the role on the sidebar's name card, all from Home's project rows (one source with the badge).
 */
export interface BarProject { id: string; name: string; roles: readonly string[]; live: boolean; kill: { at: string; byName: string | null } | null }

/** The Decision card of a run (the bell's rows and Home's cards). */
export const decisionHref = (runId: string) => `/aidlc/requests/${encodeURIComponent(runId)}#decision`;

/** The remembered project while the viewer still has it; null is All projects (a project they lost falls back to it). */
export const picked = (projects: readonly BarProject[], remembered: string | null): string | null =>
  remembered && projects.some((p) => p.id === remembered) ? remembered : null;

/** One project reads its own mode; All projects reads Live if any project is live, else Practice (design ruling). */
export function barMode(projects: readonly BarProject[], selected: string | null): "live" | "practice" {
  const scope = selected ? projects.filter((p) => p.id === selected) : projects;
  return scope.some((p) => p.live) ? "live" : "practice";
}

/** The projects in the picker's scope whose kill switch is on, with who turned it on and when. */
export const stopped = (projects: readonly BarProject[], selected: string | null) =>
  projects.filter((p) => p.kill && (!selected || p.id === selected)).map((p) => ({ id: p.id, name: p.name, at: p.kill!.at, byName: p.kill!.byName }));

/** Highest first: who manages, who owns, who approves, who asks, who watches (PRD 4.3). */
const RANK = ["Admin", "Owner", "Approver", "Requester", "Observer"] as const;

/** The viewer's highest AI-DLC role across their projects; null when they hold none. */
export function cardRole(projects: readonly BarProject[]): (typeof RANK)[number] | null {
  const held = new Set(projects.flatMap((p) => p.roles));
  return RANK.find((r) => held.has(r)) ?? null;
}
