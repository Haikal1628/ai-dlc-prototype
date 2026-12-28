import { describe, expect, it } from "vitest";
import { golden } from "./block-fixtures.test-util";
import { homeSummary } from "./home";
import { plainLine } from "./plain";
import { lineCode, statusLine } from "./status";

/**
 * A decision taken and its effect not applied yet (the worker's merge or test lock, run.applying): every place that says
 * the run's state says "Applying the decision" (flow.ts, run.ts `status`), never "waiting on" the person who decided.
 */
describe("a run whose decision is being applied", () => {
  const { applying, verified } = golden();
  it("the fixture is a G2 approval with its merge pending, still at the verified stage", () => {
    expect(applying.stage).toBe("verified");
    expect(applying.applying?.kind).toBe("merge");
  });

  it("the L1 line and its code say the decision is being applied, not who is waited on", () => {
    expect(lineCode(applying)).toEqual({ stage: "applying", effect: "merge" });
    expect(statusLine(applying)).toBe("Applying the decision: adding the change to the app.");
    expect(statusLine(verified)).toMatch(/^Waiting for the final approval/);
  });

  it("the plain line of Home, Decisions and Requests rows too", () => {
    expect(plainLine(applying)).toEqual({ kind: "applying", effect: "merge" });
    expect(plainLine(verified)).toEqual({ kind: "wait", act: "finalApproval" });
  });

  it("a lock after G1 says so too", () => {
    const lock = { ...verified, stage: "building" as const, applying: { kind: "lock" as const, version: null, by: "ana" } };
    expect(lineCode(lock)).toEqual({ stage: "applying", effect: "lock" });
    expect(statusLine(lock)).toBe("Applying the decision: locking the acceptance tests.");
  });

  it("a parked run with a pending merge stays parked (its own card says what happened)", () => {
    const parked = { ...applying, stage: "parked" as const };
    expect(lineCode(parked).stage).toBe("parked");
    expect(plainLine(parked).kind).toBe("paused");
  });

  it("Home counts it as working, not as waiting on people (the sidebar's Running stays the same total)", () => {
    const team = { members: [] } as never;
    const s = homeSummary({
      viewer: "x", names: new Map(), now: applying.at,
      projects: [{ id: "p", spaceId: "s", name: "P", project: team, killed: false }],
      runs: [{ id: "r1", projectId: "p", source: "simulation", updatedAt: applying.at, run: applying }, { id: "r2", projectId: "p", source: "simulation", updatedAt: verified.at, run: { ...verified, id: 2 } }],
    });
    expect(s.tiles.waitingOnPeople).toBe(1);
    expect(Object.values(s.tiles.runningByStage).reduce((n, k) => n + (k ?? 0), 0)).toBe(1);
  });
});
