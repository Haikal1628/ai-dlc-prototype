import { describe, expect, it } from "vitest";
import { newRun, type RunState } from "@starterkit/shared/aidlc/run";
import { roleRail } from "./role-rail";

/** See the work v2 (PRD 0.66, six roles since 1.06): every role of the run on one line, each with its state. */
const base = (o: Partial<RunState> = {}): RunState => ({
  ...newRun({ id: 1, title: "Export", text: "Add export", requester: "rina", at: 0, roles: ["Designer", "TestAutomation"] }),
  triage: { path: "full" } as RunState["triage"],
  roster: (["Designer", "TestAutomation"] as const).map((agent) => ({ agent, assigned: true, reason: "uiTasks" as const })), ...o,
});
const states = (r: RunState, tasks = null as { done: number; total: number } | null) => roleRail(r, tasks).map((x) => `${x.agent}:${x.state}`);

describe("roleRail", () => {
  it("lists the six roles in order; one not on the run is skipped, a retired one shows only on an old run that had it", () => {
    expect(states(base({ stage: "building", turn: "TestAutomation" }))).toEqual([
      "Planner:done", "Architect:skipped", "Designer:done", "TestAutomation:now", "Builder:next", "Security:skipped", "QA:later",
    ]);
    expect(states(base({ stage: "building", roster: null })).map((s) => s.split(":")[0])).toEqual(["Planner", "Architect", "Designer", "Builder", "Security", "QA"]);
  });
  it("a role that is turned off says so, apart from one this request does not need", () => {
    const roster = [{ agent: "Architect", assigned: false, reason: "off" }, { agent: "Designer", assigned: false, reason: "noUiTasks" }, { agent: "Security", assigned: false, reason: "awaitsDiff" }] as RunState["roster"];
    const rail = roleRail(base({ stage: "building", roster }), null);
    expect(rail.filter((x) => x.state === "skipped").map((x) => [x.agent, x.off])).toEqual([["Architect", true], ["Designer", undefined], ["Security", undefined]]);
  });
  it("the stage's core role works when no turn is named; between stages nobody works", () => {
    expect(states(base({ stage: "building" }))).toContain("Builder:now");
    expect(states(base({ stage: "ci" }))).toEqual(expect.arrayContaining(["Builder:done", "QA:next"]));
    expect(states(base({ stage: "ci" })).some((s) => s.endsWith(":now"))).toBe(false);
    expect(states(base({ stage: "g1" }))).toEqual(expect.arrayContaining(["Planner:done", "Designer:next", "Builder:later"]));
    expect(states(base({ stage: "merged" })).filter((s) => !s.endsWith("skipped")).every((s) => s.endsWith(":done"))).toBe(true);
  });
  it("light path: no System Analyst; a parked run stops at the role of the stage it left", () => {
    const light = { triage: { path: "light" } as RunState["triage"], roles: [], roster: null };
    expect(states(base({ ...light, stage: "building" }))).toEqual(expect.arrayContaining(["Planner:skipped", "Builder:now", "QA:next"]));
    expect(states(base({ ...light, stage: "parked", from: "qa" }))).toEqual(expect.arrayContaining(["Builder:done", "QA:stopped"]));
    expect(states(base({ ...light, stage: "parked", from: "ci" }))).toEqual(expect.arrayContaining(["Builder:done", "QA:next"]));
  });
  it("the working role carries its task count; a question waits at the stage it came from", () => {
    expect(roleRail(base({ stage: "building" }), { done: 2, total: 5 }).find((x) => x.state === "now")).toMatchObject({ agent: "Builder", task: 3, of: 5 });
    expect(states(base({ stage: "needsInput", resume: "building" }))).toEqual(expect.arrayContaining(["Planner:done", "Builder:asking", "QA:next"]));
    // Parked because nobody answered: at the agent that asked, not at the start.
    expect(states(base({ stage: "parked", from: "needsInput", resume: "building" }))).toEqual(expect.arrayContaining(["Planner:done", "Builder:stopped"]));
  });
  it("the task count is the Software Engineer's: another agent at work shows none", () => {
    for (const [stage, turn] of [["planning", "Planner"], ["building", "Designer"], ["qa", "QA"]] as const) {
      const now = roleRail(base({ stage, turn }), { done: 1, total: 3 }).find((x) => x.state === "now");
      expect(now, turn).toEqual({ agent: turn, state: "now" });
    }
  });
  it("from the merge on every role that worked is done: test server, G3, release, live, rolled back", () => {
    for (const stage of ["staging", "g3", "releasing", "live", "rolledBack"] as const)
      expect(states(base({ stage })).filter((s) => !s.endsWith("skipped")).every((s) => s.endsWith(":done")), stage).toBe(true);
  });
  it("a run parked or killed while a question was open stops at the role that asked, as the stepper says", () => {
    for (const stage of ["parked", "killed"] as const) {
      expect(states(base({ stage, from: "needsInput", resume: "building", turn: "Builder" }))).toContain("Builder:stopped");
    }
  });
});
