import { describe, expect, it } from "vitest";
import { combinedNetwork, linesOfRun, type NetworkLog } from "./combined-network";
import { makeEvent, type RunEvent } from "./events";
import type { Actor } from "./run";

/** Insights / Results, the combined network (PRD §12.10.3, FR-UI-25): lines counted from each run's log only. */
let seq = 0;
const ev = (actor: Actor, title: string, extra: Partial<RunEvent> = {}): RunEvent =>
  ({ ...makeEvent({ run: 1, seq: ++seq, at: seq * 1000, actor, kind: "step", title, text: "", policyVersion: "1" }), ...extra });
const run = (...events: RunEvent[]): NetworkLog => ({ events, complete: true });
const lines = (log: NetworkLog) => Object.fromEntries(linesOfRun(log) ?? []);

describe("linesOfRun", () => {
  it("a light path run: the Product Owner hands straight to the Software Engineer, and a CI failure runs back once", () => {
    expect(lines(run(
      ev("Owner", "Request sent"), ev("Builder", "Change pushed"), ev("CI", "CI failed (1/2)"), ev("Orchestrator", "Retry at high effort"), ev("Builder", "Fix pushed (effort high)"),
      ev("CI", "CI green"), ev("QA", "QA verdict: PASS"), ev("Orchestrator", "Verified PR: waiting for G2"), ev("Admin", "G2 approved", { person: "Rina" }),
    ))).toEqual({ "owner>builder": 1, "builder>ci": 1, "ci>qa": 1, "qa>approver": 1, "ci>builder": 1 });
  });

  it("an engine handoff and the title beside it count one line once", () => {
    expect(lines(run(
      ev("Owner", "Request sent"), ev("Planner", "Business requirements ready"),
      ev("Orchestrator", "Work handed over", { handoff: { from: "Planner", to: "Builder", artifacts: [] } }), ev("Builder", "Change pushed"),
    ))).toEqual({ "owner>planner": 1, "planner>builder": 1 });
  });

  it("a handoff alone says both desks were reached, the one it came from ran; a retired role sits at the desk that took its job", () => {
    expect(lines(run(
      ev("Owner", "Request sent"), ev("Orchestrator", "Work handed over", { handoff: { from: "BusinessAnalyst", to: "Designer", artifacts: [] } }),
    ))).toEqual({ "owner>planner": 1, "planner>designer": 1 });
  });

  it("a run still at work counts the line into the desk at work, and nothing past it", () => {
    expect(lines(run(ev("Owner", "Request sent"), ev("Planner", "Step started")))).toEqual({ "owner>planner": 1 });
  });

  it("parking counts from the desk the log last reached, the Product Owner's before anyone else's; each check's send-back counts every time", () => {
    expect(lines(run(
      ev("Owner", "Request sent"), ev("Planner", "Business requirements ready"), ev("Orchestrator", "Waiting for G1"), ev("Orchestrator", "Run parked"),
      ev("Owner", "G1 approved", { person: "Dimas" }), ev("Builder", "Change pushed"), ev("CI", "CI failed (1/2)"), ev("Orchestrator", "Retry at high effort"), ev("CI", "CI failed (2/2)"), ev("Orchestrator", "Run parked"),
    ))).toEqual({ "owner>planner": 1, "planner>builder": 1, "builder>ci": 1, "owner>parked": 1, "ci>parked": 1, "ci>builder": 1 });
  });

  it("the CI failure that used the last round parked the run: it went to the shelf, not back to the Software Engineer", () => {
    expect(lines(run(ev("Owner", "Request sent"), ev("Builder", "Change pushed"), ev("CI", "CI failed (1/1)"), ev("Orchestrator", "Run parked"))))
      .toEqual({ "owner>builder": 1, "builder>ci": 1, "ci>parked": 1 });
  });

  it("a QA FAIL goes back to the Software Engineer only with a rework; with a replan it went to the System Analyst, at the limit to the shelf", () => {
    const qa = (after: string) => lines(run(ev("Owner", "Request sent"), ev("Builder", "Change pushed"), ev("CI", "CI green"), ev("QA", "QA verdict: FAIL"), ev("Orchestrator", after)));
    expect(qa("Rework 1/2")["qa>builder"]).toBe(1);
    expect(qa("Replan 1/1")["qa>builder"]).toBeUndefined();
    expect(qa("Run parked")).toMatchObject({ "qa>parked": 1 });
    expect(qa("Run parked")["qa>builder"]).toBeUndefined();
  });

  it("a retired role's own events count at the desk that took its job over", () => {
    expect(lines(run(ev("Owner", "Request sent"), ev("BusinessAnalyst", "Business requirements ready"), ev("Builder", "Change pushed"))))
      .toEqual({ "owner>planner": 1, "planner>builder": 1 });
  });

  it("a person who is an Approver deciding G1 does not reach the final approval's desk", () => {
    expect(lines(run(ev("Owner", "Request sent"), ev("Approver", "G1 approved", { person: "Eko" })))).toEqual({});
  });

  it("the Security Engineer and QA sending work back are lines of their own", () => {
    expect(lines(run(
      ev("Owner", "Request sent"), ev("Builder", "Change pushed"), ev("CI", "CI green"),
      ev("Security", "Security review: work sent back", { security: { counts: { Critical: 0, High: 1, Medium: 0, Low: 0 }, returned: true } }),
      ev("Orchestrator", "Rework 1/2"), ev("QA", "QA verdict: FAIL"), ev("Orchestrator", "Rework 2/2"),
    ))).toMatchObject({ "security>builder": 1, "qa>builder": 1, "ci>security": 1, "ci>qa": 1 });
  });

  it("a log that is not whole is not guessed at", () => {
    expect(linesOfRun({ events: [ev("Owner", "Request sent")], complete: false })).toBeNull();
    expect(linesOfRun(run())).toBeNull();
    expect(linesOfRun(run(ev("Builder", "Change pushed")))).toBeNull();
  });
});

describe("combinedNetwork", () => {
  const a = run(ev("Owner", "Request sent"), ev("Builder", "Change pushed"), ev("CI", "CI failed (1/2)"), ev("Orchestrator", "Retry at high effort"), ev("CI", "CI failed (2/2)"), ev("Orchestrator", "Run parked"));
  const b = run(ev("Owner", "Request sent"), ev("Builder", "Change pushed"), ev("CI", "CI failed (1/2)"), ev("Orchestrator", "Retry at high effort"), ev("CI", "CI green"));
  const broken: NetworkLog = { events: [ev("Owner", "Request sent")], complete: false };

  it("adds the runs up: handoff lines by runs, send-backs by times, and says how many logs it could not read", () => {
    const n = combinedNetwork([a, b, broken]);
    expect(n).toMatchObject({ read: 2, unread: 1, desks: ["owner", "builder", "ci"] });
    expect(n.lines).toEqual(expect.arrayContaining([
      { key: "owner>builder", from: "owner", to: "builder", kind: "handoff", times: 2, runs: 2 },
      { key: "ci>builder", from: "ci", to: "builder", kind: "back", times: 2, runs: 2 },
    ]));
  });

  it("a parked line ends at the shelf", () => {
    const n = combinedNetwork([run(ev("Owner", "Request sent"), ev("Orchestrator", "Run parked"))]);
    expect(n.lines).toEqual([{ key: "owner>parked", from: "owner", to: "parked", kind: "parked", times: 1, runs: 1 }]);
    expect(n.desks).toEqual(["owner"]);
  });
});
