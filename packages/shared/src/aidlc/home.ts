import { blockReason, runCost, waitingOn, type Decision, type RunState, type Stage } from "./run";
import { decidesOwn, maySendRequest, rolesAt, viewerFor, type Project, type ProjectRole } from "./members";
import { cents, dayLimitUsd, dayStatus, jakartaDayStart, spentSince, type Caps } from "./caps";
import { hourly, runsBlock, typicalWait, type HomeRange, type Hourly, type RunsBlock } from "./home-runs";

/**
 * Home (FR-UI-24) from the projects and runs the viewer may read: the decisions they may take now, the summary tiles and
 * one row per project. Pure: the API loads the rows (the viewer's spaces only) and the names; numbers match the run pages.
 */
/** `live`: real agents, not practice data; `kill`: when and by whom (a user id, null for the system) the kill switch went on. */
export interface HomeProject { id: string; spaceId: string; name: string; project: Project; killed: boolean; caps: Caps; live?: boolean; kill?: { at: string; by: string | null; reason?: string } | null }
export interface HomeRun { id: string; projectId: string; source: "simulation" | "live" | "recorded"; updatedAt: number; run: RunState }
export interface HomeCard {
  runId: string; projectId: string; projectName: string; spaceId: string; number: number; title: string;
  gate: Decision; role: string; waitingMs: number; risk: string | null; blocker: boolean; pool: string[];
  /** Home v4: the viewer sent this request ("Plan approval · your request"). */
  yours: boolean;
}
export type BudgetTile = { shown: true; limitUsd: number; spentTodayUsd: number; over: boolean; note: string } | { shown: false; reason: string };
export interface HomeSummary {
  needsAction: { items: HomeCard[]; total: number; typicalWaitMs: number | null };
  /** Home v4 (PRD 0.83): the Runs card. */
  runs: RunsBlock;
  tiles: {
    projects: { active: number; total: number };
    runningByStage: Partial<Record<Stage, number>>;
    waitingOnPeople: number; parked: number; mergedThisWeek: number;
    /** Sidebar v4: runs not ended yet (the Requests count). */
    openRequests: number;
    cost: { usd: number; lowerBound: boolean };
    budget: BudgetTile;
  };
  projects: { id: string; spaceId: string; name: string; roles: ProjectRole[]; canRequest: boolean; decidesOwn: boolean; running: number; waiting: number; killed: boolean; live: boolean; kill: { at: string; byName: string | null; reason: string } | null; idle: boolean; overDayCap: boolean; lastFinished: { number: number; title: string; stage: Stage; at: number } | null; hourly: Hourly[]; lastActivityAt: number | null }[];
}

const WORKING: readonly Stage[] = ["intake", "triage", "planning", "building", "ci", "qa", "staging", "releasing"];
// G3 counts as waiting, with its card on Home (PRD 8.6 step 3).
const WAITING: readonly Stage[] = ["g1", "needsInput", "verified", "g3"];
const ENDED: readonly Stage[] = ["merged", "live", "rolledBack", "rejected", "killed"];
export const GATE: Partial<Record<Stage, Decision>> = { g1: "g1", needsInput: "answer", verified: "g2", g3: "g3", parked: "parked" };
const WEEK = 7 * 24 * 3_600_000;
export const HOME_CARDS_MAX = 50;
export const BUDGET_HIDDEN = "Budget is shown to the project's Owner and Admin.";
export const BUDGET_OWNED = "Daily caps of the projects you own or run.";
export const BUDGET_OVER = "Today's spend is over the daily cap in a project you own or run. Runs keep going.";

/** The viewer as they may take this run's decision now, or null (role, the requester, a pending effect). Shared with the Decisions page (`lists.ts`). */
/**
 * Who else may take a decision, by name. Q17: the app's Admins (role "Admin" alone) may decide in every project; they are
 * named only when no one else may, so the pool names the request's own people.
 */
export function poolOf(p: Project, viewer: string, run: RunState, gate: Decision, now: number, names: ReadonlyMap<string, string>): string[] {
  const may = p.members.filter((m) => m.person !== viewer && decider(p, m.person, run, gate, now));
  const own = may.filter((m) => m.roles.some((r) => r !== "Admin"));
  return (own.length ? own : may).map((m) => names.get(m.person) ?? m.person);
}

export function decider(p: Project, person: string, r: RunState, gate: Decision, now: number) {
  if (r.applying) return null;
  const v = viewerFor(p, person, gate, r, now);
  return typeof v === "string" || blockReason(v, r, gate) ? null : v;
}

export function homeSummary(i: { viewer: string; projects: readonly HomeProject[]; runs: readonly HomeRun[]; names: ReadonlyMap<string, string>; now: number; range?: HomeRange }): HomeSummary {
  const byId = new Map(i.projects.map((p) => [p.id, p]));
  const live = i.runs.filter((x) => x.source !== "recorded" && byId.has(x.projectId));
  const cards: (HomeCard & { at: number })[] = [];
  for (const x of live) {
    const gate = GATE[x.run.stage], p = byId.get(x.projectId)!;
    if (!gate) continue;
    const v = decider(p.project, i.viewer, x.run, gate, i.now);
    if (!v) continue;
    const pool = poolOf(p.project, i.viewer, x.run, gate, i.now, i.names);
    cards.push({
      runId: x.id, projectId: p.id, projectName: p.name, spaceId: p.spaceId, number: x.run.id, title: x.run.title, gate, role: v.role,
      waitingMs: Math.max(0, i.now - x.run.at), risk: x.run.triage?.risk ?? null, blocker: gate === "parked" || gate === "answer", pool, yours: x.run.requester === i.viewer, at: x.run.at,
    });
  }
  cards.sort((a, b) => Number(b.blocker) - Number(a.blocker) || a.at - b.at || a.number - b.number);

  const runningByStage: Partial<Record<Stage, number>> = {};
  // A decision being applied is the worker's to do, not a person's: it counts as running under the stage it is at.
  const busy = (r: RunState) => WORKING.includes(r.stage) || (!!r.applying && r.applying.kind !== "start" && r.stage !== "parked");
  for (const x of live) if (busy(x.run)) runningByStage[x.run.stage] = (runningByStage[x.run.stage] ?? 0) + 1;
  const recent = live.filter((x) => i.now - x.updatedAt <= WEEK);
  // Budget: today's spend (Asia/Jakarta) against the day caps of the projects this person owns or runs.
  const owned = i.projects.filter((p) => rolesAt(p.project, i.viewer, i.now).some((r) => r === "Owner" || r === "Admin"));
  const ownedIds = new Set(owned.map((p) => p.id));
  const today = spentSince(live.filter((x) => ownedIds.has(x.projectId)).map((x) => x.run), jakartaDayStart(i.now));
  // Over a day's cap is a status, never a stop (Alvien's ruling, 2026-12-17), shown only where the spend is.
  const over = new Set(owned.filter((p) => dayStatus(p.caps, live.filter((x) => x.projectId === p.id).map((x) => x.run), i.now).over).map((p) => p.id));
  const budget: BudgetTile = owned.length
    ? { shown: true, limitUsd: dayLimitUsd(owned.map((p) => p.caps)), spentTodayUsd: cents(today), over: over.size > 0, note: over.size ? BUDGET_OVER : BUDGET_OWNED }
    : { shown: false, reason: BUDGET_HIDDEN };
  const projects = i.projects.map((p) => {
    const mine = live.filter((x) => x.projectId === p.id);
    // Recorded runs are left out before any stage is read: an unknown one keeps an internal stage (design ruling on WB 4c).
    const finished = mine.filter((x) => ENDED.includes(x.run.stage)).sort((a, b) => b.run.at - a.run.at)[0];
    const running = mine.filter((x) => WORKING.includes(x.run.stage)).length;
    const waiting = mine.filter((x) => WAITING.includes(x.run.stage) || (x.run.stage === "parked" && waitingOn(x.run))).length;
    return {
      id: p.id, spaceId: p.spaceId, name: p.name, roles: rolesAt(p.project, i.viewer, i.now), canRequest: maySendRequest(p.project, i.viewer, i.now), decidesOwn: decidesOwn(p.project, i.viewer, i.now), running, waiting, killed: p.killed, live: p.live ?? false,
      kill: p.killed && p.kill ? { at: p.kill.at, byName: p.kill.by ? (i.names.get(p.kill.by) ?? null) : null, reason: p.kill.reason ?? "" } : null, idle: running + waiting === 0, overDayCap: over.has(p.id),
      lastFinished: finished ? { number: finished.run.id, title: finished.run.title, stage: finished.run.stage, at: finished.run.at } : null,
      hourly: hourly(mine.map((x) => x.run), i.now), lastActivityAt: mine.length ? Math.max(...mine.map((x) => x.updatedAt)) : null,
    };
  }).sort((a, b) => Number(a.idle) - Number(b.idle) || a.name.localeCompare(b.name));

  return {
    needsAction: { items: cards.slice(0, HOME_CARDS_MAX).map(({ at: _at, ...c }) => c), total: cards.length, typicalWaitMs: typicalWait(live.map((x) => x.run), i.now) },
    runs: runsBlock({
      rows: live.map((x) => ({ ...x, spaceId: byId.get(x.projectId)!.spaceId })), range: i.range ?? "today", now: i.now,
      budget: budget.shown ? { spentUsd: budget.spentTodayUsd, capUsd: budget.limitUsd } : null,
    }),
    tiles: {
      projects: { active: projects.filter((p) => !p.killed && p.running + p.waiting > 0).length, total: i.projects.length },
      runningByStage,
      waitingOnPeople: live.filter((x) => WAITING.includes(x.run.stage) && !busy(x.run)).length,
      parked: live.filter((x) => x.run.stage === "parked").length,
      openRequests: live.filter((x) => !ENDED.includes(x.run.stage)).length,
      mergedThisWeek: recent.filter((x) => x.run.stage === "merged").length,
      cost: { usd: Math.round(recent.reduce((n, x) => n + runCost(x.run), 0) * 100) / 100, lowerBound: recent.some((x) => x.run.costLowerBound) },
      budget,
    },
    projects,
  };
}
