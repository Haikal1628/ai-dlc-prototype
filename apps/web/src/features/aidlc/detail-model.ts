import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { shortPlan, type PlanField } from "@starterkit/shared/aidlc/plan-summary";
import { steps, type Actor, type RunState, type StepKey, type StepState } from "@starterkit/shared/aidlc/run";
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
  | { code: "triage"; path: "light" | "full"; risk: string; tone: Tone }
  | { code: "cost"; usd: number; tone: Tone }
  | { code: "decision"; result: DecisionResult; tone: Tone }
  | { code: "files"; n: number; tone: Tone }
  | { code: "checks"; passed: boolean; tone: Tone }
  | { code: "verdict"; verdict: string; tone: Tone }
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
}
export type Names = (personId: string) => string | undefined;

const SYSTEM = new Set<Actor>(["Orchestrator", "CI"]);
const PEOPLE = new Set<Actor>(["Owner", "Approver", "Admin"]);
const DEMO = "Demo data";
const isDemo = (e: RunEvent) => e.title === DEMO;

/** The step an event belongs to, or null: it then belongs to the step of the event before it. */
function ownStep(e: RunEvent): FlowKey | null {
  const t = e.title;
  if (t === "Request sent") return "request";
  if (t.startsWith("Triage:") || t === "Rerouted to the full path") return "triage";
  if (t === "Waiting for G1" || t.startsWith("G1")) return "planApproval";
  if (t.startsWith("Verified PR") || t.startsWith("G2")) return "finalApproval";
  if (t === "Merged") return "added";
  // The deploy (kontrak G3). A test server stopped after a cancelled release stays with the release approval that asked it.
  if (t === "Deploy readiness checked" || t === "Test server healthy" || t === "Test server not healthy" || t === "Test server did not start") return "testServer";
  if (t === "Waiting for G3" || t.startsWith("G3 ")) return "releaseApproval";
  if (/^(Production (not )?healthy|Live|Rolling back|Roll back asked|Rolled back|Rollback failed|Release failed)$/.test(t)) return "live";
  if (t === "Step started") return e.text.startsWith("QA") ? "qa" : e.text.startsWith("Builder") ? "build" : null;
  switch (e.actor) {
    case "Planner": case "BusinessAnalyst": case "Architect": case "Designer": case "TestAutomation": return "plan";
    case "Builder": return "build";
    case "CI": return "checks";
    case "QA": return "qa";
    default: return null;
  }
}

/** Each non-demo event with its step, oldest first. */
function placed(log: readonly RunEvent[]): { e: RunEvent; step: FlowKey }[] {
  let at: FlowKey = "request";
  return [...log].sort((a, b) => a.seq - b.seq).filter((e) => !isDemo(e)).map((e) => {
    at = ownStep(e) ?? at;
    return { e, step: at };
  });
}

const nameOf = (names: Names, p?: string): string | null => (p ? names(p) ?? personName(p) ?? null : null);
const whoOf = (e: RunEvent, names: Names): Who =>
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
/** The checks' last result, from the run's own log: its events may be only partly here. */
export function checksResult(run: Pick<RunState, "log">): boolean | null {
  const e = run.log.findLast((x) => x.title === "CI green" || x.title.startsWith("CI failed"));
  return e ? e.title === "CI green" : null;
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
const DECISION_TONE: Record<DecisionResult, Tone> = { approved: "ok", changes: "warn", rejected: "bad" };

function outcomeOf(key: FlowKey, evs: readonly RunEvent[], run: RunState, log: readonly RunEvent[]): Outcome | null {
  // The checks' and QA's results stand in the run itself, also when the events that say them are not here.
  if (key === "checks") {
    const passed = checksResult(run);
    return passed == null ? null : { code: "checks", passed, tone: passed ? "ok" : "bad" };
  }
  if (key === "qa") {
    const verdict = qaVerdict(run);
    return verdict ? { code: "verdict", verdict, tone: verdict === "PASS" ? "ok" : verdict === "FAIL" ? "bad" : "warn" } : null;
  }
  if (evs.length === 0) return null;
  const last = <T>(f: (e: RunEvent) => T | null | undefined): T | null => { for (let i = evs.length - 1; i >= 0; i--) { const v = f(evs[i]!); if (v != null) return v; } return null; };
  switch (key) {
    case "request": return { code: "sent", tone: "neutral" };
    case "triage": {
      const m = last((e) => /^Triage: (light|full) path, risk (\w+)/.exec(e.title));
      const path = run.triage?.path ?? (m?.[1] as "light" | "full" | undefined);
      const risk = run.triage?.risk ?? m?.[2];
      return path && risk ? { code: "triage", path, risk, tone: "neutral" } : null;
    }
    case "plan": {
      const usd = evs.reduce((s, e) => s + (e.cost ?? 0), 0);
      return usd > 0 ? { code: "cost", usd, tone: "neutral" } : null;
    }
    case "planApproval": case "finalApproval": case "releaseApproval": {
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

/** The event that says who did the step: a person's decision first, then the agent, then the system. */
function principal(evs: readonly RunEvent[], key: FlowKey): RunEvent | null {
  const from = (f: (e: RunEvent) => boolean) => [...evs].reverse().find(f) ?? null;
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
const roleOnly = (actor: Actor): Who => PEOPLE.has(actor) ? { kind: "person", name: null, role: actor } : SYSTEM.has(actor) ? { kind: "system" } : { kind: "agent", actor };

/**
 * The nine rows, twelve for a run that went into the deploy. A step's time runs from the end of the step before (its last event) to its own last event, since an
 * agent logs only its result; the current step's runs to now. The first step starts at its own first event.
 */
export function flowRows(at: RunState, log: readonly RunEvent[], names: Names, now: number, recorded = false): FlowRow[] {
  const run = stood(at, recorded);
  const states = statesOf(run);
  const keys = states.testServer ? [...FLOW_KEYS, ...DEPLOY_FLOW_KEYS] : FLOW_KEYS;
  // Without the deploy rows nothing can sit on one: an event that names a deploy step stays with "Added to the app".
  const all = placed(log).map((x) => (keys.includes(x.step) ? x : { ...x, step: "added" as FlowKey }));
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
    const startAt = endBefore(i) ?? evs[0]?.at ?? null;
    if (evs.length === 0) {
      return state === "current"
        ? { key, state, outcome: null, who: roleOnly(STEP_ACTOR[key]), ms: startAt == null ? null : Math.max(0, now - startAt), startAt, cost: 0, sentence: null, file: null }
        : { key, state, outcome: outcomeOf(key, evs, run, log), who: null, ms: null, startAt: null, cost: 0, sentence: null, file: null };
    }
    const ms = Math.max(0, (state === "current" ? now : evs.at(-1)!.at) - startAt!);
    // The step's own agent while only the system has spoken for it ("Step started").
    const p0 = principal(evs, key);
    const p = state === "current" && p0 && SYSTEM.has(p0.actor) && !SYSTEM.has(STEP_ACTOR[key]) ? null : p0;
    const file = [...evs].reverse().find((e) => e.kind === "edit" && e.file)?.file ?? null;
    return {
      key, state, outcome: state === "current" ? null : outcomeOf(key, evs, run, log), who: p ? whoOf(p, names) : roleOnly(STEP_ACTOR[key]),
      ms, startAt, cost: evs.reduce((s, e) => s + (e.cost ?? 0), 0), sentence: p?.text || null, file,
    };
  });
}

const ENDED = new Set<RunState["stage"]>(["merged", "rejected", "killed", "live", "rolledBack"]);
/** The run is over: merged (a project without deploy, or a cancelled release), live, rolled back, rejected or stopped. */
export const runEnded = (stage: RunState["stage"]) => ENDED.has(stage);
export type ChecksKpi = { code: "none" | "locked" | "passed" | "failed" };
/**
 * `ended`: the run is over (merged, rejected, stopped, or only a record of one): `ms` is then how long it took, request to
 * its last event. `spent` and `checks`: the run's own, whatever part of its events is here. `done`: null when a recorded
 * run's log does not say where it ended.
 */
export interface Kpis { done: number | null; total: number; ms: number; spent: number; checks: ChecksKpi; ended: boolean }

export function kpis(at: RunState, log: readonly RunEvent[], now: number, recorded = false): Kpis {
  const run = stood(at, recorded);
  const states = Object.values(statesOf(run));
  const sorted = [...log].sort((a, b) => a.seq - b.seq);
  const first = sorted[0]?.at ?? now, lastAt = Math.max(sorted.at(-1)?.at ?? 0, run.log.at(-1)?.at ?? 0) || now;
  let checks: ChecksKpi["code"] = "none";
  const passed = checksResult(run);
  if (passed !== null) checks = passed ? "passed" : "failed";
  else if (run.log.some((e) => e.title === "G1 approved" || e.title === "Acceptance tests locked")) checks = "locked";
  return {
    done: placeKnown(at, recorded) ? states.filter((s) => s === "done").length : null, total: states.filter((s) => s !== "skipped").length,
    ms: Math.max(0, (ENDED.has(run.stage) ? lastAt : now) - first), spent: run.log.reduce((s, e) => s + (e.cost ?? 0), 0), checks: { code: checks }, ended: ENDED.has(run.stage),
  };
}

export type DocKey = "request" | "baseline" | "spec" | "tests";
export interface ActivityEntry {
  seq: number; at: number; actor: Actor; title: string; text: string; who: Who; basis: RunEvent["basis"]; kind: RunEvent["kind"];
  step: FlowKey; cost: number; decision: DecisionResult | null; docs: DocKey[]; file: string | null;
  /** An edit line: every file of the agent's edits in a row (one line, opening to the list); else empty. */
  files: string[];
  /** Plumbing (branch, apply, gate, a step starting, a hand-over, a command line): folded under "Show system steps". */
  system: boolean;
}
/** What means something to a person (design, 18 Dec 2026): besides a person's or an agent's own event, these system words. */
/** The deploy's own outcomes too (kontrak G3): whether the test server is healthy, the release live, taken back or failed. */
const FOR_PEOPLE = /^(Triage:|CI green|CI failed|QA verdict|Run parked|Merged$|Over the cost cap|Test server (healthy|not healthy|did not start)$|Production not healthy$|Live$|Rolled back$|Release cancelled$|Rollback failed$|Release failed$)/;
const isSystemStep = (e: RunEvent) => SYSTEM.has(e.actor) && !FOR_PEOPLE.test(e.title);
function docsOf(title: string): DocKey[] {
  const d: DocKey[] = [];
  if (/^Request snapshot/.test(title)) d.push("request");
  if (/Goal Baseline/.test(title)) d.push("baseline");
  if (/\bspec\b/i.test(title)) d.push("spec");
  if (/acceptance tests/i.test(title) && !/locked/.test(title)) d.push("tests");
  return d;
}

/**
 * One line per event, oldest first; the demo marker becomes a flag for the card's header, not a row. One agent's edits
 * in a row become one line with their files; plumbing is marked `system` (kept, shown on request).
 */
export function activityEntries(log: readonly RunEvent[], names: Names): { demo: boolean; rows: ActivityEntry[] } {
  const rows: ActivityEntry[] = [];
  for (const { e, step } of placed(log)) {
    const last = rows.at(-1);
    if (e.kind === "edit" && e.file && last?.kind === "edit" && last.actor === e.actor && last.step === step) {
      if (!last.files.includes(e.file)) last.files.push(e.file);
      last.at = e.at;
      continue;
    }
    rows.push({
      seq: e.seq, at: e.at, actor: e.actor, title: e.title, text: e.text, who: whoOf(e, names), basis: e.basis, kind: e.kind, step,
      cost: e.cost ?? 0, decision: decisionOf(e.title), docs: docsOf(e.title), file: e.file ?? null,
      files: e.kind === "edit" && e.file ? [e.file] : [], system: isSystemStep(e),
    });
  }
  return { demo: log.some(isDemo), rows };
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
