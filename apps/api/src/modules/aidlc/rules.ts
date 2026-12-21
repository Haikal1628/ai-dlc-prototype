import path from "node:path";
import { DEFAULT_HIGH_RISK_PATHS, POLICY, type Policy } from "@starterkit/shared/aidlc/run";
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
 * One run per project at a time (PRD keputusan 14, tier 1; Alvien 19 Dec 2026, Q1): in a project one run works, the
 * others wait their turn in arrival order, at most `QUEUE_MAX`; a run waiting at a gate or parked holds nothing. Across
 * projects, at most `AGENT_SLOTS` agent steps at once and CI one at a time. The worker keeps the turn in
 * `aidlc_projects.slot_run_id`; these rules only read it.
 */
export const QUEUE_MAX = 5;
export const AGENT_SLOTS = 2;
const WORKING: readonly Stage[] = ["intake", "triage", "planning", "building", "ci", "qa"];
const AGENT_STAGES: readonly Stage[] = ["planning", "building", "qa"];
export interface SlotRun { id: string; number: number; stage: Stage; queuedAt: number | null }
export const working = (x: { stage: Stage }) => WORKING.includes(x.stage);

/** When the run's last event is "Queued", its time; else null (the Home's dots read the same event). */
export function queuedAtOf(run: { log: readonly { title: string; at: number }[] }): number | null {
  const last = run.log.at(-1);
  return last?.title === "Queued" ? last.at : null;
}
/** The run whose turn it is: the slot's run, only while it works and is not queued. */
export function slotHolder(slotRunId: string | null, runs: readonly SlotRun[]): string | null {
  const x = runs.find((r) => r.id === slotRunId);
  return x && working(x) && x.queuedAt === null ? x.id : null;
}
const order = (x: SlotRun) => [x.queuedAt ?? Number.POSITIVE_INFINITY, x.number] as const;
const before = (a: SlotRun, b: SlotRun) => { const [p, q] = [order(a), order(b)]; return p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]); };
/** The first run waiting for its turn, or null. */
export function nextInQueue(runs: readonly SlotRun[]): string | null {
  const q = runs.filter((r) => working(r) && r.queuedAt !== null).sort((a, b) => (before(a, b) ? -1 : 1));
  return q[0]?.id ?? null;
}
/**
 * May this run step now? Outside a working stage, always (a gate's clock, a decision's git effect: the project lock keeps
 * those apart from the holder's steps). Working: only the holder, or, with no holder, the first in arrival order (a run
 * that never queued comes after every queued one).
 */
export function mayWork(me: SlotRun, holder: string | null, runs: readonly SlotRun[]): boolean {
  if (!working(me) || holder === me.id) return true;
  if (holder) return false;
  return !runs.some((o) => o.id !== me.id && working(o) && o.queuedAt !== null && before(o, me));
}
/** True when a new request would be the project's 6th waiting run (the holder and runs at a gate don't count). */
export function queueFull(holder: string | null, runs: readonly SlotRun[]): boolean {
  const n = runs.filter((r) => working(r) && r.id !== holder).length;
  // With no holder, the first of them takes the turn when the worker reaches it: it does not wait.
  return (holder ? n : Math.max(0, n - 1)) >= QUEUE_MAX;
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
