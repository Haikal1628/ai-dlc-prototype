import { describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { newRun, type RunState } from "@starterkit/shared/aidlc/run";
import { activityEntries } from "./activity-entries";
import { builderFields, clashesOf, flowRows, kpis, runEnded } from "./detail-model";

// Request detail v2 (PRD 0.76, mockup detail-run-v2): one row per lay step, a KPI strip, an Activity line per event.
const H = 3_600_000;
const T0 = Date.parse("2026-12-17T08:00:00Z");
let seq = 0;
const e = (min: number, actor: RunEvent["actor"], title: string, extra: Partial<RunEvent> = {}): RunEvent => ({
  v: 4, run: 1, seq: ++seq, at: T0 + min * 60_000, actor, source: actor === "Orchestrator" || actor === "CI" ? "system" : extra.person ? "human" : "agent",
  basis: extra.person ? "decision" : actor === "Orchestrator" || actor === "CI" ? "evidence" : "narrative", kind: extra.person ? "decision" : "step",
  title, text: `${title}.`, policyVersion: "p", ...extra,
} as RunEvent);
const OWEN = "01a28217-101b-75d9-9616-73ab800b933f";
const names = (id: string) => (id === OWEN ? "Owen Halim" : undefined);

function running(): { run: RunState; log: RunEvent[] } {
  seq = 0;
  const log = [
    e(0, "Owner", "Request sent", { person: OWEN }),
    e(0, "Orchestrator", "Demo data"),
    e(1, "Orchestrator", "Request snapshot taken"),
    e(1, "Orchestrator", "Triage: full path, risk Medium"),
    e(5, "Planner", "Goal Baseline, spec and acceptance tests ready", { cost: 0.65, ms: 240_000 }),
    e(5, "Orchestrator", "Waiting for G1"),
    e(65, "Owner", "G1 approved", { person: OWEN }),
    e(66, "Orchestrator", "Step started", { text: "Builder, attempt 1." }),
    e(68, "Builder", "Edited src/report/export-csv.ts", { kind: "edit", basis: "evidence", file: "src/report/export-csv.ts" }),
    e(69, "Builder", "Edited src/report/index.ts", { kind: "edit", basis: "evidence", file: "src/report/index.ts" }),
  ];
  const run = { ...newRun({ id: 1, title: "Export", text: "x", requester: OWEN, at: T0 }), stage: "building", at: T0 + 66 * 60_000,
    triage: { path: "full", risk: "Medium", reasons: [], rule: "r" } } as unknown as RunState;
  return { run, log };
}

describe("flowRows", () => {
  it("the current step names the agent whose turn it is: the UI/UX Designer before the Software Engineer (run #3)", () => {
    const { run, log } = running();
    const designing = { ...run, turn: "Designer" } as RunState;
    const at = [...log.slice(0, 7), e(66, "Orchestrator", "Step started", { text: "Designer, attempt 1." })];
    expect(flowRows(designing, at, names, T0 + 70 * 60_000)[4]).toMatchObject({ key: "build", state: "current", who: { kind: "agent", actor: "Designer" } });
    expect(flowRows(run, log, names, T0 + 70 * 60_000)[4]).toMatchObject({ key: "build", state: "current", who: { kind: "agent", actor: "Builder" } });
  });
  it("a run waiting for its turn: the current step names no one and has no ticking time", () => {
    const { run, log } = running();
    const queued = { ...run, log: [{ actor: "Orchestrator", title: "Queued", text: "Waiting.", at: T0 }] } as unknown as RunState;
    expect(flowRows(queued, log, names, T0 + 70 * 60_000)[4]).toMatchObject({ key: "build", state: "current", queued: true, who: null, ms: null, startAt: null });
  });
  it("nine lay steps; Verified PR folds into Final approval", () => {
    const { run, log } = running();
    expect(flowRows(run, log, names, T0 + 70 * 60_000).map((r) => r.key)).toEqual(["request", "triage", "plan", "planApproval", "build", "checks", "qa", "finalApproval", "added"]);
  });

  // A step's time: from the end of the step before to its own last event (an agent logs only its result).
  it("done rows: an outcome, who, how long and the cost, from the step's own events", () => {
    const { run, log } = running();
    const [req, tri, plan, g1] = flowRows(run, log, names, T0 + 70 * 60_000);
    expect(req).toMatchObject({ state: "done", outcome: { code: "sent", tone: "neutral" }, who: { kind: "person", name: "Owen Halim" }, ms: 60_000 });
    expect(tri).toMatchObject({ state: "done", outcome: { code: "triage", path: "full", risk: "Medium" }, who: { kind: "system" } });
    expect(plan).toMatchObject({ state: "done", outcome: { code: "cost", usd: 0.65 }, who: { kind: "agent", actor: "Planner" }, cost: 0.65, ms: 4 * 60_000 });
    expect(g1).toMatchObject({ state: "done", outcome: { code: "decision", result: "approved", tone: "ok" }, who: { kind: "person", name: "Owen Halim" }, ms: 60 * 60_000 });
    expect(plan!.sentence).toBe("Goal Baseline, spec and acceptance tests ready.");
  });

  // The first live request of "Daftar tugas" (27 Dec 2026) read "Triage 1 min, Plan 0 s": the lines between the start of
  // the System Analyst's turn and its result were counted with Triage.
  it("the System Analyst's working time is the plan's, not Triage's", () => {
    const { run, log } = running();
    const start = e(1, "Orchestrator", "Step started", { text: "Planner, attempt 1.", seq: 4.1 });
    const real = [...log.slice(0, 4), start, e(5, "Orchestrator", "Gate passed", { kind: "gate", seq: 4.2 }), e(5, "Orchestrator", "Task list updated", { seq: 4.3 }), ...log.slice(4)];
    const [, tri, plan] = flowRows(run, real, names, T0 + 70 * 60_000);
    expect(tri).toMatchObject({ key: "triage", state: "done", who: { kind: "system" }, ms: 0 });
    expect(plan).toMatchObject({ key: "plan", state: "done", who: { kind: "agent", actor: "Planner" }, ms: 4 * 60_000 });
    const planning = { ...run, stage: "planning" } as RunState;
    expect(flowRows(planning, [...log.slice(0, 4), start], names, T0 + 3 * 60_000)[2]).toMatchObject({ key: "plan", state: "current", who: { kind: "agent", actor: "Planner" }, ms: 2 * 60_000, sentence: null });
  });

  it("the current row: who works, the file being written, the live time since the step before ended", () => {
    const { run, log } = running();
    const build = flowRows(run, log, names, T0 + 70 * 60_000)[4]!;
    expect(build).toMatchObject({ state: "current", who: { kind: "agent", actor: "Builder" }, file: "src/report/index.ts", startAt: T0 + 65 * 60_000, ms: 5 * 60_000 });
  });

  it("a current step with no event yet: its own agent, timed from the step before", () => {
    const { run, log } = running();
    const rows = flowRows(run, log.slice(0, 7), names, T0 + 70 * 60_000);
    expect(rows[4]).toMatchObject({ state: "current", who: { kind: "agent", actor: "Builder" }, startAt: T0 + 65 * 60_000, ms: 5 * 60_000, file: null });
  });

  it("a step still to do has nothing but its name and state: no outcome, who, time or cost", () => {
    const { run, log } = running();
    for (const r of flowRows(run, log, names, T0 + 70 * 60_000).slice(5)) {
      expect(r).toMatchObject({ state: "todo", outcome: null, who: null, ms: null, cost: 0, sentence: null });
    }
  });

  it("a finished plan is the System Analyst's, also when a person answered a question on the way", () => {
    const { run, log } = running();
    const i = log.findIndex((e) => e.actor === "Planner");
    const asked = [...log.slice(0, i + 1), { ...log[i]!, actor: "Owner", title: "Question answered", kind: "decision" } as (typeof log)[number], ...log.slice(i + 1)];
    expect(flowRows(run, asked, names, T0 + 70 * 60_000)[2]).toMatchObject({ key: "plan", state: "done", who: { kind: "agent", actor: "Planner" } });
  });
  it("an unknown person id shows no name, never the id", () => {
    const { run, log } = running();
    expect(flowRows(run, log, () => undefined, T0 + 70 * 60_000)[0]!.who).toEqual({ kind: "person", name: null, role: "Owner" });
  });

  it("a finished run: CI and QA say their result, Final approval its decision, Added to the app merged", () => {
    seq = 0;
    const log = [
      e(0, "Owner", "Request sent", { person: OWEN }), e(1, "Orchestrator", "Triage: light path, risk Low"),
      e(2, "Builder", "Edited ui/labels.ts", { kind: "edit", basis: "evidence", file: "ui/labels.ts" }),
      e(3, "Builder", "Code and self-tests pushed (effort medium)", { cost: 0.02 }),
      e(4, "CI", "Ran bun test", { kind: "command", command: "bun test", exit: 0 }), e(4, "CI", "CI green"), e(5, "Orchestrator", "Work handed over"),
      e(6, "QA", "QA verdict: PASS", { cost: 0.01 }), e(6, "Orchestrator", "Verified PR: waiting for G2"),
      e(30, "Approver", "G2 approved", { person: OWEN }), e(31, "Orchestrator", "Merged"),
    ];
    const run = { ...newRun({ id: 1, title: "x", text: "x", requester: OWEN, at: T0 }), stage: "merged", triage: { path: "light", risk: "Low", reasons: [], rule: "r" } } as unknown as RunState;
    const rows = flowRows({ ...run, log }, log, names, T0 + 99 * 60_000);
    expect(rows.map((r) => r.state)).toEqual(["done", "done", "skipped", "skipped", "done", "done", "done", "done", "done"]);
    expect(rows[4]!.outcome).toEqual({ code: "files", n: 1, tone: "neutral" });
    expect(rows[5]!.outcome).toEqual({ code: "checks", passed: true, tone: "ok" });
    expect(rows[5]!.sentence).toBe("CI green."); // the step's own word, not the handover it carried
    expect(rows[6]!.outcome).toEqual({ code: "verdict", verdict: "PASS", tone: "ok" });
    expect(rows[7]!.outcome).toMatchObject({ code: "decision", result: "approved" });
    expect(rows[8]!.outcome).toEqual({ code: "added", tone: "ok" });
    expect(rows[8]!.ms).toBe(60_000);
  });

  it("decision words: changes asked and rejected", () => {
    seq = 0;
    const base = { ...newRun({ id: 1, title: "x", text: "x", requester: OWEN, at: T0 }), stage: "planning" } as unknown as RunState;
    const ch = flowRows(base, [e(0, "Owner", "Request sent", { person: OWEN }), e(9, "Owner", "G1: changes requested", { person: OWEN })], names, T0)[3]!;
    expect(ch.outcome).toMatchObject({ result: "changes", tone: "warn" });
    const rj = flowRows(base, [e(0, "Owner", "Request sent", { person: OWEN }), e(9, "Approver", "G2 rejected", { person: OWEN })], names, T0)[7]!;
    expect(rj.outcome).toMatchObject({ result: "rejected", tone: "bad" });
  });
});

describe("kpis", () => {
  it("steps done of the steps on this path, time so far, spent against the cap, checks", () => {
    const { run, log } = running();
    // Spent is the run's own cost: its events may be only partly here.
    expect(kpis({ ...run, log: [{ actor: "Planner", title: "x", text: "", at: T0, cost: 0.65 }] }, log.slice(0, 3), T0 + 70 * 60_000).spent).toBe(0.65);
    expect(kpis({ ...run, log }, log, T0 + 70 * 60_000)).toEqual({ done: 4, total: 9, ms: 70 * 60_000, spent: 0.65, checks: { code: "locked" }, ended: false });
  });
  it("a finished run's time stops at its last event; skipped steps leave the total", () => {
    seq = 0;
    const log = [e(0, "Owner", "Request sent", { person: OWEN }), e(4, "CI", "CI green"), e(31, "Orchestrator", "Merged")];
    const run = { ...newRun({ id: 1, title: "x", text: "x", requester: OWEN, at: T0 }), stage: "merged", triage: { path: "light", risk: "Low", reasons: [], rule: "r" } } as unknown as RunState;
    // Design, 18 Dec 2026: an ended run says "Took", request to merge, never the time since.
    expect(kpis({ ...run, log }, log, T0 + 5 * H)).toMatchObject({ done: 7, total: 7, ms: 31 * 60_000, checks: { code: "passed" }, ended: true });
  });
  it("a check of QA's result given two days after the merge changes neither how long the run took nor who added it", () => {
    seq = 0;
    const log = [e(0, "Owner", "Request sent", { person: OWEN }), e(10, "QA", "QA verdict: PASS"), e(30, "Approver", "G2 approved", { person: OWEN }), e(31, "Orchestrator", "Merged")];
    const checked = [...log, e(48 * 60, "Approver", "Human review", { person: OWEN, review: { label: "confirmed", blind: true, verdictSeq: 2 } })];
    const run = { ...newRun({ id: 1, title: "x", text: "x", requester: OWEN, at: T0 }), stage: "merged", triage: { path: "light", risk: "Low", reasons: [], rule: "r" } } as unknown as RunState;
    const now = T0 + 72 * H;
    expect(kpis({ ...run, log: checked }, checked, now)).toEqual(kpis({ ...run, log }, log, now));
    expect(flowRows({ ...run, log: checked }, checked, names, now)).toEqual(flowRows({ ...run, log }, log, names, now));
    // In the Activity it stands with QA, whose result it checks, and the event after it keeps its own step.
    expect(activityEntries(checked, names).rows.at(-1)).toMatchObject({ title: "Human review", step: "qa" });
    const during = [...log.slice(0, 2), e(20, "Orchestrator", "Verified PR"), checked.at(-1)!, { ...e(25, "Orchestrator", "Reminder sent"), seq: 99 }];
    expect(activityEntries(during, names).rows.at(-1)).toMatchObject({ step: "finalApproval" });
  });
});

describe("activityEntries", () => {
  it("one line per event, oldest first; Demo data is a flag, not a row", () => {
    const { log } = running();
    const a = activityEntries(log, names);
    expect(a.demo).toBe(true);
    expect(a.rows.map((r) => r.title)).not.toContain("Demo data");
    expect(a.rows[0]).toMatchObject({ title: "Request sent", who: { kind: "person", name: "Owen Halim" }, basis: "decision", step: "request" });
    expect(a.rows.at(-1)!.seq).toBeGreaterThan(a.rows[0]!.seq);
  });
  it("a decision carries its result; a cost stays on its row; documents named by the event become links", () => {
    const { log } = running();
    const rows = activityEntries(log, names).rows;
    expect(rows.find((r) => r.title === "G1 approved")!.decision).toBe("approved");
    expect(rows.find((r) => r.title.startsWith("Goal Baseline"))).toMatchObject({ cost: 0.65, docs: ["baseline", "spec", "tests"], who: { kind: "agent", actor: "Planner" } });
    expect(rows.find((r) => r.title === "Request snapshot taken")!.docs).toEqual(["request"]);
  });
});

// Design, 18 Dec 2026 (fix 1 on cfb8377): Activity shows what means something to a person; the plumbing folds away.
describe("activityEntries: system steps and grouped edits", () => {
  seq = 0;
  const log = [
    e(0, "Owner", "Request sent", { person: OWEN }), e(0, "Orchestrator", "Run branch created"),
    e(0, "Orchestrator", "Applied to the run branch", { kind: "apply" }), e(1, "Orchestrator", "Triage: light path, risk Low"),
    e(1, "Orchestrator", "Step started", { text: "Builder, attempt 1." }), e(1, "Orchestrator", "Gate passed", { kind: "gate" }),
    e(2, "Builder", "Edited test/ui.test.ts", { kind: "edit", basis: "evidence", file: "test/ui.test.ts" }),
    e(2, "Builder", "Edited ui/labels.ts", { kind: "edit", basis: "evidence", file: "ui/labels.ts" }),
    e(3, "Builder", "Code and self-tests pushed (effort medium)", { cost: 0.02 }),
    e(4, "CI", "Ran bun test", { kind: "command", command: "bun test", exit: 0 }), e(4, "CI", "CI green"),
    e(5, "Orchestrator", "Work handed over"), e(6, "QA", "QA verdict: PASS", { cost: 0.01 }),
    e(6, "Orchestrator", "Verified PR: waiting for G2"), e(30, "Approver", "G2 approved", { person: OWEN }),
    e(31, "Orchestrator", "Run parked"), e(32, "Orchestrator", "Merged"),
  ];
  const rows = activityEntries(log, names).rows;
  it("requests, triage, documents, edits, the CI result, the QA verdict, decisions, parks and the merge are for people", () => {
    expect(rows.filter((r) => !r.system).map((r) => r.title)).toEqual([
      "Request sent", "Triage: light path, risk Low", "Edited test/ui.test.ts", "Code and self-tests pushed (effort medium)",
      "CI green", "QA verdict: PASS", "G2 approved", "Run parked", "Merged",
    ]);
  });
  it("everything else is a system step, kept, one click away (TR-01)", () => {
    expect(rows.filter((r) => r.system).map((r) => r.title)).toEqual([
      "Run branch created", "Applied to the run branch", "Step started", "Gate passed", "Ran bun test", "Work handed over", "Verified PR: waiting for G2",
    ]);
  });
  it("one agent's edits in a row are one line holding the files", () => {
    const edit = rows.find((r) => r.kind === "edit")!;
    expect(edit.files).toEqual(["test/ui.test.ts", "ui/labels.ts"]);
    expect(rows.filter((r) => r.kind === "edit")).toHaveLength(1);
    expect(rows.find((r) => r.title === "Request sent")!.files).toEqual([]);
  });
});

// Design, 18 Dec 2026: an ended run's header says what the time is ("Merged 5 h ago"), never a bare age beside "Took".
describe("runEnded", () => {
  it("merged, rejected and stopped runs are over; the others go on", () => {
    expect(["merged", "rejected", "killed"].every((s) => runEnded(s as never))).toBe(true);
    expect(runEnded("build" as never)).toBe(false);
  });
});

// The deploy steps (kontrak G3, PRD 8.6 step 3): a run that went into the deploy shows Test server, Release approval and
// Live after "Added to the app"; a run of a project without deploy keeps the nine rows.
describe("flowRows: the deploy steps", () => {
  const deployLog = (): RunEvent[] => {
    seq = 0;
    return [
      e(0, "Owner", "Request sent", { person: OWEN }),
      e(1, "Orchestrator", "Triage: light path, risk Low"),
      e(5, "Builder", "Code and self-tests pushed (effort medium)", { cost: 0.2 }),
      e(6, "CI", "CI green"),
      e(8, "QA", "QA verdict: PASS", { cost: 0.1 }),
      e(8, "Orchestrator", "Verified PR: waiting for G2"),
      e(20, "Approver", "G2 approved", { person: OWEN }),
      e(21, "Orchestrator", "Merged"),
      e(22, "Orchestrator", "Deploy readiness checked"),
      e(23, "Orchestrator", "Test server healthy", { health: { target: "staging", url: "http://127.0.0.1:4801/health", status: 200, ms: 12, ok: true, checks: 2 } } as Partial<RunEvent>),
      e(23, "Orchestrator", "Waiting for G3"),
    ];
  };
  const at = (stage: string, log: RunEvent[], more: Partial<RunState> = {}) => ({
    ...newRun({ id: 1, title: "Farewell", text: "x", requester: OWEN, at: T0 }), stage, at: log.at(-1)!.at,
    triage: { path: "light", risk: "Low", reasons: [], rule: "r" }, log: log.map((x) => ({ actor: x.actor, title: x.title, text: x.text, at: x.at })), ...more,
  }) as unknown as RunState;

  it("waiting for the release: twelve rows, Test server done and healthy, Release approval is the current one", () => {
    const log = deployLog();
    const rows = flowRows(at("g3", log), log, names, T0 + 30 * 60_000);
    expect(rows.map((r) => r.key)).toEqual(["request", "triage", "plan", "planApproval", "build", "checks", "qa", "finalApproval", "added", "testServer", "releaseApproval", "live"]);
    const [added, server, release, live] = rows.slice(8);
    expect(added).toMatchObject({ state: "done", outcome: { code: "added" }, ms: 60_000 });
    expect(server).toMatchObject({ state: "done", outcome: { code: "checks", passed: true, tone: "ok" }, who: { kind: "system" }, ms: 2 * 60_000 });
    expect(release).toMatchObject({ state: "current", outcome: null, who: { kind: "person", name: null, role: "Owner" }, ms: 7 * 60_000 });
    expect(live).toMatchObject({ state: "todo", outcome: null });
    expect(kpis(at("g3", log), log, T0 + 30 * 60_000)).toMatchObject({ done: 8, total: 10, ended: false });
  });

  it("live: the release approved by its person, Live done with its own outcome, and the run reads as ended", () => {
    const log = [...deployLog(), e(40, "Owner", "G3 released", { person: OWEN }), e(41, "Orchestrator", "Production healthy"), e(41, "Orchestrator", "Live")];
    const rows = flowRows(at("live", log), log, names, T0 + 90 * 60_000);
    expect(rows[10]).toMatchObject({ key: "releaseApproval", state: "done", outcome: { code: "decision", result: "approved", tone: "ok" }, who: { kind: "person", name: "Owen Halim" } });
    expect(rows[11]).toMatchObject({ key: "live", state: "done", outcome: { code: "live", tone: "ok" }, who: { kind: "system" } });
    expect(runEnded("live")).toBe(true);
    expect(runEnded("rolledBack")).toBe(true);
    expect(runEnded("g3")).toBe(false);
  });

  it("a cancelled release: Release approval says rejected and Live is skipped", () => {
    const log = [...deployLog(), e(40, "Owner", "G3 cancelled", { person: OWEN }), e(41, "Orchestrator", "Test server stopped"), e(41, "Orchestrator", "Release cancelled")];
    const rows = flowRows(at("merged", log), log, names, T0 + 90 * 60_000);
    expect(rows[10]).toMatchObject({ key: "releaseApproval", outcome: { code: "decision", result: "rejected" } });
    expect(rows[11]).toMatchObject({ key: "live", state: "skipped" });
  });

  it("a project without deploy keeps its nine rows", () => {
    const log = deployLog().slice(0, 8);
    expect(flowRows(at("merged", log), log, names, T0 + 30 * 60_000)).toHaveLength(9);
  });
});

describe("activityEntries: the deploy's own words are for people (kontrak G3)", () => {
  it("the test server's health, Live, a rollback and a cancelled release show without opening the system steps", () => {
    seq = 0;
    const log = [
      e(0, "Owner", "Request sent", { person: OWEN }),
      e(21, "Orchestrator", "Merged"),
      e(22, "Orchestrator", "Deploy readiness checked"),
      e(23, "Orchestrator", "Ran bun deploy/serve.ts", { kind: "command" } as Partial<RunEvent>),
      e(23, "Orchestrator", "Test server healthy"),
      e(23, "Orchestrator", "Waiting for G3"),
      e(40, "Owner", "G3 released", { person: OWEN }),
      e(41, "Orchestrator", "Production healthy"),
      e(41, "Orchestrator", "Live"),
      e(50, "Owner", "Roll back asked", { person: OWEN }),
      e(51, "Orchestrator", "Rolled back"),
    ];
    const { rows } = activityEntries(log, names);
    expect(rows.filter((r) => !r.system).map((r) => r.title)).toEqual(["Request sent", "Merged", "Test server healthy", "G3 released", "Live", "Roll back asked", "Rolled back"]);
    for (const t of ["Test server not healthy", "Production not healthy", "Release cancelled", "Rollback failed", "Release failed", "Test server did not start"]) {
      seq = 0;
      expect(activityEntries([e(1, "Orchestrator", t)], names).rows[0]!.system, t).toBe(false);
    }
  });
});

describe("clashesOf: the early clash warning the G1 card shows", () => {
  const clash = [{ run: 3, files: ["src/report.ts"] }];
  it("the warning logged after the plan now on G1", () => {
    expect(clashesOf([e(1, "Planner", "Plan ready"), e(2, "Orchestrator", "Same files as another run", { clash })])).toEqual(clash);
  });
  it("an older plan's warning is not shown for a new plan that has none", () => {
    expect(clashesOf([e(1, "Planner", "Plan ready"), e(2, "Orchestrator", "Same files as another run", { clash }), e(3, "Owner", "G1 change"), e(4, "Planner", "Plan ready")])).toEqual([]);
  });
  it("no warning: none", () => {
    expect(clashesOf([e(1, "Planner", "Plan ready")])).toEqual([]);
  });
});

describe("builderFields (pesanan C3: the kinds of work on the Software Engineer's desk)", () => {
  const V = "a".repeat(64);
  const base = { ...newRun({ id: 1, title: "Export", text: "CSV.", requester: "Rina", at: 1 }), baselineVersion: V } as RunState;
  it("the plan's short form bound to this plan first (the sign shows before the build event exists), else its last build event, else none", () => {
    const plan = { build: "x", criteria: ["AC-1"], notIncluded: [], fields: ["database" as const], version: V };
    expect(builderFields(base)).toEqual([]);
    expect(builderFields({ ...base, planSummary: plan })).toEqual(["database"]);
    expect(builderFields({ ...base, planSummary: { ...plan, version: "b".repeat(64) } })).toEqual([]);
    const built = { ...base, planSummary: plan, log: [...base.log, { actor: "Builder" as const, title: "Code and self-tests pushed (effort medium)", text: "", at: 2, fields: ["frontend" as const, "backend" as const] }] };
    expect(builderFields(built)).toEqual(["database"]);
    expect(builderFields({ ...built, planSummary: undefined })).toEqual(["frontend", "backend"]);
  });
});
