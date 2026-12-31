import { describe, expect, it } from "vitest";
import { checkList, evidenceOf, g2Checks, proofGiven, validEvidence } from "./evidence";
import { parseEvent, toEvents } from "./events";
import { recommend } from "./recommend";
import {
  buildReady, checkAgain, checkAgainProblem, ciResult, decideG1, decideG2, decideReleaseAgain, decisionCode, deploySha, effectApplied, intakeDone, isEnded, mergeAfterSync, newRun, planReady, POLICY, qaResult,
  releaseAgainProblem, settleAgain, syncedWithMain, triaged, versionInMain, withReviewSha, type RunState, type Viewer,
} from "./run";
import { ciPassed, untriedOf, validUntried, type Untried } from "./untried";

const T = 1_800_000_000_000, M = { cost: 0.1, ms: 1000 }, OPEN = { ...POLICY, noLimits: true }, SHA = "c".repeat(40);
const RINA: Viewer = { person: "Rina", role: "Approver" }, NONE: Untried = { kind: "flutter", missing: ["Flutter", "package bloc"] };
const built = () => {
  const g1 = planReady(triaged(intakeDone(newRun({ id: 1, title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV.", requester: "Rina", at: T }), T), T), T, M);
  return buildReady(effectApplied(decideG1(g1, { person: "Ana", role: "Owner" }, "approve", "", T)!, { kind: "lock", sha: "b".repeat(40) }, T), T, M);
};
const judged = (r: RunState, u?: Untried) => withReviewSha(qaResult(ciResult(r, true, T, 500, OPEN, u), "PASS", T, M, OPEN), SHA);
const waits = () => judged(built(), NONE), knows = (r: RunState) => decideG2(r, RINA, "approve", "", T, OPEN, SHA, true)!;
const merge = (r: RunState, deploy?: boolean) => effectApplied(r, { kind: "merge", sha: "d".repeat(40) }, T, { deploy });
const last = (r: RunState) => r.log.at(-1)!;

describe("an app nobody could build or try", () => {
  it("goes on to QA under a name of its own, and the next round forgets it", () => {
    const r = ciResult(built(), true, T, 500, OPEN, NONE);
    expect([r.stage, r.untried, last(r).title]).toEqual(["qa", NONE, "CI green, app not tried"]);
    expect(last(r).text).toBe("What can run here passes. Nobody has built or tried this Flutter app. Not on this computer: Flutter, package bloc. Failed CI rounds this run: 0.");
    expect(r.log.some((e) => e.title === "CI green")).toBe(false);
    expect([ciPassed("CI green, app not tried"), ciPassed("CI green"), ciPassed("CI failed (1)")]).toEqual([true, true, false]);
    const again = decideG2(waits(), RINA, "rework", "Change the label.", T, OPEN)!;
    expect([again.stage, again.untried]).toEqual(["building", undefined]);
    // Red is red, whatever is missing.
    expect(ciResult(built(), false, T, 500, OPEN, NONE)).toMatchObject({ stage: "building" });
  });
  it("is approved only by who says they know it; the log keeps that, and it is never released", () => {
    expect(decisionCode(RINA, waits(), "g2", "approve", "", SHA, OPEN)).toEqual({ code: "untriedUnread" });
    expect(decideG2(waits(), RINA, "approve", "", T, OPEN, SHA)).toBeNull();
    expect(decideG2(waits(), RINA, "reject", "No.", T, OPEN, SHA)!.stage).toBe("rejected");
    const yes = knows(waits()), main = merge(yes, true);
    expect(last(yes).text).toBe("Evidence bundle read. Approved knowing that nobody has built or tried the app. Not on this computer: Flutter, package bloc. The merge is applied next. No reason given.");
    expect([main.stage, main.applying, last(main).title, main.untried]).toEqual(["merged", null, "Not released", NONE]);
    // An app that was tried goes to its test server as before, and needs no such word.
    expect(merge(decideG2(judged(built()), RINA, "approve", "", T, OPEN, SHA)!, true).stage).toBe("staging");
  });
  it("counts as passed nowhere: the evidence, the checks and the suggestion", () => {
    const facts = { ci: { pass: true, round: 1, untried: NONE }, qa: { verdict: "PASS" as const, findings: proofGiven([{ criterion: "AC-1", met: true, evidence: "x", proof: "test" as const }], 0, true) },
      lockedUnchanged: true, configUnchanged: true, killSwitchActive: false, security: null, files: [{ path: "lib/a.dart", added: 1, removed: 0 }], risk: "Low" as const };
    const e = evidenceOf(facts), low = { ...waits(), triage: { path: "full" as const, risk: "Low" as const, rule: "" } };
    expect([e.ci, e.qa!.criteria[0]!.proof, checkList(g2Checks(e))[0]]).toEqual([{ green: true, round: 1, untried: NONE }, "code", ["ci", null]]);
    expect(validEvidence(JSON.parse(JSON.stringify(e)))).toEqual(e);
    expect(validEvidence({ ...e, ci: { ...e.ci, untried: { kind: "flutter", missing: [] } } })).toBeNull();
    expect(recommend({ gate: "g2", run: low, checks: g2Checks(e), files: 1, policy: OPEN })).toEqual({ choice: null, because: "notTried" });
    const kept = toEvents(knows(waits()));
    expect(kept.map((x) => parseEvent(JSON.parse(JSON.stringify(x))))).toEqual(kept);
  });
  it("its names are plain lines, never more than fit", () => {
    expect(untriedOf({ kind: "kotlin", missing: ["Java 17", " a\u202e\nb ", "", ...Array(12).fill("x".repeat(200))] })).toEqual({ kind: "kotlin", missing: ["Java 17", "a b", ...Array(7).fill("x".repeat(120))] });
    for (const bad of [null, {}, { kind: "swift", missing: ["x"] }, { kind: "toString", missing: ["x"] }, { kind: "flutter", missing: [1] }, { kind: "flutter", missing: ["x".repeat(121)] }]) expect(validUntried(bad)).toBeNull();
  });
});

describe("checked again by a person", () => {
  it("only such an app, waiting for the final approval or in main", () => {
    expect(checkAgainProblem(waits())).toBeNull();
    for (const r of [judged(built()), built(), knows(waits()), { ...waits(), stage: "parked" as const }]) expect(checkAgainProblem(r)).not.toBeNull();
  });
  it("the tools are still missing: back where it stood, with its verdict, and QA is not called", () => {
    for (const r of [waits(), merge(knows(waits()))]) {
      const asked = checkAgain(r, RINA, "Flutter is here.", T)!;
      expect([asked.stage, asked.untried, asked.verdict]).toEqual(["ci", undefined, null]);
      const back = ciResult(asked, true, T, 500, OPEN, NONE);
      expect([back.stage, back.untried, back.verdict, back.reviewSha, back.again, last(back).title]).toEqual([r.stage, NONE, "PASS", SHA, undefined, "App still not tried"]);
    }
  });
  it("tried and passed: the final approval waits as before; what is in main stays there and is not merged twice", () => {
    const open = settleAgain(judged(checkAgain(waits(), RINA, "", T)!), T, true);
    expect([open.stage, open.untried, open.again, decideG2(open, RINA, "approve", "", T, OPEN, SHA)?.applying?.kind]).toEqual(["verified", undefined, undefined, "merge"]);
    const main = checkAgain(merge(knows(waits())), RINA, "", T)!;
    expect(isEnded(main)).toBe(false);
    expect([settleAgain(judged(main), T, true)].map((r) => [r.stage, r.applying, last(r).title, isEnded(r)])).toEqual([["merged", null, "App tried", true]]);
    // The formatter or anything else changed it on the way: what is in main is not what was judged.
    expect([settleAgain(judged(main), T, false)].map((r) => [r.stage, r.again, last(r).title])).toEqual([["verified", undefined, "Final approval asked again"]]);
  });
  it("is released only once it was tried, also through the release of a version in main", () => {
    const main = merge(knows(waits()), true), older = merge(decideG2(judged(built()), RINA, "approve", "", T, OPEN, SHA)!, true);
    expect([deploySha(main), releaseAgainProblem(main), decideReleaseAgain(main, RINA, "", T)]).toEqual(["d".repeat(40), "Nobody has built or tried this app, so it can't be released.", null]);
    expect([versionInMain([{ run: main }]), versionInMain([{ run: older }, { run: main }])?.run]).toEqual([null, older]);
    // While it is being tried, or while a red result is repaired, it is not over.
    const trying = checkAgain(main, RINA, "", T)!;
    expect([trying, ciResult(trying, false, T, 500, OPEN)].map(releaseAgainProblem)).toEqual(Array(2).fill("This request's release is not over, so it can't be started again."));
    const tried = settleAgain(judged(trying), T, true);
    expect([releaseAgainProblem(tried), versionInMain([{ run: tried }])?.run, decideReleaseAgain(tried, RINA, "", T)?.applying]).toEqual([null, tried, { kind: "staging", ready: false, sha: "d".repeat(40) }]);
    // Without a way to go live nothing is recorded, as for any other app.
    expect(deploySha(merge(knows(waits()), false))).toBeNull();
  });
  it("red: the Software Engineer repairs it, also what was approved before, and the repair needs an approval of its own", () => {
    const red = ciResult(checkAgain(merge(knows(waits())), RINA, "", T)!, false, T, 500, OPEN);
    expect([red.stage, red.again]).toEqual(["building", undefined]);
    const fixed = settleAgain(judged(buildReady(red, T, M)), T, false);
    expect([fixed.stage, fixed.applying ?? null, isEnded(fixed)]).toEqual(["verified", null, false]);
  });
});

describe("main moved after the approval", () => {
  const synced = (approved: RunState, u?: Untried) => mergeAfterSync(judged(syncedWithMain(approved, "f".repeat(40), [], T), u), T);
  it("the approval stands for what it was given for, never for an app that could no longer be tried", () => {
    expect(synced(knows(waits()), NONE).applying).toEqual({ kind: "merge", sha: SHA, by: "Rina", untried: true });
    const tried = decideG2(judged(built()), RINA, "approve", "", T, OPEN, SHA)!;
    expect(synced(tried).applying?.kind).toBe("merge");
    const lost = synced(tried, NONE);
    expect([lost.applying ?? null, last(lost).title]).toEqual([null, "Final approval asked again"]);
  });
});
