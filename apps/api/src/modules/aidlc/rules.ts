import path from "node:path";
import { type ConditionalAgent, DEFAULT_HIGH_RISK_PATHS, POLICY, type Policy } from "@starterkit/shared/aidlc/run";
import { WHOLE_APP } from "@starterkit/shared/aidlc/parts";
import type { Stage } from "@starterkit/shared/aidlc/stages";

/**
 * Why a target repository path is refused, or null (DEC-066, AGENTS §1): the target lives outside this repository, so a
 * run never writes the app that runs it, except a project folder in the gitignored scratch area (AGENTS §1: target projects
 * live under `.superpowers/scratch/`). `appRoot` is this repository's root. Both are compared resolved and, on a
 * Windows drive, case-insensitively.
 */
export function repoPathProblem(repoPath: string, appRoot: string): string | null {
  const norm = (p: string) => {
    const r = path.resolve(p).replace(/\\/g, "/").replace(/\/+$/, "");
    return /^[A-Za-z]:/.test(r) ? r.toLowerCase() : r;
  };
  const target = norm(repoPath), root = norm(appRoot), scratch = `${root}/.superpowers/scratch/`;
  if (target.startsWith(scratch) && target.length > scratch.length) return null;
  if (target === root || target.startsWith(`${root}/`) || root.startsWith(`${target}/`)) return "The target repository must be outside this application's repository.";
  return null;
}

/** The policy version the app runs projects under (their gate SLA and triage settings over the org `POLICY`). */
export const POLICY_VERSION = "aidlc-policy-2";
interface Settings { slaHours: number; highRiskPaths: string[] | null; lightMaxFiles: number | null; lightMaxLines: number | null }
/** The org defaults the Settings tab shows next to the project's own values. */
export const SETTINGS_DEFAULTS = { policyVersion: POLICY_VERSION, highRiskPaths: [...DEFAULT_HIGH_RISK_PATHS], lightMaxFiles: POLICY.lightMaxFiles, lightMaxLines: POLICY.lightMaxLines };
/**
 * What the engine runs a project with (PRD 12.4 Settings): the org policy with the project's gate SLA and light-path size
 * limits, and its high-risk paths when set (undefined: the repository's `.aidlc/project.json`, or the default list).
 */
export function engineSettings(x: Settings): { policy: Policy; highRiskPaths: readonly string[] | undefined } {
  return {
    policy: { ...POLICY, version: POLICY_VERSION, gateTimeoutMs: x.slaHours * 3_600_000, lightMaxFiles: x.lightMaxFiles ?? POLICY.lightMaxFiles, lightMaxLines: x.lightMaxLines ?? POLICY.lightMaxLines },
    highRiskPaths: x.highRiskPaths ?? undefined,
  };
}

/**
 * A live run's agents and limits (owner, 22 Dec 2026, two layers). The engine's own per-role limits (LIMITS in the
 * engine's claude.ts) are the usual cost and time: a step past them goes on and is reported. The safety that cuts a call
 * off is the project's step_* columns, else SAFETY (5x the costliest role's dollars, 3x its turns and minutes; one value
 * for every role, since the engine takes one); it only ever raises the engine's own. The hard run limit is the project's,
 * else RUN_LIMIT_USD.
 */
export const SAFETY = { turns: 120, minutes: 60, usd: 15 } as const;
export const RUN_LIMIT_USD = 20;
interface AgentColumns { agentRoles: string[] | null; stepTurns: number | null; stepMinutes: number | null; stepUsdCents: number | null; runLimitCents: number | null }
export type StepLimits = { turns: number; minutes: number; usd: number };
export function agentSettings(x: AgentColumns): { roles: ConditionalAgent[]; safety: StepLimits; runLimitUsd: number } {
  return {
    // The database's check keeps the list to Architect, Designer and Security.
    roles: (x.agentRoles ?? []) as ConditionalAgent[],
    safety: { turns: x.stepTurns ?? SAFETY.turns, minutes: x.stepMinutes ?? SAFETY.minutes, usd: x.stepUsdCents == null ? SAFETY.usd : x.stepUsdCents / 100 },
    runLimitUsd: x.runLimitCents == null ? RUN_LIMIT_USD : x.runLimitCents / 100,
  };
}

const usd = (n: number) => `$${n.toFixed(2)}`;
/**
 * The hard run limit, before an agent step: why the run stops, or null when it may go on. It goes on only while what is
 * left covers the next agent's usual cost, so the step's own dollar limit (which the engine never sets lower than that)
 * fits in what is left.
 */
export function budgetStop(spentUsd: number, nextUsualUsd: number, limitUsd: number): string | null {
  const left = limitUsd - spentUsd;
  if (left + 1e-9 >= nextUsualUsd) return null;
  return `This run has spent ${usd(spentUsd)} of its ${usd(limitUsd)} limit; the ${usd(Math.max(0, left))} left does not cover its next agent step (usually up to ${usd(nextUsualUsd)}). An Admin raises the limit or ends the run.`;
}
/** The limits of this step's agent calls: the safety, its dollars no more than what the run has left (whole cents, down). */
export const stepLimits = (safety: StepLimits, spentUsd: number, limitUsd: number): StepLimits =>
  ({ ...safety, usd: Math.min(safety.usd, Math.floor((limitUsd - spentUsd) * 100) / 100) });

/** A step that went past its role's usual cost or time (the engine's LIMITS): it went on, and is reported once per kind. */
export interface OverUsual { actor: string; kind: "cost" | "time"; value: number; usual: number }
export function overUsual(entries: readonly { actor: string; cost?: number; ms?: number }[], usualOf: (actor: string) => { usd: number; minutes: number } | null): OverUsual[] {
  const out: OverUsual[] = [];
  for (const e of entries) {
    const u = usualOf(e.actor);
    if (!u) continue;
    if ((e.cost ?? 0) > u.usd + 1e-9) out.push({ actor: e.actor, kind: "cost", value: e.cost!, usual: u.usd });
    if ((e.ms ?? 0) > u.minutes * 60_000) out.push({ actor: e.actor, kind: "time", value: e.ms!, usual: u.minutes * 60_000 });
  }
  return out;
}

/**
 * One run per part at a time (PRD 1.08, keputusan 14 changed; pesanan B3): each part of the app is a lane, where one run
 * works and the others wait their turn in arrival order, at most `QUEUE_MAX`; runs of different parts work at once, each in
 * its own working folder. A run for the whole app (no part, a part the project no longer has, or one that touched shared
 * code) is the lane `WHOLE_APP`: it works alone, once every part is empty, and no part run starts while it works. A project
 * with no parts is one lane, as before (Q1). A run waiting at a gate or parked holds nothing. Across projects, at most
 * `AGENT_SLOTS` agent steps at once and CI one at a time. The worker keeps each lane's turn (`aidlc_parts.slot_run_id`, the
 * whole app's in `aidlc_projects.slot_run_id`); these rules only read them.
 */
export const QUEUE_MAX = 5;
export const AGENT_SLOTS = 2;
/** The lane of a run for the whole app: the area id that names the whole app (`parts.ts`), never a part of it. */
export { WHOLE_APP };
const WORKING: readonly Stage[] = ["intake", "triage", "planning", "building", "ci", "qa"];
const AGENT_STAGES: readonly Stage[] = ["planning", "building", "qa"];
export interface SlotRun { id: string; number: number; stage: Stage; queuedAt: number | null; lane: string }
/** Each lane's turn as the worker keeps it: the lane (a part key or WHOLE_APP) to the run id that took it. */
export type Slots = Readonly<Record<string, string | null | undefined>>;
export const working = (x: { stage: Stage }) => WORKING.includes(x.stage);
/** The run's lane: its part while the project still has it and the run touched no shared code, else the whole app. */
export function laneOf(run: { area?: { id: string } | null; areaId?: string; log: readonly { title: string }[] }, parts: readonly string[]): string {
  const id = run.area?.id ?? run.areaId;
  if (!id || !parts.includes(id) || run.log.some((e) => e.title === "Touches shared code")) return WHOLE_APP;
  return id;
}

/** When the run's last event is "Queued", its time; else null (the Home's dots read the same event). */
export function queuedAtOf(run: { log: readonly { title: string; at: number }[] }): number | null {
  const last = run.log.at(-1);
  return last?.title === "Queued" ? last.at : null;
}
/**
 * The run whose turn it is: the slot's run, while it works. A run given the turn may still read as queued until its step
 * saves (a CI step saves only at its end), so its "Queued" line does not free the turn: the worker frees a run's turns
 * itself when that run has to wait.
 */
export function slotHolder(slotRunId: string | null, runs: readonly SlotRun[]): string | null {
  const x = runs.find((r) => r.id === slotRunId);
  return x && working(x) ? x.id : null;
}
const order = (x: SlotRun) => [x.queuedAt ?? Number.POSITIVE_INFINITY, x.number] as const;
const before = (a: SlotRun, b: SlotRun) => { const [p, q] = [order(a), order(b)]; return p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]); };
/** True when a new request would be the project's 6th waiting run (the holder and runs at a gate don't count). */
export function queueFull(holder: string | null, runs: readonly SlotRun[]): boolean {
  const n = runs.filter((r) => working(r) && r.id !== holder).length;
  // With no holder, the first of them takes the turn when the worker reaches it: it does not wait.
  return (holder ? n : Math.max(0, n - 1)) >= QUEUE_MAX;
}
/** The lanes whose turn is held now: a slot's run counts only while it works and is not queued. */
export function holdersOf(slots: Slots, runs: readonly SlotRun[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const [lane, id] of Object.entries(slots)) if (id && slotHolder(id, runs)) out.set(lane, id);
  return out;
}
/**
 * May this run step now (per lane)? Outside a working stage, always (a gate's clock, a decision's effect: each run works in
 * its own folder, and merges wait for each other). A part's run: when it holds the part's turn (or the whole app's), or the
 * part and the whole app are free and no run of its part or of the whole app came before it. A whole-app run: when no other
 * run holds any turn, and it holds one already or none came before it, in any lane. A run whose lane changed while it held a
 * turn (it touched shared code, its part was removed) keeps going while nobody else works; else it waits like a new one.
 */
export function mayWorkIn(me: SlotRun, slots: Slots, runs: readonly SlotRun[]): boolean {
  if (!working(me)) return true;
  const holders = holdersOf(slots, runs);
  const holds = [...holders.values()].includes(me.id);
  const earlier = (inLane: (o: SlotRun) => boolean) => runs.some((o) => o.id !== me.id && working(o) && o.queuedAt !== null && inLane(o) && before(o, me));
  if (me.lane === WHOLE_APP) {
    if ([...holders.values()].some((id) => id !== me.id)) return false;
    return holds || !earlier(() => true);
  }
  if (holders.get(me.lane) === me.id || holders.get(WHOLE_APP) === me.id) return true;
  if (holders.has(me.lane) || holders.has(WHOLE_APP)) return false;
  return !earlier((o) => o.lane === me.lane || o.lane === WHOLE_APP);
}
/** The waiting runs to wake once a turn may be free: those that may work now (at most the first in line of each lane). */
export function wakeable(slots: Slots, runs: readonly SlotRun[]): string[] {
  return runs.filter((r) => working(r) && r.queuedAt !== null && mayWorkIn(r, slots, runs)).map((r) => r.id);
}
/** True when a new request in this lane would be its 6th waiting run (the lane's holder and runs at a gate don't count). */
export function queueFullIn(lane: string, slots: Slots, runs: readonly SlotRun[]): boolean {
  const holder = holdersOf(slots, runs).get(lane) ?? null;
  return queueFull(holder, runs.filter((r) => r.lane === lane));
}
/** Which global limit a step takes: an agent slot, the CI slot, or none (a deterministic step or a decision's effect). */
export function stepNeeds(run: { stage: Stage; applying?: { kind: string } | null }): "agent" | "ci" | null {
  if (run.applying) return null;
  if (AGENT_STAGES.includes(run.stage)) return "agent";
  return run.stage === "ci" ? "ci" : null;
}

const GATES: readonly Stage[] = ["g1", "needsInput", "verified"];
/**
 * When a run waiting on a person is due (Q2, PRD §4.4, decision 16): one SLA after it reached G1, a question or G2, and a
 * second once escalated; the engine's step escalates, then parks (`gateTimeout`). Null for anything else, and for a
 * gate whose decision is being applied.
 */
export function slaDue(run: { stage: Stage; at: number; escalated?: boolean; applying?: { kind: string } | null }, slaHours: number): number | null {
  if (!GATES.includes(run.stage) || run.applying) return null;
  return run.at + slaHours * 3_600_000 * (run.escalated ? 2 : 1);
}
