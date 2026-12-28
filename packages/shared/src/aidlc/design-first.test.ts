import { describe, expect, it } from "vitest";
import { decideG1, decideParked, designReady, designsFirst, effectApplied, intakeDone, newRun, planReady, reviewReady, rosterUpdate, type RunState, stopRun, triaged, turnOf, type Viewer, withBaseline } from "./run";

/** A new app that works with Figma is designed before G1 (PRD Figma section, rancangan-figma.md step 6). */
const T = 1_800_000_000_000, M = { cost: 0.1, ms: 1000 }, ANA: Viewer = { person: "Ana", role: "Owner" };
const TEXT = "Build a cash register: a product list, a cart page and a checkout form that stores each sale.";
const started = (o: { designFirst?: boolean; roles?: readonly ("Designer" | "Architect")[] } = {}) => {
  const r = triaged(intakeDone(newRun({ id: 1, title: "Cash register", text: TEXT, requester: "Rina", at: T, roles: o.roles ?? ["Designer"], designFirst: o.designFirst ?? true }), T), T);
  return r.triage?.path === "full" ? r : { ...r, triage: { path: "full" as const, risk: "Medium" as const, rule: "" } };
};
const plan = (r: RunState, screens = true) => planReady(rosterUpdate(r, "Designer", screens, T), T, M);
const atG1 = (r: RunState) => withBaseline(designReady(plan(r), T, M), "a".repeat(64));

describe("design before the plan is approved", () => {
  it("the UI/UX Designer works after the System Analyst and before G1", () => {
    const p = plan(started());
    expect([p.stage, turnOf(p), designsFirst(p)]).toEqual(["planning", "Designer", true]);
    const g = designReady(p, T, M);
    expect([g.stage, g.designRound, g.turn ?? null]).toEqual(["g1", 1, null]);
    expect(g.log.slice(-2).map((e) => e.title)).toEqual(["Screen design ready", "Waiting for G1"]);
  });
  it("after the Solution Architect's review, when that agent is on the run", () => {
    const p = plan(started({ roles: ["Architect", "Designer"] }));
    expect(turnOf(p)).toBe("Architect");
    expect(turnOf(reviewReady(p, T, M))).toBe("Designer");
  });
  it("an approved plan goes to the Software Engineer: the design is not made twice, and the log names its version", () => {
    const b = decideG1(atG1(started()), ANA, "approve", "", T, "a".repeat(64), "1.0.0")!;
    expect([b.stage, turnOf(b)]).toEqual(["building", "Builder"]);
    expect(b.log.at(-1)!.text).toContain("Goal Baseline and design v1.0.0 agreed");
    expect(turnOf(effectApplied(b, { kind: "lock", sha: "b".repeat(40) }, T))).toBe("Builder");
  });
  it("a change asked at G1 goes through the plan and the design again, as a new round", () => {
    const c = decideG1(atG1(started()), ANA, "change", "Bigger buttons", T, "a".repeat(64))!;
    expect(turnOf(c)).toBe("Planner");
    const again = atG1(c);
    expect([again.stage, again.designRound]).toEqual(["g1", 2]);
  });
  it("stopped while it is designed, it goes on with the design", () => {
    const s = stopRun(plan(started()), ANA, "", T)!;
    expect(s.stage).toBe("parked");
    const back = decideParked(s, ANA, "resume", "", T)!;
    expect([back.stage, turnOf(back)]).toEqual(["planning", "Designer"]);
  });
  it("a request without a screen task, or without the agent, is asked at once", () => {
    expect(plan(started(), false).stage).toBe("g1");
    expect(plan(started({ roles: [] })).stage).toBe("g1");
  });
  it("every other run keeps its order: designed after G1", () => {
    const g = plan(started({ designFirst: false }));
    expect(g.stage).toBe("g1");
    const b = decideG1(withBaseline(g, "a".repeat(64)), ANA, "approve", "", T, "a".repeat(64))!;
    expect(turnOf(b)).toBe("Designer");
    expect([designReady(b, T, M).stage, designReady(b, T, M).designRound]).toEqual(["building", undefined]);
  });
});
