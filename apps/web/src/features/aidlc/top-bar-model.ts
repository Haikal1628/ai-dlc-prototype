/**
 * The AI-DLC top bar (PRD 12.4 "Bar atas"), pure: which project the picker shows, the kill
 * switch banners and the role on the sidebar's name card, all from Home's project rows (one source with the badge).
 */
export interface BarProject { id: string; name: string; roles: readonly string[]; live: boolean; kill: { at: string; byName: string | null; reason?: string } | null; running?: number; parts?: readonly { name: string }[]; archived?: boolean }

/** The Decision card of a run (the bell's rows and Home's cards). */
export const decisionHref = (runId: string) => `/aidlc/requests/${encodeURIComponent(runId)}#decision`;

/** The remembered project while the viewer still has it; null is All projects (a project they lost falls back to it). */
export const picked = (projects: readonly BarProject[], remembered: string | null): string | null =>
  remembered && projects.some((p) => p.id === remembered) ? remembered : null;

/**
 * The kill switch row under NOW (PRD 0.84, Q61), whatever the picker shows: whoever may stop AI somewhere sees "Stop AI",
 * and the dialog chooses where. An app Admin (who may change the organisation's switch, Q4) may stop every project, a
 * Product Owner their own; anyone else sees no row. `held`, the row reads "AI stopped": for an app Admin while the
 * organisation's switch is on, for others once every project they may stop is stopped. Its Turn on lifts what that names:
 * the organisation's switch, or their projects' own stops, which it can't while the organisation's is on (`canTurnOn`).
 * A project of an archived space is never offered: nothing runs there and the API refuses a change (409 `space_archived`).
 */
export interface OrgKill { on: boolean; canChange: boolean }
export function killRow<P extends BarProject>(projects: readonly P[], orgKill?: OrgKill | null) {
  const org = !!orgKill?.canChange;
  const open = projects.filter((p) => !p.archived);
  const targets = org ? open : open.filter((p) => p.roles.includes("Admin") || p.roles.includes("Owner"));
  if (!targets.length) return null;
  return { targets, org, held: org ? !!orgKill?.on : targets.every((p) => p.kill), canTurnOn: org || !orgKill?.on };
}

/** NOW's Running reads Held (grey) while every project in the picker's scope is stopped (PRD 0.84), for everyone. */
export function held(projects: readonly BarProject[], selected: string | null) {
  const scope = selected ? projects.filter((p) => p.id === selected) : projects.filter((p) => !p.archived);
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

/** Highest first: who manages, who owns, who approves, who works along (Member), who asks, who watches (PRD 4.3). */
const RANK = ["Admin", "Owner", "Approver", "Member", "Requester", "Observer"] as const;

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
export function newRequestBlock(loaded: boolean, allowed: number, refused = false, setup: "pending" | "failed" | null = null, sample: "here" | "only" | null = null): {
  reason: "bar.newLoading" | "bar.newNoRole" | "bar.newNotAllowed" | "bar.newSetupPending" | "bar.newSetupFailed" | "bar.newSample" | "bar.newSampleOnly" | null;
  line: "bar.newNoRoleLine" | "bar.newNotAllowedLine" | "bar.newSetupLine" | "bar.newSampleLine" | null;
} {
  if (!loaded) return { reason: "bar.newLoading", line: null };
  // A sample project's page: whatever the viewer's role, no agent works there.
  if (sample === "here") return { reason: "bar.newSample", line: "bar.newSampleLine" };
  // New project (F-A5): the page's project has no folder yet, or its setup failed.
  if (setup) return { reason: setup === "pending" ? "bar.newSetupPending" : "bar.newSetupFailed", line: "bar.newSetupLine" };
  // PRD 4.3 (1.18): a Member whose "Can send requests" is off reads why, and who to ask.
  if (refused) return { reason: "bar.newNotAllowed", line: "bar.newNotAllowedLine" };
  if (allowed) return { reason: null, line: null };
  return sample ? { reason: "bar.newSampleOnly", line: "bar.newSampleLine" } : { reason: "bar.newNoRole", line: "bar.newNoRoleLine" };
}

/**
 * Whether the viewer's "Can send requests" refuses New request here (PRD 1.18, the server's `canRequest`): the project the
 * page shows (or a fix's project) when it is one of theirs, else every one of their projects refuses.
 */
/**
 * The projects New request may pick: the viewer may send there, it is not archived, its folder is made (F-A5), and it is
 * not a sample project (`live` false: `db:seed:demo` makes those, and no agent works in them; decision 34).
 */
export function requestable<P extends { canRequest: boolean; archived: boolean; setup: string; live: boolean }>(projects: readonly P[]): P[] {
  return projects.filter((p) => p.canRequest && !p.archived && p.setup === "ready" && p.live);
}

/**
 * The mode under the picker (PRD 12.4): "All projects" reads Live once one project is live. A sample project is never
 * called Live (TR-09), and with nothing but samples neither are they together.
 */
export function barMode(projects: readonly { live: boolean }[], picked?: { live: boolean }): "live" | "sample" {
  const shown = picked ? [picked] : projects;
  return shown.length > 0 && shown.every((p) => !p.live) ? "sample" : "live";
}

/**
 * Whether sample projects are why New request is blocked: "here" on a sample project's own page (or a fix's project),
 * "only" elsewhere when the viewer may send to nothing but samples.
 */
export function sampleBlock(projects: readonly { id: string; canRequest: boolean; archived: boolean; live: boolean }[], here: string | null): "here" | "only" | null {
  const page = here ? projects.find((p) => p.id === here) : undefined;
  if (page) return page.live ? null : "here";
  const mine = projects.filter((p) => p.canRequest && !p.archived);
  return mine.length > 0 && mine.every((p) => !p.live) ? "only" : null;
}

/** The page's project's setup when it is not ready (pending or failed), else null. */
export function setupHere(projects: readonly { id: string; setup: string }[], here: string | null): "pending" | "failed" | null {
  const s = here ? projects.find((p) => p.id === here)?.setup : undefined;
  return s === "pending" || s === "failed" ? s : null;
}

/**
 * Off a project page: when none of the projects the viewer may send to is ready, whether one is still being set up
 * (pending first) or only failed ones are left, so New request says that instead of "no role" (review, F-A5).
 */
export function setupWaiting(projects: readonly { canRequest: boolean; archived: boolean; setup: string; live: boolean }[]): "pending" | "failed" | null {
  const mine = projects.filter((p) => p.canRequest && !p.archived && p.live);
  if (mine.some((p) => p.setup === "ready")) return null;
  return mine.some((p) => p.setup === "pending") ? "pending" : mine.some((p) => p.setup === "failed") ? "failed" : null;
}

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
 * key repeated (status=a&status=b), and `kind=all` adds the plans, which these counts hold too, as the filter sheet writes it and the API's filterSelection reads it.
 */
export const NOW_HREF = { running: "/aidlc/requests?tab=all&status=running&status=waiting&kind=all", queued: "/aidlc/requests?tab=all&status=running&kind=all", paused: "/aidlc/requests?tab=all&status=parked&kind=all" } as const;
