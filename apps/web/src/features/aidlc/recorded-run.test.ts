import { describe, expect, it } from "vitest";
import {
  askQuestion, buildReady, ciResult, decideG1, decideG2, decideParked, designReady, effectApplied, gateTimeout, intakeDone, kill, newRun, planReady, qaResult, reviewReady, rosterUpdate,
  securityResult, systemStop, triaged, type ConditionalAgent, type RunState, type Viewer,
} from "@starterkit/shared/aidlc/run";
import { toEvents, type RunEvent } from "@starterkit/shared/aidlc/events";
import { importLog } from "@starterkit/shared/aidlc/recorded";
import { flowRows, kpis } from "./detail-model";
import { filesOf } from "./files-model";
import { networkOfRun } from "./network";
import { officeOf } from "./office-model";
import { roleRail } from "./role-rail";
import { placeKnown, stood, withRoster } from "./run-place";
import { steps } from "@starterkit/shared/aidlc/run";

/**
 * A recorded run as the page gets it: the engine's log through `importLog`, then the stage the API sends for it
 * (`detail()` in the API's aidlc service: the row's stage, "recorded" when the log shows none).
 */
const sent = (log: readonly unknown[]): { run: RunState; events: RunEvent[] } => {
  const out = importLog(JSON.parse(JSON.stringify(log)) as unknown[], { id: 9, title: "x", sha256: "e".repeat(64) });
  if ("problem" in out) throw new Error(out.problem);
  return { run: { ...out.record.run, stage: (out.record.recorded!.stage ?? "recorded") as RunState["stage"] }, events: out.events };
};
const M = { cost: 0.01, ms: 1000 };
const PO: Viewer = { person: "rina", role: "Owner" }, ADMIN: Viewer = { person: "dimas", role: "Approver" }, BOSS: Viewer = { person: "sari", role: "Admin" };
const SEV = { Low: 0, Medium: 0, High: 0, Critical: 0 };
const ROLES: ConditionalAgent[] = ["Architect", "Designer", "Security"];
const planning = () => triaged(intakeDone(newRun({ id: 7, title: "Add a date filter", text: "New filter", requester: "rina", at: 0, roles: ROLES }), 1), 2);
const g1 = () => reviewReady(planReady(rosterUpdate(planning(), "Designer", true, 3), 3, M), 4, M);
const building = () => designReady(effectApplied(decideG1(g1(), PO, "approve", "", 5)!, { kind: "lock", sha: "a".repeat(40) }, 6), 7, M);
const ci = () => buildReady(building(), 8, M);
const security = () => ciResult(rosterUpdate(ci(), "Security", true, 9), true, 9, 100);
const qa = () => securityResult(security(), SEV, 10, M);
const verified = () => qaResult(qa(), "PASS", 11, M);
const Q = { text: "Which date?", options: ["Sent", "Paid"], blocking: true };
const stop = (r: RunState) => systemStop(r, "killSwitch", "On.", 20);

const VIEWS = (x: ReturnType<typeof sent>) => {
  const { run, events } = x, rows = flowRows(run, events, () => undefined, 99, true), n = networkOfRun(run, { recorded: true });
  return {
    stepper: rows.find((r) => r.state === "stopped" || r.state === "current")?.key, done: kpis(run, events, 99, true).done,
    desk: n.columns.flat().find((d) => d.state === "stopped")?.id, office: officeOf(steps(stood(run, true)), n).stage,
  };
};

describe("a recorded run stands where its log ends, in every view", () => {
  it("the log ends during planning, building, the checks or QA (the API sends the stage \"recorded\")", () => {
    for (const [r, stepper, done, desk] of [[planning(), "plan", 2, "planner"], [building(), "build", 4, "builder"], [ci(), "checks", 5, "ci"], [security(), "qa", 6, "security"], [qa(), "qa", 6, "qa"]] as const) {
      const x = sent(toEvents(r));
      expect(VIEWS(x)).toEqual({ stepper, done, desk, office: "ended" });
      expect(placeKnown(x.run, true)).toBe(true);
    }
    // A person decided after the last wait, and the log ends there.
    expect(sent(toEvents(decideParked(stop(qa()), BOSS, "resume", "", 21)!)).run.stage).toBe("recorded");
    expect(VIEWS(sent(toEvents(decideParked(stop(qa()), BOSS, "resume", "", 21)!)))).toMatchObject({ stepper: "qa", desk: "qa" });
  });
  it("the log ends at an open question, also when it timed out", () => {
    const asked = askQuestion(building(), "Builder", Q, 8);
    expect(sent(toEvents(asked)).run).toMatchObject({ stage: "needsInput", resume: null });
    for (const r of [asked, gateTimeout(gateTimeout(asked, 9), 10)]) expect(VIEWS(sent(toEvents(r)))).toEqual({ stepper: "build", done: 4, desk: "builder", office: "ended" });
    expect(VIEWS(sent(toEvents(askQuestion(planning(), "Planner", Q, 3))))).toMatchObject({ stepper: "plan", desk: "planner" });
  });
  it("the log ends killed, rejected, closed or parked", () => {
    expect(sent(toEvents(kill(qa(), BOSS, "", 20)!)).run).toMatchObject({ stage: "killed", from: null });
    expect(VIEWS(sent(toEvents(kill(qa(), BOSS, "", 20)!)))).toMatchObject({ stepper: "qa", done: 6, desk: "qa" });
    expect(VIEWS(sent(toEvents(kill(stop(building()), BOSS, "", 21)!)))).toMatchObject({ stepper: "build", done: 4, desk: "builder" });
    expect(VIEWS(sent(toEvents(decideG1(g1(), PO, "reject", "No", 5)!)))).toMatchObject({ stepper: "planApproval", done: 3, desk: "owner" });
    expect(VIEWS(sent(toEvents(decideG2(verified(), ADMIN, "reject", "No", 12)!)))).toMatchObject({ stepper: "finalApproval", done: 7, desk: "approver" });
    expect(VIEWS(sent(toEvents(decideParked(stop(ci()), BOSS, "close", "", 21)!)))).toMatchObject({ stepper: "checks", done: 5, desk: "ci" });
    expect(VIEWS(sent(toEvents(stop(qa()))))).toMatchObject({ stepper: "qa", desk: "qa" });
  });
  it("a merged run reviewed by a person afterwards is still merged", () => {
    const merged = effectApplied(decideG2(verified(), ADMIN, "approve", "", 12)!, { kind: "merge", sha: "b".repeat(40) }, 13, { deploy: false });
    const log = [...toEvents(merged), { ...toEvents(merged)[0]!, seq: merged.log.length + 1, title: "Human review", text: "Fine." }];
    expect(sent(log).run.stage).toBe("recorded");
    expect(VIEWS(sent(log))).toMatchObject({ stepper: undefined, done: 9 });
  });
  it("a log that stopped at the request stands there; one that went on without naming a step proves no place", () => {
    const start = newRun({ id: 7, title: "x", text: "x", requester: "rina", at: 0 });
    expect(VIEWS(sent(toEvents(start)))).toMatchObject({ stepper: "triage", done: 1 });
    expect(placeKnown(sent(toEvents(start)).run, true)).toBe(true);
    const old = toEvents({ ...start, log: [...start.log, { actor: "Builder", title: "Wrote the code", text: "", at: 5 }] });
    const x = sent(old);
    expect(placeKnown(x.run, true)).toBe(false);
    expect(kpis(x.run, x.events, 9, true).done).toBeNull();
    // The same after a step the log does name: QA's words cannot come from the planning it names last.
    const later = toEvents({ ...planning(), log: [...planning().log, { actor: "QA", title: "Looked at it", text: "", at: 5 }] });
    expect(placeKnown(sent(later).run, true)).toBe(false);
  });
});

describe("a recorded run's agents", () => {
  const ON = ["Planner", "Architect", "Designer", "Builder", "Security", "QA"];
  it("come from its log; for one imported before the log kept them, from its events", () => {
    const x = sent(toEvents(verified()));
    const on = (r: RunState) => roleRail(stood(r, true), null).filter((a) => a.state !== "skipped").map((a) => a.agent);
    expect(on(x.run)).toEqual(ON);
    const before = { ...x.run, log: x.run.log.map(({ roster: _roster, ...e }) => e) };
    expect(on(before)).not.toContain("Security");
    expect(on(withRoster(before, x.events))).toEqual(ON);
    expect(withRoster(x.run, [])).toBe(x.run);
  });
});

describe("the check's result is the run's own, whatever part of its events is here", () => {
  it("the newest page is missing: the tile, the checks row and the Files tab say passed, as the run does", () => {
    const failed = ciResult(ci(), false, 9, 100), run = qaResult(ciResult(buildReady(failed, 10, M), true, 11, 100), "FAIL", 12, M), again = qaResult(ciResult(buildReady(run, 13, M), true, 14, 100), "PASS", 15, M);
    const part = toEvents(again).slice(0, failed.log.length);
    expect(part.at(-1)!.title).not.toBe("CI green");
    expect(kpis(again, part, 99).checks.code).toBe("passed");
    const row = (k: string) => flowRows(again, part, () => undefined, 99).find((r) => r.key === k)!;
    expect(row("checks").outcome).toMatchObject({ passed: true });
    expect(row("qa").outcome).toMatchObject({ verdict: "PASS" });
    expect(filesOf(again, part).items.checks.mark).toBe("passed");
    expect(filesOf(again, part).items.review.mark).toBe("passed");
  });
});
