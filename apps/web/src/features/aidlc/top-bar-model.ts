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

/**
 * The projects in the picker's scope whose kill switch is on, with who turned it on and when. The project whose own page
 * is open is left out: that page's banner says it with the reason (Less text, PRD 0.57: never twice on one page).
 */
export const stopped = (projects: readonly BarProject[], selected: string | null, page: string | null = null) =>
  projects.filter((p) => p.kill && (!selected || p.id === selected) && p.id !== page).map((p) => ({ id: p.id, name: p.name, at: p.kill!.at, byName: p.kill!.byName }));

/** Highest first: who manages, who owns, who approves, who asks, who watches (PRD 4.3). */
const RANK = ["Admin", "Owner", "Approver", "Requester", "Observer"] as const;

/** The viewer's highest AI-DLC role across their projects; null when they hold none. */
export function cardRole(projects: readonly BarProject[]): (typeof RANK)[number] | null {
  const held = new Set(projects.flatMap((p) => p.roles));
  return RANK.find((r) => held.has(r)) ?? null;
}

/**
 * Why New request is blocked, and the short grey line the bar shows beside it (decision 33 step 3c): with no project
 * where the viewer may request, the line stays visible and the full reason (who to ask) is the button's description and
 * tooltip. While the projects load the button waits without a line, since that lasts a moment.
 */
export function newRequestBlock(loaded: boolean, allowed: number): { reason: "bar.newLoading" | "bar.newNoRole" | null; line: "bar.newNoRoleLine" | null } {
  if (!loaded) return { reason: "bar.newLoading", line: null };
  return allowed ? { reason: null, line: null } : { reason: "bar.newNoRole", line: "bar.newNoRoleLine" };
}

/**
 * Sidebar v4's NOW group (PRD 0.83): Running is agents at work plus runs waiting on a person (as on Home's dot chart),
 * Paused the parked runs, Queued the runs waiting for a run slot. Null until Home's summary is in.
 */
export function nowCounts(d: { tiles: { runningByStage: Record<string, number>; waitingOnPeople: number; parked: number }; runs: { queued: number } } | undefined) {
  if (!d) return null;
  const working = Object.values(d.tiles.runningByStage).reduce((n, k) => n + k, 0);
  return { running: working + d.tiles.waitingOnPeople, queued: d.runs.queued, paused: d.tiles.parked };
}
