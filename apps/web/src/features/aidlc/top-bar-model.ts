/**
 * The AI-DLC top bar (PRD 12.4 "Bar atas"), pure: which project the picker shows, the mode beside the bell, the kill
 * switch banners and the role on the sidebar's name card, all from Home's project rows (one source with the badge).
 */
export interface BarProject { id: string; name: string; roles: readonly string[]; live: boolean; kill: { at: string; byName: string | null; reason?: string } | null; running?: number }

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
 * The kill switch row under NOW (PRD 0.84). With All projects an app Admin (who may change the organisation's switch,
 * Q4) turns that switch over every project, and a project Admin stops every project they administer; with one project
 * picked, its Admin or Product Owner stops that one. Anyone else sees no row. `held`: every target is stopped, so the
 * row reads "AI stopped" with Turn on, which only an app Admin gets while the organisation's switch is on.
 */
export interface OrgKill { on: boolean; canChange: boolean }
export function killRow(projects: readonly BarProject[], selected: string | null, orgKill?: OrgKill | null) {
  const org = !selected && !!orgKill?.canChange;
  const one = selected ? projects.find((p) => p.id === selected) : undefined;
  const targets = org ? projects : selected
    ? (one && (one.roles.includes("Admin") || one.roles.includes("Owner")) ? [one] : [])
    : projects.filter((p) => p.roles.includes("Admin"));
  if (!targets.length) return null;
  // While the organisation's switch is on, Home reads every project stopped.
  const stopped = targets.filter((p) => p.kill).map((p) => p.id);
  return {
    scope: selected ? ("project" as const) : ("all" as const), name: one?.name ?? null, targets: targets.map((p) => p.id), stopped,
    running: targets.reduce((n, p) => n + (p.running ?? 0), 0), held: org ? orgKill!.on : stopped.length === targets.length,
    // With All projects: true when the Admin holds Admin in every project they see ("every project", else "you manage").
    every: !selected && targets.length === projects.length,
    org, canTurnOn: org || !orgKill?.on,
  };
}

/** NOW's Running reads Held (grey) while every project in the picker's scope is stopped (PRD 0.84), for everyone. */
export function held(projects: readonly BarProject[], selected: string | null) {
  const scope = selected ? projects.filter((p) => p.id === selected) : projects;
  return scope.length > 0 && scope.every((p) => p.kill);
}

/**
 * The thin line on top of every page (PRD 0.84, replacing the kill banners), for everyone: one line per stop in the
 * picker's scope. Stops by the same person for the same reason within the same minute (one Admin stopping every project)
 * fold into one line.
 */
export function stopLines(projects: readonly BarProject[], selected: string | null) {
  const lines: { byName: string | null; at: string; reason: string; projects: string[] }[] = [];
  for (const p of projects) {
    if (!p.kill || (selected && p.id !== selected)) continue;
    const minute = p.kill.at.slice(0, 16), reason = p.kill.reason ?? "";
    const same = lines.find((l) => l.byName === p.kill!.byName && l.reason === reason && l.at.slice(0, 16) === minute);
    if (same) same.projects.push(p.id);
    else lines.push({ byName: p.kill.byName, at: p.kill.at, reason, projects: [p.id] });
  }
  return lines;
}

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
export function newRequestBlock(loaded: boolean, allowed: number, refused = false): {
  reason: "bar.newLoading" | "bar.newNoRole" | "bar.newNotAllowed" | null; line: "bar.newNoRoleLine" | "bar.newNotAllowedLine" | null;
} {
  if (!loaded) return { reason: "bar.newLoading", line: null };
  // PRD 4.3 (1.18): a Member whose "Can send requests" is off reads why, and who to ask.
  if (refused) return { reason: "bar.newNotAllowed", line: "bar.newNotAllowedLine" };
  return allowed ? { reason: null, line: null } : { reason: "bar.newNoRole", line: "bar.newNoRoleLine" };
}

/**
 * Whether the viewer's "Can send requests" refuses New request here (PRD 1.18, the server's `canRequest`): the project the
 * page shows (or a fix's project) when it is one of theirs, else every one of their projects refuses.
 */
export function requestRefused(projects: readonly { id: string; canRequest: boolean }[], here: string | null): boolean {
  const one = here ? projects.find((p) => p.id === here) : undefined;
  if (one) return !one.canRequest;
  return !here && projects.length > 0 && projects.every((p) => !p.canRequest);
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

/**
 * Where each Now row of the sidebar opens the Requests page; "Running" is running or waiting. A choice of several is the
 * key repeated (status=a&status=b), as the filter sheet writes it and the API's filterSelection reads it.
 */
export const NOW_HREF = { running: "/aidlc/requests?tab=all&status=running&status=waiting", queued: "/aidlc/requests?tab=all&status=running", paused: "/aidlc/requests?tab=all&status=parked" } as const;
