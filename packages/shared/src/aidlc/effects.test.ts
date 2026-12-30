import { describe, expect, it } from "vitest";
import {
  buildReady, ciResult, decideG1, decideG2, decideParked, decisionProblem, effectApplied, effectRefused, intakeDone, mergeConflicted, newRun, planReady, qaResult, status,
  systemStop, triaged, withBaseline, withReviewSha, type RunState, type Viewer,
} from "./run";

/**
 * Option A (design ruling on WB 4): a person decides on the recorded version in the database; the git effect (create the
 * run branch, lock the acceptance tests, merge) is the worker's, applied afterwards, recorded as its own event, and refused
 * (the run parks, "Changed after the decision") when git no longer matches what was approved.
 */
const T = 1_800_000_000_000;
const M = { cost: 0.1, ms: 1000 };
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const ANA = v("Ana", "Owner"), DIMAS = v("Dimas", "Approver"), EKO = v("Eko", "Approver");
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const HIGH = { title: "Change the login rate limit", text: "Sign-in allows 5 attempts per minute instead of 10." };
const SHA = "c".repeat(40), HEAD = "d".repeat(40);

const atG1 = (t = FULL) => withBaseline(planReady(triaged(intakeDone(newRun({ id: 1, ...t, requester: "Rina", at: T }), T), T), T, M), "a".repeat(64));
function verified(t = FULL): RunState {
  let r = decideG1(atG1(t), ANA, "approve", "", T)!;
  r = effectApplied(r, { kind: "lock", sha: HEAD }, T);
  r = ciResult(buildReady(r, T, M), true, T, 500);
  return withReviewSha(qaResult(r, "PASS", T, M), SHA);
}

describe("G1: decided now, tests locked by the worker", () => {
  it("approving binds the Goal Baseline sha256 on the decision and leaves the lock applying; status says so", () => {
    const r = decideG1(atG1(), ANA, "approve", "", T)!;
    expect(r.stage).toBe("building");
    expect(r.applying).toEqual({ kind: "lock", version: "a".repeat(64), by: "Ana" });
    expect(r.log.at(-1)).toMatchObject({ title: "G1 approved", person: "Ana", version: "a".repeat(64) });
    expect(status(r).label).toBe("Applying the decision: locking the acceptance tests");
  });
  it("applied: the lock is its own Orchestrator event with the commit, and applying clears", () => {
    const r = effectApplied(decideG1(atG1(), ANA, "approve", "", T)!, { kind: "lock", sha: HEAD }, T + 1);
    expect(r.applying).toBeNull();
    expect(r.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Acceptance tests locked", text: `Locked at ${HEAD.slice(0, 7)}.` });
  });
  it("refused: the baseline changed after G1, so the run parks for the Owner and resumes at G1 on the new version", () => {
    const r = effectRefused(decideG1(atG1(), ANA, "approve", "", T)!, "The Goal Baseline in git is not the approved one (now bbbbbbbbbbbb).", T + 1, { baselineVersion: "b".repeat(64) });
    expect(r).toMatchObject({ stage: "parked", parkCause: "changed", applying: null });
    expect(r.log.at(-2)).toMatchObject({ actor: "Orchestrator", title: "G1 approval not applied" });
    const card = r.log.at(-1)!.card!;
    expect(card).toMatchObject({ what: "Changed after the decision.", causedBy: "system" });
    expect(card.cause).toMatch(/Ana approved G1.*not the approved one/);
    expect(card.next).toMatch(/^An Owner decides/);
    const back = decideParked(r, ANA, "resume", "Read the new baseline.", T + 2)!;
    expect(back).toMatchObject({ stage: "g1", baselineVersion: "b".repeat(64) });
  });
});

describe("G2: approved now, merged by the worker", () => {
  it("the last approval keeps the run at verified with the merge applying, and no Merged event yet", () => {
    const r = decideG2(verified(), DIMAS, "approve", "", T)!;
    expect(r.stage).toBe("verified");
    expect(r.applying).toEqual({ kind: "merge", sha: SHA, by: "Dimas" });
    expect(r.log.some((e) => e.title === "Merged")).toBe(false);
    expect(status(r).label).toBe("Applying the decision: adding the change to the app");
  });
  it("while a decision is applying, no further G2 decision is taken", () => {
    const r = decideG2(verified(), DIMAS, "approve", "", T)!;
    expect(decisionProblem(EKO, r, "g2", "reject", "No.")).toBe("A decision on this request is being applied. Wait for it to finish.");
    expect(decideG2(r, EKO, "reject", "No.", T)).toBeNull();
  });
  it("a high-risk run's one approval applies the merge too", () => {
    expect(decideG2(verified(HIGH), DIMAS, "approve", "", T)!.applying).toMatchObject({ kind: "merge", by: "Dimas" });
  });
  it("applied: merged with the merge commit as an Orchestrator event", () => {
    const r = effectApplied(decideG2(verified(), DIMAS, "approve", "", T)!, { kind: "merge", sha: HEAD }, T + 1);
    expect(r).toMatchObject({ stage: "merged", applying: null });
    expect(r.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Merged", text: `Merged into main as ${HEAD.slice(0, 7)}.` });
  });
  it("refused: the code moved after G2, so the run parks for an Approver and resumes at CI with no approvals", () => {
    const r = effectRefused(decideG2(verified(), DIMAS, "approve", "", T)!, "Commits after the approved one: cccccc..dddddd (api/tasks.ts).", T + 1);
    expect(r).toMatchObject({ stage: "parked", parkCause: "changed", applying: null });
    expect(r.log.at(-2)).toMatchObject({ title: "G2 approval not applied" });
    expect(r.log.at(-1)!.card!.cause).toMatch(/Dimas approved G2.*api\/tasks\.ts/);
    expect(r.log.at(-1)!.card!.next).toMatch(/^An Approver decides/);
    const back = decideParked(r, EKO, "resume", "Check it again.", T + 2)!;
    expect(back).toMatchObject({ stage: "ci", verdict: null });
  });
});

describe("stopped before a decision was applied (a step that failed, the kill switch): a person decides, nothing goes on by itself", () => {
  const SARI = v("Sari", "Admin");
  const stopped = (r: RunState) => systemStop(r, "stepFailed", "It was tried several times and failed each time.", T + 1);
  const merging = () => stopped(decideG2(verified(), DIMAS, "approve", "", T)!);
  it("reads as parked, not as a merge under way", () => {
    expect(merging()).toMatchObject({ stage: "parked", from: "verified", applying: { kind: "merge", sha: SHA } });
    expect(status(merging())).toEqual({ kind: "parked", label: "Parked" });
  });
  it("a new plan drops the approved merge, and the log says that approval was not applied", () => {
    const again = decideParked(merging(), SARI, "replan", "Not this way.", T + 2)!;
    expect(again).toMatchObject({ stage: "planning", replanning: true, applying: null, verdict: null });
    expect(again.log.slice(-2)).toEqual([
      expect.objectContaining({ actor: "Orchestrator", title: "G2 approval not applied", text: "Dimas approved G2; a new plan was asked for before the merge. Nothing was merged." }),
      expect.objectContaining({ person: "Sari", title: "Manual replan" }),
    ]);
  });
  it("going on merges what was approved, with no second approval", () => {
    expect(decideParked(merging(), SARI, "resume", "", T + 2)).toMatchObject({ stage: "verified", verdict: "PASS", applying: { kind: "merge", sha: SHA, by: "Dimas" } });
  });
  it("tests G1 agreed on but not locked yet are locked first, also with a new plan", () => {
    const again = decideParked(stopped(decideG1(atG1(), ANA, "approve", "", T)!), SARI, "replan", "", T + 2)!;
    expect(again).toMatchObject({ stage: "planning", replanning: true, applying: { kind: "lock" } });
    expect(again.log.some((e) => e.title === "G2 approval not applied")).toBe(false);
  });
});

describe("merge conflict (PRD 0.17 section 7): the change no longer fits main", () => {
  const conflicted = (t = FULL) => mergeConflicted(decideG2(verified(t), DIMAS, "approve", "", T)!, ["src/farewell.ts"], T + 1);
  it("parks with mergeConflict for an Approver: the G2 approval lapses, marked not applied, with the clashing files", () => {
    const r = conflicted();
    expect(r).toMatchObject({ stage: "parked", parkCause: "mergeConflict", applying: null });
    expect(r.log.at(-2)).toMatchObject({ actor: "Orchestrator", title: "G2 approval not applied" });
    const card = r.log.at(-1)!.card!;
    expect(card).toMatchObject({ what: "This change clashes with another run that is already in the app.", causedBy: "system" });
    expect(card.cause).toMatch(/Dimas approved G2.*src\/farewell\.ts/);
    expect(card.next).toMatch(/^An Approver decides/);
  });
  it("only a pending merge can conflict", () => {
    const r = verified();
    expect(mergeConflicted(r, ["src/farewell.ts"], T)).toBe(r);
  });
  it("try again: back to building on a branch restarted from the latest main", () => {
    const back = decideParked(conflicted(), EKO, "resume", "Build it on the new version.", T + 2)!;
    expect(back).toMatchObject({ stage: "building", applying: { kind: "rebase" }, verdict: null });
    expect(status(back).label).toBe("Applying the decision: restarting the run branch from main");
  });
  it("a new plan: back to planning, also from the latest main", () => {
    expect(decideParked(conflicted(), EKO, "replan", "Plan it again.", T + 2)).toMatchObject({ stage: "planning", applying: { kind: "rebase" } });
  });
  it("closing applies nothing", () => {
    expect(decideParked(conflicted(), EKO, "close", "Not needed now.", T + 2)).toMatchObject({ stage: "rejected", applying: null });
  });
  it("applied: the restart is its own Orchestrator event", () => {
    const r = effectApplied(decideParked(conflicted(), EKO, "resume", "Again.", T + 2)!, { kind: "rebase", sha: HEAD }, T + 3);
    expect(r).toMatchObject({ stage: "building", applying: null });
    expect(r.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Run branch restarted from main", text: `aidlc/run-1 from main at ${HEAD.slice(0, 7)}; the run's own files kept.` });
    // The rules of the product it changes were changed in main too: the plan first, and its approval.
    expect(effectApplied({ ...r, applying: { kind: "rebase" } }, { kind: "rebase", sha: HEAD }, T, { planAgain: true })).toMatchObject({ stage: "planning", replanning: false, applying: null });
  });
});

describe("start: a run made outside the engine", () => {
  it("a run created with a pending start shows it, and applying the start records the branch", () => {
    const r = { ...newRun({ id: 3, title: "Fix a label", text: "Typo.", requester: "Rina", at: T }), applying: { kind: "start" as const } };
    expect(status(r).label).toBe("Applying the decision: creating the run branch");
    const s = effectApplied(r, { kind: "start", sha: HEAD }, T + 1);
    expect(s.applying).toBeNull();
    expect(s.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Run branch created", text: `aidlc/run-3 from main at ${HEAD.slice(0, 7)}.` });
  });
});

describe("separationProblem after PRD 0.78: separation of duties is gone, so the API never answers self_approval for a run", () => {
  it("no one is refused, the requester and the G1 approver included", async () => {
    const { separationProblem } = await import("./run");
    const r = verified();
    for (const who of [v("Rina", "Approver"), v("Ana", "Approver"), DIMAS]) expect(separationProblem(who, r)).toBeNull();
  });
});
