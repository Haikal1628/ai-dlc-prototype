import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { dotState } from "@starterkit/shared/aidlc/home-runs";
import { workLog } from "@starterkit/shared/aidlc/human-review";
import { shortPlan, type PlanField } from "@starterkit/shared/aidlc/plan-summary";
import { ENDED_STAGES, steps, turnOf, type Actor, type Risk, type RunState, type StepKey, type StepState } from "@starterkit/shared/aidlc/run";
import { checksResult, qaOnlyRead } from "./check-outcome";
import { personName } from "./run-page";
import { placeKnown, stood } from "./run-place";

/**
 * Request detail v2 (PRD 0.76, mockup detail-run-v2): the run's log read as nine lay steps, a KPI strip and one Activity
 * line per event. Pure: the screen only draws what this returns. Every value comes from the log or the run; a step with
 * no event of its own says nothing (no made-up outcome, person, time or cost).
 */
export type FlowKey = "request" | "triage" | "plan" | "planApproval" | "build" | "checks" | "qa" | "finalApproval" | "added" | "testServer" | "releaseApproval" | "live";
export const FLOW_KEYS: readonly FlowKey[] = ["request", "triage", "plan", "planApproval", "build", "checks", "qa", "finalApproval", "added"];
/** After "Added to the app", only for a run that went into the deploy (kontrak G3 section 1; PRD 8.6 step 3). */
export const DEPLOY_FLOW_KEYS: readonly FlowKey[] = ["testServer", "releaseApproval", "live"];

export type Tone = "neutral" | "ok" | "warn" | "bad";
export type DecisionResult = "approved" | "changes" | "rejected";
export type Outcome =
  | { code: "sent"; tone: Tone }
  | { code: "triage"; path: "light" | "full"; risk: Risk; tone: Tone }
  | { code: "cost"; usd: number; tone: Tone }
  | { code: "decision"; result: DecisionResult; tone: Tone }
  | { code: "files"; n: number; tone: Tone }
  /** `untried`: nothing failed, but nobody built or tried the app. `onlyRead`: QA had nothing but its code. */
  | { code: "checks"; passed: boolean; untried?: true; tone: Tone }
  | { code: "verdict"; verdict: string; onlyRead?: true; tone: Tone }
  | { code: "added"; tone: Tone }
  | { code: "live" | "rolledBack"; tone: Tone };
export type Who =
  | { kind: "person"; name: string | null; role: Actor }
  | { kind: "agent"; actor: Actor }
  | { kind: "system" };
export interface FlowRow {
  key: FlowKey; state: StepState; outcome: Outcome | null; who: Who | null;
  /** How long the step took; for the current step, how long it has run so far. */
  ms: number | null; startAt: number | null; cost: number; sentence: string | null;
  /** The current step's last edited file (static, never typed out). */
  file: string | null;
  /** The current step waits for its turn: nobody works on it, so it names no one and its time does not tick. */
  queued?: true;
}
export type Names = (personId: string) => string | undefined;

export const SYSTEM = new Set<Actor>(["Orchestrator", "CI"]);
const PEOPLE = new Set<Actor>(["Owner", "Approver", "Admin"]);
const DEMO = "Demo data";
export const isDemo = (e: RunEvent) => e.title === DEMO;

/** The step an event belongs to, or null: it then belongs to the step of the event before it. */
function ownStep(e: RunEvent): FlowKey | null {
  const t = e.title;
  if (t === "Request sent") return "request";
  if (t.startsWith("Triage:") || t === "Rerouted to the full path") return "triage";
  if (t === "Waiting for G1" || t.startsWith("G1")) return "planApproval";
  if (t.startsWith("Verified PR") || t.startsWith("G2")) return "finalApproval";
  if (t === "Merged") return "added";
  // The deploy (kontrak G3). A test server stopped after a cancelled release stays with the release approval that asked it.
  if (t === "Deploy readiness checked" || t === "Release asked again" || t === "Test server healthy" || t === "Test server not healthy" || t === "Test server did not start") return "testServer";
  if (t === "Waiting for G3" || t === "Release not started" || t.startsWith("G3 ")) return "releaseApproval";
  if (/^(Production (not )?healthy|Live|Rolling back|Roll back asked|Rolled back|Rollback failed|Release failed)$/.test(t)) return "live";
  // The plan's first agent opens the plan; one after it (the Solution Architect) stays there by itself.
  if (t === "Step started") return e.text.startsWith("QA") ? "qa" : e.text.startsWith("Builder") ? "build" : /^(Planner|BusinessAnalyst)\b/.test(e.text) ? "plan" : null;
  switch (e.actor) {
    case "Planner": case "BusinessAnalyst": case "Architect": case "Designer": case "TestAutomation": return "plan";
    case "Builder": return "build";
    case "CI": return "checks";
    case "QA": return "qa";
    default: return null;
  }
}

/** Each non-demo event with its step, oldest first. A person's check of QA's result stands with QA and moves no step. */
export function placed(log: readonly RunEvent[]): { e: RunEvent; step: FlowKey }[] {
  let at: FlowKey = "request";
  return [...log].sort((a, b) => a.seq - b.seq).filter((e) => !isDemo(e)).map((e) => {
    if (e.review) return { e, step: "qa" };
    at = ownStep(e) ?? at;
    return { e, step: at };
  });
}

const nameOf = (names: Names, p?: string): string | null => (p ? names(p) ?? personName(p) ?? null : null);
export const whoOf = (e: RunEvent, names: Names): Who =>
  PEOPLE.has(e.actor) ? { kind: "person", name: nameOf(names, e.person), role: e.actor }
    : SYSTEM.has(e.actor) ? { kind: "system" } : { kind: "agent", actor: e.actor };

export function decisionOf(title: string): DecisionResult | null {
  // The release approval: released is an approval, cancelled a rejection; a hold decides nothing yet.
  if (title === "G3 released") return "approved";
  if (title === "G3 cancelled") return "rejected";
  if (!/^(G1|G2)\b/.test(title)) return null;
  if (/approved$/.test(title)) return "approved";
  if (/rejected$/.test(title)) return "rejected";
  if (/changes requested|rework requested/.test(title)) return "changes";
  return null;
}
/** QA's last verdict, from the run's own log. */
export const qaVerdict = (run: Pick<RunState, "log">): string | null =>
  run.log.reduce<string | null>((v, e) => /^QA verdict: (\w+)/.exec(e.title)?.[1] ?? v, null);
/** A changed file; the lines are null when nothing says how many. */
export interface ChangedFile { path: string; added: number | null; removed: number | null }
/**
 * The files the Software Engineer changed, for the Stepper and the Files tab alike: the evidence's list with its lines;
 * without one, or once the code changed after it, the files its logged edits name (none from a change set aside).
 */
export function changedFiles(log: readonly RunEvent[]): ChangedFile[] {
  const own = log.slice(log.findLastIndex((e) => /^(Rerouted|Moved) to the full path$/.test(e.title)) + 1);
  const isEdit = (e: RunEvent) => e.actor === "Builder" && e.kind === "edit" && !!e.file && !/^\.aidlc\//.test(e.file);
  const at = own.findLastIndex((e) => e.evidence), listed = own[at]?.evidence?.files ?? [];
  if (listed.length && !own.slice(at + 1).some(isEdit)) return listed.map((f) => ({ path: f.path, added: f.added, removed: f.removed }));
  return [...new Set(own.filter(isEdit).map((e) => e.file!))].map((path) => ({ path, added: null, removed: null }));
}
/** A changed file with its last change: the engine writes every one against the code as the request found it, so the last is the whole. */
export type Change = ChangedFile & { patch: string | null };
export const changesOf = (log: readonly RunEvent[]): Change[] =>
  changedFiles(log).map((f) => ({ ...f, patch: log.findLast((e) => e.kind === "edit" && e.file === f.path && e.patch !== undefined)?.patch ?? null }));
const DECISION_TONE: Record<DecisionResult, Tone> = { approved: "ok", changes: "warn", rejected: "bad" };

function outcomeOf(key: FlowKey, evs: readonly RunEvent[], run: RunState, log: readonly RunEvent[]): Outcome | null {
  // The checks' and QA's results stand in the run itself, also when the events that say them are not here.
  if (key === "checks") {
    const result = checksResult(run);
    return result === null ? null : result === "untried" ? { code: "checks", passed: false, untried: true, tone: "warn" } : { code: "checks", passed: result === "passed", tone: result === "passed" ? "ok" : "bad" };
  }
  if (key === "qa") {
    const verdict = qaVerdict(run);
    if (verdict === "PASS" && qaOnlyRead(run.log)) return { code: "verdict", verdict, onlyRead: true, tone: "warn" };
    return verdict ? { code: "verdict", verdict, tone: verdict === "PASS" ? "ok" : verdict === "FAIL" ? "bad" : "warn" } : null;
  }
  if (evs.length === 0) return null;
  const last = <T>(f: (e: RunEvent) => T | null | undefined): T | null => { for (let i = evs.length - 1; i >= 0; i--) { const v = f(evs[i]!); if (v != null) return v; } return null; };
  switch (key) {
    case "request": return { code: "sent", tone: "neutral" };
    case "triage": {
      const m = last((e) => /^Triage: (light|full) path, risk (High|Medium|Low)\b/.exec(e.title));
      const path = run.triage?.path ?? (m?.[1] as "light" | "full" | undefined);
      const risk = run.triage?.risk ?? (m?.[2] as Risk | undefined);
      return path && risk ? { code: "triage", path, risk, tone: "neutral" } : null;
    }
    case "plan": {
      const usd = evs.reduce((s, e) => s + (e.cost ?? 0), 0);
      return usd > 0 ? { code: "cost", usd, tone: "neutral" } : null;
    }
    case "planApproval": case "finalApproval": case "releaseApproval": {
      // A release turned back before it began, or asked again (PRD 19.6), is decided anew: the word before it no longer stands.
      if (key === "releaseApproval") {
        const undone = log.findLast((e) => /^(Release not started|Release asked again|G3 (released|cancelled))$/.test(e.title))?.title;
        if (undone && !undone.startsWith("G3 ")) return null;
      }
      const result = last((e) => decisionOf(e.title));
      return result ? { code: "decision", result, tone: DECISION_TONE[result] } : null;
    }
    case "build": {
      const n = changedFiles(log).length;
      return n > 0 ? { code: "files", n, tone: "neutral" } : null;
    }
    case "added": return evs.some((e) => e.title === "Merged") ? { code: "added", tone: "ok" } : null;
    case "testServer": {
      const passed = last((e) => (e.title === "Test server healthy" ? true : e.title === "Test server not healthy" || e.title === "Test server did not start" ? false : null));
      return passed == null ? null : { code: "checks", passed, tone: passed ? "ok" : "bad" };
    }
    case "live": {
      const code = last((e) => (e.title === "Rolled back" ? "rolledBack" as const : e.title === "Live" ? "live" as const : null));
      return code ? { code, tone: code === "live" ? "ok" : "bad" } : null;
    }
  }
}

/**
 * The event that says who did the step: a person's decision first, then the agent, then the system. A finished step of an
 * agent is that agent's, also when a person answered its question on the way (the plan is the System Analyst's work).
 */
function principal(evs: readonly RunEvent[], key: FlowKey, state: StepState): RunEvent | null {
  const from = (f: (e: RunEvent) => boolean) => [...evs].reverse().find(f) ?? null;
  const own = STEP_ACTOR[key];
  if (state === "done" && !PEOPLE.has(own) && !SYSTEM.has(own)) {
    const e = from((x) => x.actor === own && x.kind !== "edit") ?? from((x) => x.actor === own);
    if (e) return e;
  }
  // Then the system's own word for this step ("CI green"), not a later bookkeeping line it carried ("Work handed over").
  return from((e) => PEOPLE.has(e.actor)) ?? from((e) => !SYSTEM.has(e.actor) && e.kind !== "edit") ?? from((e) => !SYSTEM.has(e.actor))
    ?? from((e) => ownStep(e) === key && e.kind !== "command") ?? evs.at(-1) ?? null;
}

/**
 * The shared stepper's ten steps onto the nine lay ones: Verified PR folds into Final approval. The three deploy steps
 * are there only when the shared stepper has them (a run that went into the deploy).
 */
function statesOf(run: RunState): Partial<Record<FlowKey, StepState>> {
  const s = Object.fromEntries(steps(run).map((x) => [x.key, x.state])) as Record<StepKey, StepState>;
  const verified = s.verified, g2 = s.g2;
  // A product plan: documents only, so nothing is built, checked or approved a second time.
  if (run.product) return { request: s.request, triage: s.triage, plan: s.planning, planApproval: s.g1, added: s.merge };
  return {
    request: s.request, triage: s.triage, plan: s.planning, planApproval: s.g1, build: s.building, checks: s.ci, qa: s.qa,
    finalApproval: verified === "current" || verified === "stopped" ? verified : g2, added: s.merge,
    ...(s.staging ? { testServer: s.staging, releaseApproval: s.g3, live: s.live } : {}),
  };
}

/** Who works a step when it has no event yet: the shared stepper's actor for it. */
const STEP_ACTOR: Record<FlowKey, Actor> = {
  request: "Owner", triage: "Orchestrator", plan: "Planner", planApproval: "Owner", build: "Builder", checks: "CI", qa: "QA",
  finalApproval: "Approver", added: "Orchestrator", testServer: "Orchestrator", releaseApproval: "Owner", live: "Orchestrator",
};
/** The row a working stage's turn belongs to. */
const TURN_ROW: Partial<Record<RunState["stage"], FlowKey>> = { planning: "plan", building: "build", qa: "qa" };
const roleOnly = (actor: Actor): Who => PEOPLE.has(actor) ? { kind: "person", name: null, role: actor } : SYSTEM.has(actor) ? { kind: "system" } : { kind: "agent", actor };

/**
 * The nine rows, twelve for a run that went into the deploy. A step's time runs from the end of the step before (its last event) to its own last event, since an
 * agent logs only its result; the current step's runs to now. The first step starts at its own first event.
 */
export function flowRows(at: RunState, log: readonly RunEvent[], names: Names, now: number, recorded = false): FlowRow[] {
  const run = stood(at, recorded);
  const states = statesOf(run);
  const turn = turnOf(run);
  const keys = (states.testServer ? [...FLOW_KEYS, ...DEPLOY_FLOW_KEYS] : FLOW_KEYS).filter((k) => states[k]);
  // Without the deploy rows nothing can sit on one: an event that names a deploy step stays with "Added to the app".
  const all = placed(workLog(log)).map((x) => (keys.includes(x.step) ? x : { ...x, step: run.product ? "plan" as FlowKey : "added" as FlowKey })); // QA judges a product's design while it is planned
  const evsOf = (k: FlowKey) => all.filter((x) => x.step === k).map((x) => x.e);
  const byKey = new Map(keys.map((k) => [k, evsOf(k)] as const));
  // The end of the last step before `i` that has an event: where step `i` starts.
  const endBefore = (i: number): number | null => {
    for (let j = i - 1; j >= 0; j--) { const e = byKey.get(keys[j]!)!; if (e.length) return e.at(-1)!.at; }
    return null;
  };
  return keys.map((key, i) => {
    const evs = byKey.get(key)!;
    const state = states[key]!;
    if (state === "current" && dotState(run) === "queued")
      return { key, state, outcome: null, who: null, ms: null, startAt: null, cost: evs.reduce((s, e) => s + (e.cost ?? 0), 0), sentence: null, file: null, queued: true };
    const startAt = endBefore(i) ?? evs[0]?.at ?? null;
    if (evs.length === 0) {
      return state === "current"
        ? { key, state, outcome: null, who: turn && TURN_ROW[run.stage] === key ? { kind: "agent", actor: turn } : roleOnly(STEP_ACTOR[key]), ms: startAt == null ? null : Math.max(0, now - startAt), startAt, cost: 0, sentence: null, file: null }
        : { key, state, outcome: outcomeOf(key, evs, run, log), who: null, ms: null, startAt: null, cost: 0, sentence: null, file: null };
    }
    const ms = Math.max(0, (state === "current" ? now : evs.at(-1)!.at) - startAt!);
    const file = [...evs].reverse().find((e) => e.kind === "edit" && e.file)?.file ?? null;
    // The step's own agent while only the system has spoken for it ("Step started").
    const p0 = principal(evs, key, state);
    const p = state === "current" && p0 && SYSTEM.has(p0.actor) && !SYSTEM.has(STEP_ACTOR[key]) ? null : p0;
    // The agent whose turn it is works the current step, whoever spoke for it last (run #3: the UI/UX Designer, not the
    // Software Engineer, while Build began).
    if (state === "current" && turn && TURN_ROW[run.stage] === key)
      return { key, state, outcome: null, who: { kind: "agent", actor: turn } as Who, ms, startAt, cost: evs.reduce((s, e) => s + (e.cost ?? 0), 0), sentence: p0?.actor === turn ? p0.text || null : null, file: turn === "Builder" ? file : null };
    return {
      key, state, outcome: state === "current" ? null : outcomeOf(key, evs, run, log), who: p ? whoOf(p, names) : roleOnly(STEP_ACTOR[key]),
      ms, startAt, cost: evs.reduce((s, e) => s + (e.cost ?? 0), 0), sentence: p?.text || null, file,
    };
  });
}

/** The run is over: merged (a project without deploy, or a cancelled release), live, rolled back, rejected or stopped. */
export const runEnded = (stage: RunState["stage"]) => ENDED_STAGES.includes(stage);
export type ChecksKpi = { code: "none" | "locked" | "passed" | "failed" | "untried" | "documents" };
/**
 * `ended`: the run is over (merged, rejected, stopped, or only a record of one): `ms` is then how long it took, request to
 * the last event of its work (a later check of QA's result is not one). `spent` and `checks`: the run's own, whatever part of its events is here. `done`: null when a recorded
 * run's log does not say where it ended.
 */
export interface Kpis { done: number | null; total: number; ms: number; spent: number; checks: ChecksKpi; ended: boolean }

export function kpis(at: RunState, log: readonly RunEvent[], now: number, recorded = false): Kpis {
  const run = stood(at, recorded);
  const states = Object.values(statesOf(run));
  const sorted = workLog(log).sort((a, b) => a.seq - b.seq);
  const first = sorted[0]?.at ?? now, lastAt = Math.max(sorted.at(-1)?.at ?? 0, workLog(run.log).at(-1)?.at ?? 0) || now;
  let checks: ChecksKpi["code"] = "none";
  const result = checksResult(run);
  // A product's plan has no code to check.
  if (run.product) checks = "documents";
  else if (result !== null) checks = result;
  else if (run.log.some((e) => e.title === "G1 approved" || e.title === "Acceptance tests locked")) checks = "locked";
  return {
    done: placeKnown(at, recorded) ? states.filter((s) => s === "done").length : null, total: states.filter((s) => s !== "skipped").length,
    ms: Math.max(0, (runEnded(run.stage) ? lastAt : now) - first), spent: run.log.reduce((s, e) => s + (e.cost ?? 0), 0), checks: { code: checks }, ended: runEnded(run.stage),
  };
}

/**
 * The early clash warning for the G1 card (kontrak-agent-0.79 section 4): the one logged right after the plan now asked,
 * so a new plan after a change is never shown an older plan's warning.
 */
export function clashesOf(log: readonly RunEvent[]): NonNullable<RunEvent["clash"]> {
  const last = log.findLast((x) => x.clash || x.actor === "Planner");
  return last?.clash ?? [];
}

/**
 * The kinds of work on the Software Engineer's desk (pesanan C3). The sign shows while it builds, before its build event
 * exists, so the plan's short form comes first (known before it starts, and new after a replan); else its last build
 * event's, from the files it changed; else none (review C3).
 */
export function builderFields(run: RunState): PlanField[] {
  const planned = shortPlan(run.planSummary, run.baselineVersion)?.fields;
  if (planned?.length) return planned;
  return run.log.findLast((e) => e.actor === "Builder" && e.fields?.length)?.fields ?? [];
}
