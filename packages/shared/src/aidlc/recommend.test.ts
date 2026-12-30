import { describe, expect, it } from "vitest";
import { newRun, type BlockedBy, type ParkCause, type Risk, type RunState } from "./run";
import { recommend, type G2Checks } from "./recommend";

/** A run in the given state; only the fields recommend() reads matter. */
const run = (o: Partial<RunState> & { path?: "light" | "full"; risk?: Risk }): RunState => {
  const r = newRun({ id: 1, title: "Add a date filter", text: "Filter the shipping report by date.", requester: "Rina", at: 0 });
  const { path = "full", risk = "Medium", ...rest } = o;
  return { ...r, triage: { path, risk, rule: "test" }, ...rest };
};
const parked = (cause: ParkCause, o: Partial<RunState> & { path?: "light" | "full"; risk?: Risk; blockedBy?: BlockedBy } = {}) =>
  recommend({ gate: "parked", run: run({ stage: "parked", parkCause: cause, ...o }) });
const ALL: G2Checks = { ci: true, qaAllMet: true, safety: true, lockedUnchanged: true, configUnchanged: true };
const g2 = (checks: Partial<G2Checks> | null, risk: Risk = "Medium") =>
  recommend({ gate: "g2", run: run({ stage: "verified", verdict: "PASS", risk }), checks: checks && { ...ALL, ...checks } });

describe("recommend: G2 (decision 24, stage 1)", () => {
  it("approve only when every check passed and the risk is not high", () => {
    expect(g2({})).toEqual({ choice: "approve", because: "allChecks" });
  });
  it("never approve work that changed no file, whatever the checks say; an unknown count changes nothing", () => {
    const of = (files?: number) => recommend({ gate: "g2", run: run({ stage: "verified", verdict: "PASS" }), checks: ALL, files });
    expect(of(0)).toEqual({ choice: null, because: "noChange" });
    expect([of(1)?.choice, of(undefined)?.choice]).toEqual(["approve", "approve"]);
  });
  it("no recommendation, with the reason, when a check failed, is missing, or the risk is high", () => {
    expect(g2({ ci: false })).toEqual({ choice: null, because: "checkFailed" });
    expect(g2({ qaAllMet: false })).toEqual({ choice: null, because: "checkFailed" });
    expect(g2({ safety: false })).toEqual({ choice: null, because: "checkFailed" });
    expect(g2({ lockedUnchanged: false })).toEqual({ choice: null, because: "checkFailed" });
    expect(g2({ configUnchanged: false })).toEqual({ choice: null, because: "checkFailed" });
    expect(g2(null)).toEqual({ choice: null, because: "checksMissing" });
    expect(g2({ ci: undefined as unknown as boolean })).toEqual({ choice: null, because: "checksMissing" });
    expect(g2({}, "High")).toEqual({ choice: null, because: "highRisk" });
  });
  it("a verdict other than PASS never gets approve", () => {
    expect(recommend({ gate: "g2", run: run({ stage: "verified", verdict: "FAIL" }), checks: ALL })).toEqual({ choice: null, because: "checkFailed" });
  });
});

describe("recommend: a parked run, by its cause", () => {
  it("QA, rework-request and spec or scope blocks: replan while the full path has one left", () => {
    expect(parked("qaLimit")).toEqual({ choice: "replan", because: "replanFresh" });
    expect(parked("reworkRequestLimit")).toEqual({ choice: "replan", because: "replanFresh" });
    expect(parked("blocked", { blockedBy: "spec" })).toEqual({ choice: "replan", because: "replanFresh" });
    expect(parked("blocked", { blockedBy: "scope" })).toEqual({ choice: "replan", because: "replanFresh" });
    expect(parked("qaLimit", { replans: 1 })).toEqual({ choice: null, because: "noReplanLeft" });
    expect(parked("qaLimit", { path: "light" })).toEqual({ choice: null, because: "noReplanLeft" });
  });
  it("a merge conflict: a new plan from the latest main while one is left, else no recommendation (PRD 12.13 item 6)", () => {
    expect(parked("mergeConflict")).toEqual({ choice: "replan", because: "replanFresh" });
    expect(parked("mergeConflict", { replans: 1 })).toEqual({ choice: null, because: "noReplanLeft" });
    expect(parked("mergeConflict", { path: "light" })).toEqual({ choice: null, because: "noReplanLeft" });
  });
  it("an unclear verdict, a changed run and a timeout: resume", () => {
    for (const c of ["inconclusive", "changed", "g1Timeout", "g2Timeout", "questionTimeout"] as const) expect(parked(c)).toEqual({ choice: "resume", because: "resumeRetry" });
  });
  it("CI limit: resume on the first park, replan after an earlier resume", () => {
    expect(parked("ciLimit", { ci: 2, totals: { ci: 2, reworks: 0, replans: 0 } })).toEqual({ choice: "resume", because: "resumeRetry" });
    expect(parked("ciLimit", { ci: 2, totals: { ci: 4, reworks: 0, replans: 0 } })).toEqual({ choice: "replan", because: "replanCi" });
    expect(parked("ciLimit", { ci: 2, totals: { ci: 4, reworks: 0, replans: 1 }, replans: 1 })).toEqual({ choice: null, because: "noReplanLeft" });
  });
  it("budget, the gate, access, technical and locked-test blocks and system stops: a person's call, no recommendation", () => {
    expect(parked("budget")).toEqual({ choice: null, because: "personCall" });
    expect(parked("gate")).toEqual({ choice: null, because: "personCall" });
    for (const b of ["access", "technical", "lockedTest"] as const) expect(parked("blocked", { blockedBy: b })).toEqual({ choice: null, because: "personCall" });
    for (const c of ["repoMissing", "liveOff", "killSwitch"] as const) expect(parked(c)).toEqual({ choice: null, because: "personCall" });
  });
  it("high risk: nothing", () => {
    expect(parked("inconclusive", { risk: "High" })).toEqual({ choice: null, because: "highRisk" });
  });
});

describe("recommend: never reject, and no box where stage 1 has nothing to say", () => {
  it("G1 and a question get no box (null)", () => {
    expect(recommend({ gate: "g1", run: run({ stage: "g1" }) })).toBeNull();
    expect(recommend({ gate: "answer", run: run({ stage: "needsInput" }) })).toBeNull();
  });
  it("no input ever yields reject or close", () => {
    const outs = [g2({}), g2({ ci: false }), ...(["ciLimit", "qaLimit", "budget", "gate", "inconclusive"] as const).map((c) => parked(c))];
    for (const o of outs) expect(["reject", "close"]).not.toContain(o?.choice);
  });
});
