import { dueTime } from "@starterkit/shared/aidlc/due";
import { planCheckDue } from "@starterkit/shared/aidlc/plan-check";
import path from "node:path";
import { type ConditionalAgent, DEFAULT_HIGH_RISK_PATHS, POLICY } from "@starterkit/shared/aidlc/run";
import { WHOLE_APP } from "@starterkit/shared/aidlc/parts";
import type { Stage } from "@starterkit/shared/aidlc/stages";
import { PROJECT_AGENTS, type ProjectAgent } from "@starterkit/shared/aidlc/settings";
import { keptText } from "@starterkit/shared/aidlc/kept-problems";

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
  if (target === root || target.startsWith(`${root}/`) || root.startsWith(`${target}/`)) return keptText("kept.inApp");
  return null;
}

/** The policy version the app runs projects under (their gate SLA and triage settings over the org `POLICY`). */
export const POLICY_VERSION = "aidlc-policy-2";
/** The org defaults the Settings tab shows next to the project's own values. */
export const SETTINGS_DEFAULTS = { policyVersion: POLICY_VERSION, highRiskPaths: [...DEFAULT_HIGH_RISK_PATHS], lightMaxFiles: POLICY.lightMaxFiles, lightMaxLines: POLICY.lightMaxLines };
/** The conditional agents a project's new runs may call (owner, 22 Dec 2026; the terminal's `--roles`). The database's
 * check keeps the list to Architect, Designer and Security. */
export const conditionalAgents = (x: { agentRoles: string[] | null }): ConditionalAgent[] => (x.agentRoles ?? []) as ConditionalAgent[];
/**
 * Whether a new run works with Figma (Alvien, 28 Dec 2026), kept on the run when the request is sent: the project keeps
 * its design there, its UI/UX Designer is on and not turned off everywhere (`agents` is what the run may call), and the
 * run is live. A simulated run never calls Figma.
 */
export const usesFigma = (x: { figma: string; live: boolean }, agents: readonly ConditionalAgent[]): boolean => x.figma === "on" && x.live && agents.includes("Designer");
/** A list of the project's agents in `PROJECT_AGENTS` order, so the same choice is stored and answered one way. */
export const projectAgents = (a: readonly string[]): ProjectAgent[] => PROJECT_AGENTS.filter((x) => a.includes(x));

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
/**
 * The run's lane: its part while the project still has it and the run touched no shared code, else the whole app. A plan that
 * also changes other parts (PRD 1.10) makes it a whole-app run too; while it is being rewritten the run keeps to its part.
 */
export function laneOf(run: { area?: { id: string } | null; areaId?: string; alsoAreas?: readonly unknown[]; stage?: string; log: readonly { title: string }[] }, parts: readonly string[]): string {
  const id = run.area?.id ?? run.areaId;
  if (!id || !parts.includes(id) || run.log.some((e) => e.title === "Touches shared code")) return WHOLE_APP;
  return run.alsoAreas?.length && run.stage !== "planning" ? WHOLE_APP : id;
}

/** When the run's last event is "Queued", its time; else null (the Home's dots read the same event). */
export function queuedAtOf(run: { log: readonly { title: string; at: number }[] }): number | null {
  const last = run.log.at(-1);
  return last?.title === "Queued" ? last.at : null;
}
/**
 * The Queued line of a request sent while AI is stopped, written when it is sent (design, 23 Dec 2026): Home, the sidebar,
 * Requests and the run page read it as queued until its first step runs; once AI is on and another run is ahead, the
 * worker replaces it with the usual line.
 */
export const AI_STOPPED_QUEUED = "Waiting for its turn: the AI is stopped. It starts once the AI is turned on.";
/** The same line for a run whose part is saved here but not yet in the project's settings on main (`parts_write`). */
export const PARTS_WAIT_QUEUED = "Waiting for the project's parts to be saved. It starts once they are.";
export const queuedForAi = (run: { log: readonly { title: string; text?: string }[] }) => {
  const last = run.log.at(-1);
  return last?.title === "Queued" && last.text === AI_STOPPED_QUEUED;
};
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
/**
 * The run this one waits for (Q53, PRD 1.08 and 1.10), or null when it may work: the holder of its lane, then the whole
 * app's (for a whole-app run: any other holder), else the first in line before it. Read by the screens; it decides nothing.
 */
export function aheadOf(me: SlotRun, slots: Slots, runs: readonly SlotRun[]): SlotRun | null {
  if (mayWorkIn(me, slots, runs)) return null;
  const holders = holdersOf(slots, runs), by = (id: string | undefined) => (id && id !== me.id ? runs.find((r) => r.id === id) ?? null : null);
  const whole = me.lane === WHOLE_APP;
  const holding = whole
    ? runs.filter((r) => r.id !== me.id && [...holders.values()].includes(r.id)).sort((a, b) => a.number - b.number)[0] ?? null
    : by(holders.get(me.lane)) ?? by(holders.get(WHOLE_APP));
  return holding ?? runs.filter((o) => o.id !== me.id && working(o) && o.queuedAt !== null && (whole || o.lane === me.lane || o.lane === WHOLE_APP) && before(o, me))
    .sort((a, b) => (before(a, b) ? -1 : 1))[0] ?? null;
}
/**
 * True when this queued run is the next to start in its lane. A part's run also waits behind a whole-app run in line before
 * it; for the whole-app run, part runs queued earlier finish first and don't change its place (PRD 1.10, "Next in line").
 */
export function nextInLine(me: SlotRun, runs: readonly SlotRun[]): boolean {
  return !runs.some((o) => o.id !== me.id && working(o) && o.queuedAt !== null && (o.lane === me.lane || o.lane === WHOLE_APP) && before(o, me));
}
/** What a request sent now into this lane would wait for: also a run just sent there, which takes the turn before it. */
export function aheadOfNew(lane: string, slots: Slots, runs: readonly SlotRun[]): SlotRun | null {
  const me: SlotRun = { id: "", number: Number.MAX_SAFE_INTEGER, stage: "intake", queuedAt: null, lane };
  return aheadOf(me, slots, runs) ?? runs.filter((o) => working(o) && (lane === WHOLE_APP || o.lane === lane || o.lane === WHOLE_APP)).sort((a, b) => a.number - b.number)[0] ?? null;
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
  // The plan check at the plan approval is an AI call too (PRD 12.13 item 4).
  if (run.stage === "g1" && planCheckDue(run as Parameters<typeof planCheckDue>[0])) return "agent";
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
  return dueTime(run, slaHours, run.escalated ? 2 : 1);
}

/** What a person decided as, the words Audit shows (design, 23 Dec 2026). */
export const DECIDED_AS = ["Owner", "Requester", "Admin"] as const;
export type DecidedAs = (typeof DECIDED_AS)[number];
/**
 * What a person decided as, one rule for the decision row (`role_at`, written when they decide) and Audit (for an old row
 * without it). The seat only names the person when it is "Admin" (an Admin acting as one: an escalation, a stopped request);
 * a Product Owner, the request's sender and an Admin all sit on the Owner and Approver seats (members.ts), so those are
 * named by what they are: a Product Owner of the run's space, else the request's sender, else an app Admin; null for none.
 */
export function decidedAs(x: { seat: string; owner: boolean; requester: boolean; appAdmin: boolean }): DecidedAs | null {
  if (x.seat === "Admin") return "Admin";
  if (x.owner) return "Owner";
  if (x.requester) return "Requester";
  return x.appAdmin ? "Admin" : null;
}

/** The line a live activity block cut at its size limit ends with. */
export const BLOCK_SHORTENED = "… output shortened";
/** A live activity block within `maxBytes` (UTF-8): cut on a character, never inside one, ending with BLOCK_SHORTENED. */
export function cutBlock(block: string, maxBytes: number): string {
  if (Buffer.byteLength(block) <= maxBytes) return block;
  const room = maxBytes - Buffer.byteLength(`\n${BLOCK_SHORTENED}`);
  let lo = 0, hi = block.length;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (Buffer.byteLength(block.slice(0, mid)) <= room) lo = mid; else hi = mid - 1; }
  // A surrogate pair left half is not a character: step back over it.
  const end = lo > 0 && /[\uD800-\uDBFF]/.test(block[lo - 1]!) ? lo - 1 : lo;
  return `${block.slice(0, end)}\n${BLOCK_SHORTENED}`;
}

/**
 * The run stream checks the reader's session and access before it sends (stream.ts). A run frame, a resync and the first
 * frame always check; a frame that only says live activity grew (about twice a second per working run) reuses an ok of
 * the last ACCESS_RECHECK_MS, so many open tabs don't each query the database on every flush (review, 23 Dec 2026). Such
 * a frame carries a run id and a number only, never content.
 */
export const ACCESS_RECHECK_MS = 5_000;
export function accessCheckDue(o: { runs: number; again: boolean; okAt: number | null; now: number }): boolean {
  return o.runs > 0 || o.again || o.okAt === null || o.now - o.okAt >= ACCESS_RECHECK_MS;
}
