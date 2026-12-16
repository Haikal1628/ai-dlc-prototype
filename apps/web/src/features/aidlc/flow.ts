/**
 * AI-DLC run flow (PRD v0.6 §5-§7): the state machine of one request, pure TypeScript, no React.
 *
 * A request is triaged to the light path (Builder, CI, QA, G2) or the full path (Planner, G1, then the same).
 * The store keeps a World in this browser and calls tick() every second: an agent or system step ends on its own after
 * DUR[stage]; a person's step waits. Limits come from POLICY (CI 2, rework 2, replan 1); past them a run is parked and a
 * person decides. Nothing runs for real: agents, CI and the repo are simulated, and every value here says so on screen.
 *
 * Failures are injected per run with a Scenario (FR-UI-16), never at random, so every path can be shown on demand.
 */

export const STAGES = ["intake", "triage", "planning", "g1", "needsInput", "building", "ci", "qa", "verified", "merged", "parked", "rejected", "killed"] as const;
export type Stage = (typeof STAGES)[number];
export type Role = "Owner" | "Approver" | "Admin";
export type Agent = "Planner" | "Builder" | "QA";
export type System = "Orchestrator" | "CI";
export type Actor = Role | Agent | System;
export type Person = "Rina" | "Dimas";
export type Path = "light" | "full";
export type Risk = "High" | "Medium" | "Low";
export type Verdict = "PASS" | "FAIL" | "INCONCLUSIVE" | "BLOCKED";
export type ParkCause = "ciLimit" | "qaLimit" | "reworkRequestLimit" | "inconclusive" | "blocked" | "g1Timeout";
export const PARK_CAUSES: readonly ParkCause[] = ["ciLimit", "qaLimit", "reworkRequestLimit", "inconclusive", "blocked", "g1Timeout"];
/** What a BLOCKED verdict waits on. Spec, scope and a locked-test change are business calls (Owner); access and technical ones are the Approver's. */
export type BlockedBy = "spec" | "scope" | "lockedTest" | "access" | "technical";
export const BLOCKED_BY: readonly BlockedBy[] = ["spec", "scope", "lockedTest", "access", "technical"];
const OWNER_BLOCKS: readonly BlockedBy[] = ["spec", "scope", "lockedTest"];
export const SCENARIOS = ["none", "ciFailOnce", "ciFailTwice", "qaFailAlways", "qaInconclusive", "qaBlocked", "qaBlockedSpec", "g1Timeout", "g2Timeout", "question"] as const;
export type Scenario = (typeof SCENARIOS)[number];

export const ROLES: readonly Role[] = ["Owner", "Approver", "Admin"];
export const AGENTS: readonly Agent[] = ["Planner", "Builder", "QA"];
export const isPersonActor = (a: Actor): a is Role => (ROLES as readonly string[]).includes(a);
export const isAgentActor = (a: Actor): a is Agent => (AGENTS as readonly string[]).includes(a);

/** The two people of the team (fictional): Rina the PM, Dimas the developer. Either may hold any role in the simulation. */
export const PEOPLE: Record<Person, string> = { Rina: "PM", Dimas: "Developer" };
export const PERSONS = Object.keys(PEOPLE) as Person[];

export interface Policy { version: string; ci: number; rework: number; replan: number; gateTimeoutMs: number }
/** Run limits (PRD §7). gateTimeoutMs is the simulated gate SLA, used only by the timeout scenarios: the real SLA is [TBD] (§6). */
export const POLICY: Policy = { version: "sim-policy-1", ci: 2, rework: 2, replan: 1, gateTimeoutMs: 20_000 };

/** Simulated model and effort per agent role (TR-12). Labelled as simulation wherever shown. */
export const MODELS: Record<Agent, string> = {
  Planner: "claude-opus-5-5 · effort high",
  Builder: "claude-sonnet-5-5 · effort medium, high on retry",
  QA: "claude-opus-5-5 · effort high",
};

export interface LogEv { actor: Actor; person?: Person; title: string; text: string; at: number; cost?: number; ms?: number }
export interface Triage { path: Path; risk: Risk; rule: string }
export interface Question { text: string; options: string[]; blocking: boolean; answer?: string }
export interface Run {
  id: number;
  title: string;
  text: string;
  requester: Person;
  created: number;
  stage: Stage;
  /** When the current stage began (ms). */
  at: number;
  triage: Triage | null;
  scenario: Scenario;
  ci: number;
  reworks: number;
  replans: number;
  /** The planning step under way is a replan: it goes straight to the Builder, the agreed baseline is unchanged. */
  replanning: boolean;
  /** Attempts across every resume, for the log and the Cost tab (TR-05, TR-06): limits reset, totals never do. */
  totals: { ci: number; reworks: number; replans: number };
  verdict: Verdict | null;
  parkCause: ParkCause | null;
  blockedBy: BlockedBy | null;
  escalated: boolean;
  question: Question | null;
  /** Where a run waiting for input goes back to once answered. */
  resume: Stage | null;
  /** The stage a parked, rejected or killed run stopped at. */
  from: Stage | null;
  closed: boolean;
  models: Record<Agent, string>;
  policyVersion: string;
  log: LogEv[];
}
export interface Draft { title: string; text: string }
export interface Viewer { person: Person; role: Role }
/** `scenario`: the failure the next sent run will play (Admin > Simulation settings). */
export interface World { runs: Run[]; next: number; draft: Draft | null; viewer: Viewer; scenario: Scenario }

export const TITLE_MAX = 120;
export const TEXT_MAX = 2000;
const FIRST = 101;

export const emptyWorld = (): World => ({ runs: [], next: FIRST, draft: null, viewer: { person: "Rina", role: "Owner" }, scenario: "none" });
export const setViewer = (w: World, viewer: Viewer): World =>
  w.viewer.person === viewer.person && w.viewer.role === viewer.role ? w : { ...w, viewer };
export const setScenario = (w: World, scenario: Scenario): World => (w.scenario === scenario ? w : { ...w, scenario });

/** How long each agent or system step takes in the simulation (ms). Steps of people have none: they wait. */
export const DUR: Partial<Record<Stage, number>> = { intake: 2000, triage: 2000, planning: 8000, building: 9000, ci: 4000, qa: 6000 };
export const isAuto = (s: Stage) => DUR[s] != null;

// ---------------------------------------------------------------- triage (PRD §5.2)

/** The simulated rubric. The real rubric is [TBD] by the team; the rule that decided is always shown (TR-03). */
const HIGH = /\b(login|sign ?in|masuk|password|sandi|pin|otp|auth\w*|biometric|face ?id|token|pay\w*|bayar|pembayaran|transfer|saldo|rekening|delete|hapus|permission|izin|hak akses|security|keamanan|encrypt\w*|enkripsi|nik|personal data|data pribadi|migrat\w*|migrasi)\b/i;
const LOW = /\b(typo|text|teks|copy|label|colou?r|warna|icon|ikon|tooltip|font|spacing|spasi|margin|wording|ejaan)\b/i;
const BUG = /\b(bug|crash\w*|error|broken|rusak|fix|perbaiki|tidak bisa|gak bisa)\b/i;

export function triage(title: string, text: string): Triage {
  const all = `${title} ${text}`;
  const high = all.match(HIGH);
  if (high) return { path: "full", risk: "High", rule: `High-risk category: mentions "${high[0].toLowerCase()}". High risk always takes the full path.` };
  const low = all.match(LOW);
  if (low) return { path: "light", risk: "Low", rule: `Small change: only "${low[0].toLowerCase()}", behaviour stays the same.` };
  const bug = all.match(BUG);
  if (bug) return { path: "light", risk: "Medium", rule: `Small bug fix: mentions "${bug[0].toLowerCase()}", no high-risk category.` };
  return { path: "full", risk: "Medium", rule: "Business feature: changes behaviour, so it needs a Goal Baseline and G1." };
}

// ---------------------------------------------------------------- who decides

/** The role whose turn it is, or null while agents work or after the run ended. */
export function waitingOn(r: Run): Role | null {
  if (r.stage === "g1" || r.stage === "needsInput") return "Owner";
  if (r.stage === "verified") return "Approver";
  if (r.stage === "parked") {
    const business = r.parkCause === "g1Timeout" || (r.parkCause === "blocked" && r.blockedBy != null && OWNER_BLOCKS.includes(r.blockedBy));
    return business ? "Owner" : "Approver";
  }
  return null;
}
export type Decision = "g1" | "g2" | "answer" | "parked";
const GATE_STAGE: Record<Decision, Stage> = { g1: "g1", g2: "verified", answer: "needsInput", parked: "parked" };
const NOT_AT: Record<Decision, string> = {
  g1: "This run is not waiting for G1.",
  g2: "This run is not waiting for G2.",
  answer: "This run has no open question.",
  parked: "This run is not parked.",
};
/** Why the viewer may not take this decision now, or null when they may (FR-UI-02, FR-UI-03, §12.3). */
export function blockReason(w: World, r: Run, d: Decision): string | null {
  if (r.stage !== GATE_STAGE[d]) return NOT_AT[d];
  const { role, person } = w.viewer;
  if (d === "g1" && role !== "Owner") return `G1 is decided by an Owner. You are viewing as ${role}.`;
  if (d === "answer" && role !== "Owner") return `Questions are answered by an Owner. You are viewing as ${role}.`;
  if (d === "parked") {
    const by = waitingOn(r)!;
    return role === by ? null : `This parked run is decided by an ${by}. You are viewing as ${role}.`;
  }
  if (d === "g2") {
    if (role !== "Approver") return `G2 is decided by an Approver. You are viewing as ${role}.`;
    if (person === r.requester) return "You requested this run, so G2 must be decided by another Approver (separation of duties).";
  }
  return null;
}

// ---------------------------------------------------------------- reading a run

export interface Limit { used: number; max: number }
export function limits(r: Run, p: Policy = POLICY): { ci: Limit; rework: Limit; replan: Limit } {
  return {
    ci: { used: r.ci, max: p.ci },
    rework: { used: r.reworks, max: p.rework },
    replan: { used: r.replans, max: r.triage?.path === "light" ? 0 : p.replan },
  };
}
export const runCost = (r: Run) => r.log.reduce((n, e) => n + (e.cost ?? 0), 0);

export type StatusKind = "working" | "waiting" | "parked" | "done" | "rejected";
export function status(r: Run): { kind: StatusKind; label: string } {
  switch (r.stage) {
    case "intake": case "triage": return { kind: "working", label: "Orchestrator is triaging" };
    case "planning": return { kind: "working", label: r.replanning ? "Planner is replanning" : "Planner is writing the Goal Baseline" };
    case "building": return { kind: "working", label: r.reworks || r.ci ? "Builder is fixing the code" : "Builder is writing code" };
    case "ci": return { kind: "working", label: "CI is running" };
    case "qa": return { kind: "working", label: "QA is checking the work" };
    case "g1": return { kind: "waiting", label: "Waiting for an Owner (G1)" };
    case "needsInput": return { kind: "waiting", label: "Waiting for an Owner's answer" };
    case "verified": return { kind: "waiting", label: r.escalated ? "Waiting for an Approver (G2), escalated" : "Waiting for an Approver (G2)" };
    case "parked": return { kind: "parked", label: "Parked" };
    case "merged": return { kind: "done", label: "Merged" };
    case "rejected": return { kind: "rejected", label: r.closed ? "Closed" : "Rejected" };
    case "killed": return { kind: "rejected", label: "Stopped by kill switch" };
  }
}

export type StepKey = "request" | "triage" | "planning" | "g1" | "building" | "ci" | "qa" | "verified" | "g2" | "merge";
export type StepState = "done" | "current" | "todo" | "skipped" | "stopped";
export interface Step { key: StepKey; label: string; actor: Actor; state: StepState; count?: string }
const STEP_DEFS: readonly [StepKey, string, Actor][] = [
  ["request", "Request", "Owner"], ["triage", "Triage", "Orchestrator"], ["planning", "Planner", "Planner"], ["g1", "G1", "Owner"],
  ["building", "Builder", "Builder"], ["ci", "CI", "CI"], ["qa", "QA", "QA"], ["verified", "Verified PR", "Orchestrator"],
  ["g2", "G2", "Approver"], ["merge", "Merge", "Orchestrator"],
];
const STEP_AT: Partial<Record<Stage, number>> = { intake: 1, triage: 1, planning: 2, g1: 3, building: 4, ci: 5, qa: 6, verified: 8, merged: 10 };
/** The stepper of §12.5: every step with its state and limit counter; the light path shows Planner and G1 as skipped. */
export function steps(r: Run, p: Policy = POLICY): Step[] {
  const stopped = r.stage === "parked" || r.stage === "rejected" || r.stage === "killed";
  const here = r.stage === "needsInput" ? r.resume : stopped ? r.from : r.stage;
  const at = (here && STEP_AT[here]) ?? 0;
  const light = r.triage?.path === "light";
  const l = limits(r, p);
  return STEP_DEFS.map(([key, label, actor], i) => {
    let state: StepState = i < at ? "done" : i === at ? (stopped ? "stopped" : "current") : "todo";
    if (light && (key === "planning" || key === "g1")) state = "skipped";
    const count = key === "ci" ? `CI ${l.ci.used}/${l.ci.max}` : key === "building" ? `Rework ${l.rework.used}/${l.rework.max}`
      : key === "planning" && !light ? `Replan ${l.replan.used}/${l.replan.max}` : undefined;
    return count ? { key, label, actor, state, count } : { key, label, actor, state };
  });
}

// ---------------------------------------------------------------- the clock

const ev = (actor: Actor, title: string, text: string, at: number, extra: Partial<LogEv> = {}): LogEv => ({ actor, title, text, at, ...extra });
const enter = (r: Run, stage: Stage, at: number, ...log: LogEv[]): Run => ({ ...r, stage, at, log: [...r.log, ...log] });
const park = (r: Run, cause: ParkCause, at: number, why: string, escalated = r.escalated): Run =>
  enter({ ...r, parkCause: cause, from: r.stage, escalated }, "parked", at, ev("Orchestrator", "Run parked", `${why} A person decides what happens next.`, at));

/** Simulated cost (USD) of one agent step; a retry runs at high effort and costs more (cascade, §7). */
const COST = { planning: 0.42, buildMedium: 0.38, buildHigh: 0.71, qa: 0.29 };
const usd = (n: number) => `$${n.toFixed(2)}`;
const QUESTION: Question = { text: "Who should be able to use this?", options: ["All signed-in users", "Admins only", "Roles an admin sets"], blocking: true };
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

/** One agent or system step ending at `at`: the run after it. */
function finish(r: Run, at: number, p: Policy): Run {
  switch (r.stage) {
    case "intake":
      return enter(r, "triage", at, ev("Orchestrator", "Request snapshot taken", "Title and description saved as request.md. Triage by the written rubric starts.", at));
    case "triage": {
      const t = triage(r.title, r.text);
      const next: Stage = t.path === "full" ? "planning" : "building";
      return enter({ ...r, triage: t }, next, at, ev("Orchestrator", `Triage: ${t.path} path, risk ${t.risk}`,
        `${t.rule} ${t.path === "full" ? "Next: Planner, then G1." : "Planner and G1 are skipped. Next: Builder."}`, at));
    }
    case "planning": {
      if (!r.replanning && asks(r)) {
        return enter({ ...r, question: { ...QUESTION }, resume: "planning" }, "needsInput", at,
          ev("Planner", "Blocking question for the Owner", `"${QUESTION.text}" The run waits until an Owner answers.`, at));
      }
      const cost = COST.planning, ms = DUR.planning!;
      if (r.replanning) {
        return enter({ ...r, replanning: false }, "building", at, ev("Planner", "Replan ready",
          `New plan and tasks after the reworks ran out. Goal Baseline and locked tests unchanged. Cost ${usd(cost)}.`, at, { cost, ms }));
      }
      return enter(r, "g1", at,
        ev("Planner", "Goal Baseline, spec and acceptance tests ready", `One-page Goal Baseline, spec delta, plan, tasks and acceptance tests. Cost ${usd(cost)}.`, at, { cost, ms }),
        ev("Planner", "Non-blocking question answered by default", "\"Should this be logged in the activity log?\" Default from the Goal Baseline: yes.", at),
        ev("Orchestrator", "Waiting for G1", "An Owner reads the Goal Baseline and decides.", at));
    }
    case "building": {
      if (r.triage?.path === "light" && asks(r)) {
        return enter({ ...r, question: { ...QUESTION }, resume: "building" }, "needsInput", at,
          ev("Builder", "Blocking question for the Owner", `"${QUESTION.text}" The run waits until an Owner answers.`, at));
      }
      const high = r.ci > 0 || r.reworks > 0 || r.replans > 0;
      const cost = high ? COST.buildHigh : COST.buildMedium, ms = DUR.building!;
      return enter(r, "ci", at, ev("Builder", high ? "Fix pushed (effort high)" : "Code and self-tests pushed (effort medium)",
        `One branch, one pull request. Locked tests untouched. Cost ${usd(cost)}.`, at, { cost, ms }));
    }
    case "ci": {
      const ms = DUR.ci!;
      if (ciFails(r)) {
        const n = r.ci + 1, nr = { ...r, ci: n, totals: { ...r.totals, ci: r.totals.ci + 1 } };
        const e = ev("CI", `CI failed (${n}/${p.ci})`, "Lint, build or tests failed on the pull request.", at, { ms });
        if (n >= p.ci) return park({ ...nr, log: [...nr.log, e] }, "ciLimit", at, `CI failed ${n} times, the CI limit of ${p.ci} is used up.`);
        return enter(nr, "building", at, e, ev("Orchestrator", "Retry at high effort", `CI round ${n} of ${p.ci} used. The Builder retries.`, at));
      }
      return enter(r, "qa", at, ev("CI", "CI green", `Lint, build and tests pass. CI rounds used: ${r.ci + 1}.`, at, { ms }));
    }
    case "qa": {
      const v = qaVerdict(r), cost = COST.qa, ms = DUR.qa!;
      const nr = { ...r, verdict: v };
      const qa = (text: string) => ev("QA", `QA verdict: ${v}`, `${text} Cost ${usd(cost)}.`, at, { cost, ms });
      if (v === "PASS") {
        return enter(nr, "verified", at, qa("Every acceptance criterion is shown met, with evidence."),
          ev("Orchestrator", "Verified PR: waiting for G2", "Evidence bundle attached. An Approver who did not request this run decides.", at));
      }
      if (v === "INCONCLUSIVE") return park({ ...nr, log: [...nr.log, qa("Not enough evidence to decide. Never counted as PASS.")] }, "inconclusive", at, "QA could not decide.");
      if (v === "BLOCKED") {
        const by: BlockedBy = r.scenario === "qaBlockedSpec" ? "lockedTest" : "technical";
        const what = by === "lockedTest" ? "The work needs a change to a locked acceptance test, which only a person may allow." : "QA has no access to the preview environment.";
        return park({ ...nr, blockedBy: by, log: [...nr.log, qa(what)] }, "blocked", at, "QA is blocked. Escalated.", true);
      }
      const failed = { ...nr, log: [...nr.log, qa("At least one acceptance criterion is not met.")] };
      if (r.reworks < p.rework) {
        const n = r.reworks + 1;
        return enter({ ...failed, reworks: n, totals: { ...failed.totals, reworks: failed.totals.reworks + 1 } }, "building", at, ev("Orchestrator", `Rework ${n}/${p.rework}`, "The Builder fixes the code from QA's findings.", at));
      }
      if (r.triage?.path === "full" && r.replans < p.replan) {
        const n = r.replans + 1;
        // A replan rewrites plan and tasks only. A change to the Goal Baseline or a locked acceptance test is never a
        // replan: it needs the Owner at G1, and a locked test changes only through a parked run (design review 2026-12-16).
        return enter({ ...failed, replans: n, replanning: true, totals: { ...failed.totals, replans: failed.totals.replans + 1 } }, "planning", at, ev("Orchestrator", `Replan ${n}/${p.replan}`, "Reworks used up. The Planner rewrites the plan and tasks.", at));
      }
      return park(failed, "qaLimit", at, `QA failed after ${p.rework} reworks${r.triage?.path === "full" ? ` and ${p.replan} replan` : ""}.`);
    }
    default:
      return r;
  }
}

/** The moment a waiting run's simulated gate SLA ends, or null (only the timeout scenarios have one). */
function timeoutAt(r: Run, p: Policy): number | null {
  if (r.stage === "g1" && r.scenario === "g1Timeout") return r.at + p.gateTimeoutMs;
  if (r.stage === "verified" && r.scenario === "g2Timeout" && !r.escalated) return r.at + p.gateTimeoutMs;
  return null;
}
function timeOut(r: Run, at: number): Run {
  if (r.stage === "g1") return park(r, "g1Timeout", at, "G1 waited past its time. A run never goes on by itself.");
  return { ...r, escalated: true, log: [...r.log, ev("Orchestrator", "G2 escalated", "G2 waited past its time. The pull request stays open; it is never approved by itself.", at)] };
}

/** Every step whose time has come, oldest first; the same World back when nothing changed. */
export function tick(w: World, now: number, p: Policy = POLICY): World {
  let changed = false;
  const runs = w.runs.map((r0) => {
    let r = r0;
    for (let guard = 0; guard < 40; guard++) {
      if (isAuto(r.stage) && now >= r.at + DUR[r.stage]!) { r = finish(r, r.at + DUR[r.stage]!, p); changed = true; continue; }
      const t = timeoutAt(r, p);
      if (t != null && now >= t) { r = timeOut(r, t); changed = true; continue; }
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
const why = (reason: string) => reason.trim().slice(0, 160);
const said = (reason: string) => (why(reason) ? ` Reason: "${why(reason)}".` : " No reason given.");
const human = (w: World, title: string, text: string, at: number) => ev(w.viewer.role, title, text, at, { person: w.viewer.person });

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
  const log = [
    human(w, "Request sent", "Title and description sent to the Orchestrator.", now),
    ...(w.scenario === "none" ? [] : [ev("Orchestrator", "Simulation scenario set", `This run plays the scenario "${w.scenario}".`, now)]),
  ];
  const r: Run = {
    id, title: d.title.trim(), text: d.text.trim(), requester: w.viewer.person, created: now, stage: "intake", at: now, triage: null,
    scenario: w.scenario, ci: 0, reworks: 0, replans: 0, replanning: false, totals: { ci: 0, reworks: 0, replans: 0 }, verdict: null, parkCause: null, blockedBy: null, escalated: false,
    question: null, resume: null, from: null, closed: false, models: { ...MODELS }, policyVersion: POLICY.version, log,
  };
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
  const r = find(w, id);
  if (!r || blockReason(w, r, "answer") || !r.question?.options.includes(answer) || !r.resume) return null;
  const nr = enter({ ...r, question: { ...r.question, answer }, resume: null }, r.resume, now,
    human(w, "Question answered", `"${r.question.text}" Answer: ${answer}.`, now));
  return { world: put(w, nr), flash: `Answer saved. Run ${ref(r)} goes on.`, go: href.request(id) };
}

export function decideG1(w: World, id: number, d: "approve" | "change" | "reject", reason: string, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || blockReason(w, r, "g1")) return null;
  if (d === "approve") {
    const nr = enter(r, "building", now, human(w, "G1 approved", `Goal Baseline agreed; acceptance tests are now locked.${said(reason)}`, now));
    return { world: put(w, nr), flash: `G1 approved for ${ref(r)}. The Builder starts.`, go: href.request(id) };
  }
  if (d === "change") {
    const nr = enter(r, "planning", now, human(w, "G1: changes requested", `The Planner revises the Goal Baseline; G1 is asked again.${said(reason)}`, now));
    return { world: put(w, nr), flash: `Changes requested for ${ref(r)}. The Planner revises it.`, go: href.request(id) };
  }
  return reject(w, r, "G1 rejected", reason, now);
}

export function decideG2(w: World, id: number, d: "approve" | "rework" | "reject", reason: string, now: number, p: Policy = POLICY): Outcome | null {
  const r = find(w, id);
  if (!r || blockReason(w, r, "g2")) return null;
  if (d === "approve") {
    if (r.verdict !== "PASS") return null;
    const nr = enter(r, "merged", now, human(w, "G2 approved", `Evidence bundle read.${said(reason)}`, now),
      ev("Orchestrator", "Merged", "The verified pull request is merged.", now));
    return { world: put(w, nr), flash: `G2 approved. ${ref(r)} is merged.`, go: href.request(id) };
  }
  if (d === "rework") {
    const asked = human(w, "G2: rework requested", `The Approver asked for another rework.${said(reason)}`, now);
    if (r.reworks >= p.rework) {
      const nr = park({ ...r, log: [...r.log, asked] }, "reworkRequestLimit", now, `The Approver's rework request hit the rework limit of ${p.rework}.`);
      return { world: put(w, nr), flash: `Rework limit used up. ${ref(r)} is parked.`, go: href.request(id), bad: true };
    }
    const n = r.reworks + 1;
    const nr = enter({ ...r, reworks: n, verdict: null, totals: { ...r.totals, reworks: r.totals.reworks + 1 } }, "building", now, human(w, `G2: rework requested (${n}/${p.rework})`, `The Builder fixes the code.${said(reason)}`, now));
    return { world: put(w, nr), flash: `Rework requested for ${ref(r)}.`, go: href.request(id) };
  }
  return reject(w, r, "G2 rejected", reason, now);
}

function reject(w: World, r: Run, title: string, reason: string, now: number): Outcome {
  const nr = enter({ ...r, from: r.stage }, "rejected", now, human(w, title, `Every agent stops.${said(reason)}`, now));
  return { world: put(w, nr), flash: `${ref(r)} rejected. Agents stopped.`, go: href.request(r.id), bad: true };
}

/** Where `resume` sends a parked run back to, by what parked it. */
const RESUME: Record<ParkCause, Stage> = { ciLimit: "building", qaLimit: "building", reworkRequestLimit: "building", inconclusive: "qa", blocked: "building", g1Timeout: "g1" };
export function decideParked(w: World, id: number, d: "resume" | "replan" | "close", reason: string, now: number): Outcome | null {
  const r = find(w, id);
  if (!r || !r.parkCause || blockReason(w, r, "parked")) return null;
  if (d === "close") {
    const nr = enter({ ...r, closed: true }, "rejected", now, human(w, "Parked run closed", `Closed without a merge.${said(reason)}`, now));
    return { world: put(w, nr), flash: `${ref(r)} closed.`, go: href.request(id), bad: true };
  }
  const fresh: Run = { ...r, ci: 0, reworks: 0, replans: 0, scenario: "none", escalated: false, parkCause: null, blockedBy: null, from: null, verdict: null };
  if (d === "replan") {
    if (r.triage?.path !== "full") return null;
    const nr = enter({ ...fresh, replanning: true, replans: 1, totals: { ...r.totals, replans: r.totals.replans + 1 } }, "planning", now, human(w, "Manual replan", `Limits reset by a person. The Planner rewrites the plan.${said(reason)}`, now));
    return { world: put(w, nr), flash: `Replan started for ${ref(r)}.`, go: href.request(id) };
  }
  const nr = enter(fresh, RESUME[r.parkCause], now, human(w, "Run resumed", `Limits reset by a person.${said(reason)}`, now));
  return { world: put(w, nr), flash: `${ref(r)} resumed.`, go: href.request(id) };
}

// ---------------------------------------------------------------- storage

const STAGE_SET = new Set<string>(STAGES);
const str = (x: unknown, n: number) => (typeof x === "string" ? x.slice(0, n) : "");
const num = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) ? x : d);
const oneOf = <T extends string>(x: unknown, all: readonly T[], d: T): T => ((all as readonly unknown[]).includes(x) ? (x as T) : d);
const person = (x: unknown): Person => oneOf(x, PERSONS, "Rina");
const ACTORS: readonly Actor[] = [...ROLES, ...AGENTS, "Orchestrator", "CI"];

function parseEv(x: unknown): LogEv | null {
  if (!x || typeof x !== "object") return null;
  const e = x as Partial<LogEv>;
  if (typeof e.title !== "string" || typeof e.at !== "number" || !(ACTORS as readonly unknown[]).includes(e.actor)) return null;
  const out: LogEv = { actor: e.actor!, title: e.title, text: str(e.text, 1000), at: e.at };
  if (e.person) out.person = person(e.person);
  if (typeof e.cost === "number") out.cost = e.cost;
  if (typeof e.ms === "number") out.ms = e.ms;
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
    escalated: r.escalated === true, question, resume: stage(r.resume), from: stage(r.from), closed: r.closed === true,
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
