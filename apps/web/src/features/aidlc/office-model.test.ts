import { describe, expect, it } from "vitest";
import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import { networkOf } from "./network";
import { officeOf, type OfficeScene } from "./office-model";
import type { RailRole } from "./role-rail";

/** The 3D office's state (PRD §12.12.3 to 12.12.4): a pure function of the run's steps and its network, never made up. */
const KEYS: StepKey[] = ["request", "triage", "planning", "g1", "building", "ci", "qa", "verified", "g2", "merge"];
const flow = (at: StepKey | null, o: { stopped?: boolean; light?: boolean } = {}): Step[] => KEYS.map((key, i) => {
  const n = at ? KEYS.indexOf(at) : KEYS.length;
  let state: StepState = i < n ? "done" : i === n ? (o.stopped ? "stopped" : "current") : "todo";
  if (o.light && (key === "planning" || key === "g1")) state = "skipped";
  return { key, label: key, actor: "Orchestrator", state };
});
const L = (ci = 0, rework = 0): { ci: Limit; rework: Limit; replan: Limit } => ({ ci: { used: ci, max: 2 }, rework: { used: rework, max: 2 }, replan: { used: 0, max: 1 } });
const office = (at: StepKey | null, o: { stopped?: boolean; light?: boolean; ci?: number; decides?: "Owner" | "Approver"; rail?: RailRole[] } = {}): OfficeScene => {
  const steps = flow(at, o);
  return officeOf(steps, networkOf(steps, L(o.ci ?? 0), { ...(o.decides ? { decides: o.decides } : {}), ...(o.rail ? { rail: o.rail } : {}) }));
};
const placeOf = (s: OfficeScene) => Object.fromEntries(Object.entries(s.who).map(([k, v]) => [k, v.place]));

describe("officeOf: the storyboard stage from the run's step", () => {
  it("the same six agents as the network, with the Owner and the Approver", () => {
    expect(Object.keys(office("building").who).sort()).toEqual(["approver", "architect", "builder", "designer", "owner", "planner", "qa", "security"]);
  });

  it("each step is its stage; a stopped step is parked; every step done is done", () => {
    const stages = KEYS.map((k) => office(k).stage);
    expect(stages).toEqual(["arrival", "gather", "planning", "g1", "build", "ci", "qa", "verified", "g2", "merge"]);
    expect(office("ci", { stopped: true }).stage).toBe("parked");
    expect(office(null).stage).toBe("done");
  });

  it("the round table only when a run comes in or a person is needed (12.12.3); the work at each one's own desk", () => {
    const g1 = office("g1");
    expect(placeOf(g1)).toMatchObject({ owner: "table", planner: "table", builder: "table", qa: "table", approver: "out" });
    expect(g1.chair).toBe("owner");
    expect(g1.table).toBe("turn");
    const build = office("building");
    expect(placeOf(build)).toMatchObject({ owner: "out", planner: "desk", builder: "desk", qa: "desk", approver: "out" });
    expect(build.who.builder.doing).toBe("work");
    expect(build.who.qa.doing).toBe("idle");
    expect(build.chair).toBeNull();
    expect(build.table).toBe("dim");
    const g2 = office("g2");
    expect(placeOf(g2)).toMatchObject({ owner: "out", approver: "table", builder: "table" });
    expect(g2.chair).toBe("approver");
  });

  it("an agent not on the run stays at its desk, idle; on the light path the System Analyst stays at its desk", () => {
    expect(office("g1").who.security).toEqual({ place: "desk", doing: "idle" });
    const light = office("triage", { light: true });
    expect(light.light).toBe(true);
    expect(light.who.planner.place).toBe("desk");
    expect(light.who.builder.place).toBe("table");
  });

  it("the conditional agents on the run follow their rail: at work at their desk, at the table when everyone gathers", () => {
    const rail: RailRole[] = [{ agent: "Designer", state: "now" }, { agent: "Builder", state: "next" }, { agent: "QA", state: "later" }];
    const s = office("building", { rail });
    expect(s.who.designer).toEqual({ place: "desk", doing: "work" });
    expect(s.who.builder.doing).toBe("idle");
    expect(office("verified", { rail: [{ agent: "Designer", state: "done" }] }).who.designer.place).toBe("table");
  });

  it("CI: the Software Engineer at the rack's console, the lamp running; passed once the step is done; red when it sent the work back", () => {
    const ci = office("ci");
    expect(ci.who.builder).toEqual({ place: "console", doing: "work" });
    expect(ci.ci).toBe("run");
    expect(office("qa").ci).toBe("pass");
    expect(office("building", { ci: 1 }).ci).toBe("fail");
    expect(office("building").ci).toBe("off");
  });

  it("parked: everyone at the table, the chair of the person it waits on lit; merged: the release lamp on", () => {
    const p = office("qa", { stopped: true, decides: "Approver" });
    expect(p.chair).toBe("approver");
    expect(placeOf(p)).toMatchObject({ approver: "table", owner: "out", builder: "table" });
    expect(office("ci", { stopped: true }).chair).toBe("owner");
    expect(office(null).release).toBe("live");
    expect(office("g2").release).toBe("off");
  });
});

describe("office layout: one seat each, none on another", () => {
  it("a decision being applied (the worker's merge or test lock) is no one's turn: the merge is the release stage", () => {
    const steps = flow("g2"), net = networkOf(steps, L());
    const merging = officeOf(steps, net, { applying: "merge" });
    expect(merging.stage).toBe("merge");
    expect(merging.chair).toBeNull();
    expect(merging.table).toBe("dim");
    expect(placeOf(merging)).toMatchObject({ approver: "out", builder: "desk", qa: "desk" });
    const g1 = flow("g1"), locking = officeOf(g1, networkOf(g1, L()), { applying: "lock" });
    expect(locking.chair).toBeNull();
    expect(locking.who.owner.place).toBe("out");
    expect(officeOf(steps, net, { applying: null }).chair).toBe("approver");
  });

  it("desk seats and table chairs are each at least 0.5 m apart", async () => {
    const { deskSeat, tableSeat, DESKS } = await import("./office-layout");
    const { OFFICE_WHO } = await import("./office-model");
    const spots = [...Object.keys(DESKS).map((k) => deskSeat(k as keyof typeof DESKS)), ...OFFICE_WHO.map(tableSeat)];
    for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.5);
  });
});
