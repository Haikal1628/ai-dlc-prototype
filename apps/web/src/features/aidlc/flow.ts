/**
 * AI-DLC run flow in the browser: the simulation around the shared state machine (@starterkit/shared/aidlc/run).
 *
 * The rules, limits, gates and log texts live in the shared package, the same one the agent engine uses. This file
 * only adds what the simulation needs: the World kept in this browser, the clock (an agent or system step ends on
 * its own after DUR[stage]), simulated costs, and Scenarios (FR-UI-16) that decide each step's outcome, never at
 * random, so every path can be shown on demand. Nothing runs for real, and every screen says so.
 */
import {
  ACTORS, BLOCKED_BY, PARK_CAUSES, POLICY, ROLES, STAGES, answerQuestion as answerRun, askQuestion, blockReason as runBlockReason,
  buildReady, ciResult, decideG1 as g1Run, decideG2 as g2Run, effectApplied, type Effect, decideParked as parkedRun, gateTimeout, intakeDone, newRun, planReady, qaResult,
  triaged, type Models, type BlockedBy, type Decision, type LogEv, type Policy, type Question, type Role, type RunState, type Stage, type Verdict,
} from "@starterkit/shared/aidlc/run";

export {
  ACTORS, AGENTS, BLOCKED_BY, PARK_CAUSES, POLICY, ROLES, STAGES, isAgentActor, isPersonActor, limits, runCost, status, steps, triage, waitingOn,
} from "@starterkit/shared/aidlc/run";
export type {
  Actor, Agent, BlockedBy, Decision, Limit, LogEv, Meter, ParkCause, Path, Policy, Question, Risk, Role, Stage, StatusKind, Step, StepKey,
  StepState, Triage, Verdict, Viewer,
} from "@starterkit/shared/aidlc/run";

export const SCENARIOS = ["none", "ciFailOnce", "ciFailTwice", "qaFailAlways", "qaInconclusive", "qaBlocked", "qaBlockedSpec", "g1Timeout", "g2Timeout", "question"] as const;
export type Scenario = (typeof SCENARIOS)[number];

/** The two people of the team (fictional): Rina the PM, Dimas the developer. Either may hold any role in the simulation. */
/** Three people in the simulation (kept as before PRD 0.78 removed the two-Approver rule). */
export type Person = "Rina" | "Dimas" | "Eko";
export const PEOPLE: Record<Person, string> = { Rina: "PM", Dimas: "Developer", Eko: "Tech lead" };
export const PERSONS = Object.keys(PEOPLE) as Person[];

/** Simulated model and effort per agent role (TR-12). Labelled as simulation wherever shown. */
export const MODELS: Models = {
  Planner: "claude-opus-5-5 · effort high",
  Builder: "claude-sonnet-5-5 · effort medium, high on retry",
  QA: "claude-opus-5-5 · effort high",
};

export interface Run extends RunState { requester: Person; scenario: Scenario }
export interface Draft { title: string; text: string }
export interface SimViewer { person: Person; role: Role }
/** `scenario`: the failure the next sent run will play (Admin > Simulation settings). */
export interface World { runs: Run[]; next: number; draft: Draft | null; viewer: SimViewer; scenario: Scenario }

export const TITLE_MAX = 120;
export const TEXT_MAX = 2000;
const FIRST = 101;

export const emptyWorld = (): World => ({ runs: [], next: FIRST, draft: null, viewer: { person: "Rina", role: "Owner" }, scenario: "none" });
export const setViewer = (w: World, viewer: SimViewer): World =>
  w.viewer.person === viewer.person && w.viewer.role === viewer.role ? w : { ...w, viewer };
export const setScenario = (w: World, scenario: Scenario): World => (w.scenario === scenario ? w : { ...w, scenario });
/** Why the person using the app may not take this decision now, or null when they may. */
export const blockReason = (w: World, r: Run, d: Decision) => runBlockReason(w.viewer, r, d);

/** How long each agent or system step takes in the simulation (ms). Steps of people have none: they wait. */
export const DUR: Partial<Record<Stage, number>> = { intake: 2000, triage: 2000, planning: 8000, building: 9000, ci: 4000, qa: 6000 };
export const isAuto = (s: Stage) => DUR[s] != null;

// ---------------------------------------------------------------- the simulated outcome of each step

/** Simulated cost (USD) of one agent step; a retry runs at high effort and costs more (cascade, §7). */
const COST = { planning: 0.42, buildMedium: 0.38, buildHigh: 0.71, qa: 0.29 };
const QUESTION: Question = { text: "Who should be able to use this?", options: ["All signed-in users", "Admins only", "Roles an admin sets"], blocking: true };
const DEFAULTS = ["\"Should this be logged in the activity log?\" Default from the Goal Baseline: yes."];
const asks = (r: Run) => r.scenario === "question" && !r.question?.answer;

function ciFails(r: Run): boolean {
  if (r.scenario === "ciFailOnce") return r.ci < 1;
  if (r.scenario === "ciFailTwice") return r.ci < 2;
  return false;
}
function qaVerdict(r: Run): Verdict {
  if (r.scenario === "qaFailAlways") return "FAIL";
  if (r.scenario === "qaInconclusive") return "INCONCLUSIVE";
  if (r.scenario === "qaBlocked" || r.scenario === "qaBlockedSpec") return "BLOCKED";
  return "PASS";
}

/** One agent or system step ending at `at`: its scenario's outcome fed to the shared state machine. */
function finish(r: Run, at: number, p: Policy): Run {
  switch (r.stage) {
    case "intake": return intakeDone(r, at);
    case "triage": return triaged(r, at);
    case "planning":
      if (!r.replanning && asks(r)) return askQuestion(r, "Planner", QUESTION, at);
      return planReady(r, at, { cost: COST.planning, ms: DUR.planning! }, DEFAULTS);
    case "building": {
      if (r.triage?.path === "light" && asks(r)) return askQuestion(r, "Builder", QUESTION, at);
      const high = r.ci > 0 || r.reworks > 0 || r.replans > 0;
      return buildReady(r, at, { cost: high ? COST.buildHigh : COST.buildMedium, ms: DUR.building! });
    }
    case "ci": return ciResult(r, !ciFails(r), at, DUR.ci!, p);
    case "qa": {
      const v = qaVerdict(r);
      const by: BlockedBy | undefined = v !== "BLOCKED" ? undefined : r.scenario === "qaBlockedSpec" ? "lockedTest" : "technical";
      const note = by === "lockedTest" ? "The work needs a change to a locked acceptance test, which only a person may allow."
        : by === "technical" ? "QA has no access to the preview environment." : undefined;
      return qaResult(r, v, at, { cost: COST.qa, ms: DUR.qa! }, p, by, note);
    }
    default: return r;
  }
}

/** The moment a waiting run's simulated gate SLA ends, or null (only the timeout scenarios have one). */
function timeoutAt(r: Run, p: Policy): number | null {
  // Escalated to the project Admin at one SLA, parked at two (PRD §4.4).
  if (r.stage === "g1" && r.scenario === "g1Timeout") return r.at + p.gateTimeoutMs * (r.escalated ? 2 : 1);
  if (r.stage === "verified" && r.scenario === "g2Timeout" && !r.escalated) return r.at + p.gateTimeoutMs;
  return null;
}

/** Every step whose time has come, oldest first; the same World back when nothing changed. */
export function tick(w: World, now: number, p: Policy = POLICY): World {
  let changed = false;
  const runs = w.runs.map((r0) => {
    let r = r0;
    for (let guard = 0; guard < 40; guard++) {
      if (isAuto(r.stage) && now >= r.at + DUR[r.stage]!) { r = finish(r, r.at + DUR[r.stage]!, p); changed = true; continue; }
      const t = timeoutAt(r, p);
      if (t != null && now >= t) { r = gateTimeout(r, t); changed = true; continue; }
      break;
    }
    return r;
  });
  return changed ? { ...w, runs } : w;
}
/** 0..1 of the current agent or system step; null while a person is awaited. */
export function stepProgress(r: Run, now: number): number | null {
  const d = DUR[r.stage];
  return d == null ? null : Math.min(1, Math.max(0, (now - r.at) / d));
}

// ---------------------------------------------------------------- actions

export const PATHS = { overview: "/aidlc", inbox: "/aidlc/inbox", list: "/aidlc/requests", new: "/aidlc/requests/new" } as const;
export const href = {
  request: (id: number) => `/aidlc/requests/${id}`,
  g1: (id: number) => `/aidlc/requests/${id}/g1`,
  g2: (id: number) => `/aidlc/requests/${id}/g2`,
  parked: (id: number) => `/aidlc/requests/${id}/parked`,
  questions: (id: number) => `/aidlc/requests/${id}/questions`,
};
export const ref = (r: Run) => `#${r.id}`;
export const find = (w: World, id: number) => w.runs.find((r) => r.id === id) ?? null;

export interface Outcome { world: World; flash: string; go: string; bad?: boolean }
const put = (w: World, r: Run): World => ({ ...w, runs: w.runs.map((x) => (x.id === r.id ? r : x)) });
const out = (w: World, r: Run, flash: string, bad = false): Outcome => ({ world: put(w, r), flash, go: href.request(r.id), ...(bad ? { bad } : {}) });
/**
 * The simulation's worker: a decision's git effect (locking the acceptance tests, merging) is applied at once, on a made-up
 * commit, with the same events the engine writes; a real run waits for the worker and shows "Applying the decision".
 */
function settle(r: Run, at: number): Run {
  const a = r.applying;
  if (!a) return r;
  const sha = `${r.id.toString(16).padStart(4, "0")}${(r.log.length * 2654435761 >>> 0).toString(16).padStart(8, "0")}`.padEnd(40, "0");
  return effectApplied(r, { kind: a.kind, sha }, at);
}
/** A stored pending effect, or null when it is not one. */
function effectOf(v: unknown): Effect | null {
  if (!v || typeof v !== "object") return null;
  const e = v as { kind?: unknown; version?: unknown; sha?: unknown; by?: unknown };
  const by = typeof e.by === "string" ? str(e.by, 80) : "";
  if (e.kind === "start") return { kind: "start" };
  if (e.kind === "rebase") return { kind: "rebase" };
  if (e.kind === "lock" && by) return { kind: "lock", version: typeof e.version === "string" ? str(e.version, 80) : null, by };
  if (e.kind === "merge" && by) return { kind: "merge", sha: typeof e.sha === "string" ? str(e.sha, 80) : null, by };
  // The deploy's steps (kontrak G3): kept as stored, so a run at the test server or releasing still reads as working.
  const sha = typeof e.sha === "string" ? str(e.sha, 80) : null;
  const ready = (v as { ready?: unknown }).ready === true;
  if (e.kind === "staging") return { kind: "staging", ready, sha };
  if (e.kind === "release" && by) return { kind: "release", by, sha };
  if (e.kind === "rollback") return { kind: "rollback", by: by || null };
  if (e.kind === "stopStaging" && by) return { kind: "stopStaging", by };
  return null;
}

export function requestErrors(d: Draft): Partial<Record<keyof Draft, string>> {
  const e: Partial<Record<keyof Draft, string>> = {};
  if (!d.title.trim()) e.title = "Enter a title: one sentence on what is needed.";
  else if (d.title.length > TITLE_MAX) e.title = `Use at most ${TITLE_MAX} characters for the title.`;
  if (d.text.trim().length < 20) e.text = "Describe the need in at least one sentence (20 characters): who, what, and when it counts as done.";
  else if (d.text.length > TEXT_MAX) e.text = `Use at most ${TEXT_MAX} characters for the description.`;
  return e;
}

export function submitRequest(w: World, d: Draft, now: number): Outcome | null {
  if (w.viewer.role !== "Owner" || Object.keys(requestErrors(d)).length) return null;
  const id = w.next;
  const base = newRun({ id, title: d.title, text: d.text, requester: w.viewer.person, at: now, models: MODELS, policy: POLICY });
  const scenarioEv: LogEv[] = w.scenario === "none" ? [] : [{ actor: "Orchestrator", title: "Simulation scenario set", text: `This run plays the scenario "${w.scenario}".`, at: now }];
  const r: Run = { ...base, requester: w.viewer.person, scenario: w.scenario, log: [...base.log, ...scenarioEv] };
  return {
    world: { ...w, runs: [...w.runs, r], next: id + 1, draft: null, scenario: "none" },
    flash: `Request #${id} sent. The Orchestrator is triaging it.`, go: href.request(id),
  };
}
export const saveDraft = (w: World, d: Draft): Outcome => ({
  world: { ...w, draft: { title: d.title.slice(0, TITLE_MAX), text: d.text.slice(0, TEXT_MAX) } },
  flash: "Draft saved in this browser. It is not sent yet.", go: PATHS.new,
});
export const dropDraft = (w: World): Outcome => ({ world: { ...w, draft: null }, flash: "Draft deleted. Nothing was sent.", go: PATHS.new });

export function answerQuestion(w: World, id: number, answer: string, now: number): Outcome | null {
  const r = find(w, id), nr = r && answerRun(r, w.viewer, answer, now);
  return nr ? out(w, nr, `Answer saved. Run ${ref(nr)} goes on.`) : null;
}
export function decideG1(w: World, id: number, d: "approve" | "change" | "reject", reason: string, now: number): Outcome | null {
  const r = find(w, id), nr0 = r && g1Run(r, w.viewer, d, reason, now), nr = nr0 && settle(nr0, now);
  if (!nr) return null;
  if (d === "approve") return out(w, nr, `Plan approved for ${ref(nr)}. The Software Engineer starts.`);
  if (d === "change") return out(w, nr, `Changes requested for ${ref(nr)}. The System Analyst revises it.`);
  return out(w, nr, `${ref(nr)} rejected. Agents stopped.`, true);
}
export function decideG2(w: World, id: number, d: "approve" | "rework" | "reject", reason: string, now: number, p: Policy = POLICY): Outcome | null {
  const r = find(w, id), nr0 = r && g2Run(r, w.viewer, d, reason, now, p), nr = nr0 && settle(nr0, now);
  if (!nr) return null;
  if (nr.stage === "merged") return out(w, nr, `G2 approved. ${ref(nr)} is merged.`);
  if (nr.stage === "parked") return out(w, nr, `Rework limit used up. ${ref(nr)} is parked.`, true);
  if (nr.stage === "building") return out(w, nr, `Rework requested for ${ref(nr)}.`);
  return out(w, nr, `${ref(nr)} rejected. Agents stopped.`, true);
}
/** A person acts on a parked run; a resumed run plays no scenario again. */
export function decideParked(w: World, id: number, d: "resume" | "replan" | "close", reason: string, now: number): Outcome | null {
  const r = find(w, id), nr0 = r && parkedRun(r, w.viewer, d, reason, now);
  if (!nr0) return null;
  if (d === "close") return out(w, nr0, `${ref(nr0)} closed.`, true);
  const nr: Run = { ...nr0, scenario: "none" };
  return out(w, nr, d === "replan" ? `Replan started for ${ref(nr)}.` : `${ref(nr)} resumed.`);
}

// ---------------------------------------------------------------- storage

const STAGE_SET = new Set<string>(STAGES);
const str = (x: unknown, n: number) => (typeof x === "string" ? x.slice(0, n) : "");
const num = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) ? x : d);
const oneOf = <T extends string>(x: unknown, all: readonly T[], d: T): T => ((all as readonly unknown[]).includes(x) ? (x as T) : d);
const person = (x: unknown): Person => oneOf(x, PERSONS, "Rina");

function parseEv(x: unknown): LogEv | null {
  if (!x || typeof x !== "object") return null;
  const e = x as Partial<LogEv>;
  if (typeof e.title !== "string" || typeof e.at !== "number" || !(ACTORS as readonly unknown[]).includes(e.actor)) return null;
  const out: LogEv = { actor: e.actor!, title: e.title, text: str(e.text, 1000), at: e.at };
  if (e.person) out.person = person(e.person);
  if (typeof e.cost === "number") out.cost = e.cost;
  if (typeof e.ms === "number") out.ms = e.ms;
  if (typeof e.model === "string") out.model = str(e.model, 100);
  return out;
}
function parseRun(x: unknown): Run | null {
  if (!x || typeof x !== "object") return null;
  const r = x as Partial<Run>;
  if (!Number.isInteger(r.id) || !STAGE_SET.has(r.stage as string)) return null;
  const title = str(r.title, TITLE_MAX), text = str(r.text, TEXT_MAX);
  if (!title || !text) return null;
  const stage = (s: unknown): Stage | null => (STAGE_SET.has(s as string) ? (s as Stage) : null);
  const t = r.triage && typeof r.triage === "object" ? r.triage : null;
  const q = r.question && typeof r.question === "object" && Array.isArray(r.question.options) ? r.question : null;
  const question: Question | null = q ? { text: str(q.text, 200), options: q.options.filter((o): o is string => typeof o === "string"), blocking: q.blocking === true } : null;
  if (question && typeof q?.answer === "string") question.answer = q.answer;
  return {
    id: r.id!, title, text, requester: person(r.requester), created: num(r.created, 0), stage: r.stage as Stage, at: num(r.at, 0),
    triage: t ? { path: oneOf(t.path, ["light", "full"] as const, "full"), risk: oneOf(t.risk, ["High", "Medium", "Low"] as const, "Medium"), rule: str(t.rule, 300) } : null,
    scenario: oneOf(r.scenario, SCENARIOS, "none"),
    ci: num(r.ci, 0), reworks: num(r.reworks, 0), replans: num(r.replans, 0), replanning: r.replanning === true,
    verdict: r.verdict ? oneOf(r.verdict, ["PASS", "FAIL", "INCONCLUSIVE", "BLOCKED"] as const, "INCONCLUSIVE") : null,
    totals: { ci: num(r.totals?.ci, num(r.ci, 0)), reworks: num(r.totals?.reworks, num(r.reworks, 0)), replans: num(r.totals?.replans, num(r.replans, 0)) },
    parkCause: r.parkCause ? oneOf(r.parkCause, PARK_CAUSES, "blocked") : null,
    blockedBy: r.blockedBy ? oneOf(r.blockedBy, BLOCKED_BY, "technical") : null,
    escalated: r.escalated === true, question,
    baselineVersion: typeof r.baselineVersion === "string" ? str(r.baselineVersion, 80) : null,
    reviewSha: typeof r.reviewSha === "string" ? str(r.reviewSha, 80) : null,
    costLowerBound: r.costLowerBound === true, applying: effectOf(r.applying),
    resume: stage(r.resume), from: stage(r.from), closed: r.closed === true,
    models: { ...MODELS, ...(r.models && typeof r.models === "object" ? r.models : {}) },
    policyVersion: str(r.policyVersion, 40) || POLICY.version,
    log: Array.isArray(r.log) ? r.log.map(parseEv).filter((e): e is LogEv => e !== null) : [],
  };
}
/** A stored world from another build loses what does not parse rather than being half-read. */
export function parseWorld(raw: unknown): World | null {
  if (!raw || typeof raw !== "object") return null;
  const w = raw as Partial<World>;
  if (!Array.isArray(w.runs)) return null;
  const runs = w.runs.map(parseRun).filter((r): r is Run => r !== null);
  const d = w.draft && typeof w.draft === "object" ? { title: str(w.draft.title, TITLE_MAX), text: str(w.draft.text, TEXT_MAX) } : null;
  const v = w.viewer && typeof w.viewer === "object" ? w.viewer : null;
  return {
    runs, next: Math.max(num(w.next, FIRST), ...runs.map((r) => r.id + 1)), draft: d,
    viewer: { person: person(v?.person), role: oneOf(v?.role, ROLES, "Owner") }, scenario: oneOf(w.scenario, SCENARIOS, "none"),
  };
}
