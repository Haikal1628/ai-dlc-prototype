import { describe, expect, it } from "vitest";
import { parseTitle } from "./event-titles";
import {
  LOOK_ROUNDS, buildReady, ciResult, decideG1, decideG2, effectApplied, intakeDone, mergeAfterSync, mergeConflicted, newRun, planReady, qaResult, status, syncedWithMain,
  triaged, withBaseline, withReviewSha, type RunState, type Viewer,
} from "./run";

/**
 * Sync before merge (PRD section 7, the row "Sinkron sebelum merge"; kontrak-agent-0.79 section 2, pesanan B1): when main
 * moved since the Verified PR, the run branch is brought onto the latest main and CI and QA run again. Both pass and no file
 * of the run changed on main meanwhile: merged on the G2 approval already given. Files overlap: back to G2 with the new evidence.
 */
const T = 1_800_000_000_000;
const M = { cost: 0.1, ms: 1000 };
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const ANA = v("Ana", "Owner"), DIMAS = v("Dimas", "Approver");
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const SHA = "c".repeat(40), HEAD = "d".repeat(40), MAIN = "e".repeat(40), NEW = "f".repeat(40);

function verified(): RunState {
  let r = decideG1(withBaseline(planReady(triaged(intakeDone(newRun({ id: 1, ...FULL, requester: "Rina", at: T }), T), T), T, M), "a".repeat(64)), ANA, "approve", "", T)!;
  r = effectApplied(r, { kind: "lock", sha: HEAD }, T);
  r = ciResult(buildReady(r, T, M), true, T, 500);
  return withReviewSha(qaResult(r, "PASS", T, M), SHA);
}
const approved = () => decideG2(verified(), DIMAS, "approve", "", T)!;
/** Synced, then CI and QA pass again on the synced commit. */
const recheck = (overlap: string[]) => withReviewSha(qaResult(ciResult(syncedWithMain(approved(), MAIN, overlap, T + 1), true, T + 2, 500), "PASS", T + 3, M), NEW);

describe("sync before merge: main moved since the Verified PR", () => {
  it("the pending merge becomes a sync: back to CI on the synced branch, the approval kept, the old review commit cleared", () => {
    const r = syncedWithMain(approved(), MAIN, [], T + 1);
    expect(r).toMatchObject({ stage: "ci", applying: null, verdict: null, reviewSha: null, synced: { sha: MAIN, by: "Dimas", overlap: [] } });
    expect(r.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Synced with main" });
    expect(r.log.at(-1)!.text).toMatch(new RegExp(`main at ${MAIN.slice(0, 7)}.*automatic checks and QA run again`));
    expect(parseTitle("Synced with main")?.key).toBe("syncedWithMain");
    expect(status(r).kind).toBe("working");
  });
  it("only a pending merge syncs", () => {
    const r = verified();
    expect(syncedWithMain(r, MAIN, [], T)).toBe(r);
  });
  it("CI and QA pass and no file overlaps: merged on the G2 approval already given, said in the log", () => {
    const r = mergeAfterSync(recheck([]), T + 4);
    expect(r).toMatchObject({ stage: "verified", applying: { kind: "merge", sha: NEW, by: "Dimas" } });
    expect(r.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Merging after the sync" });
    expect(r.log.at(-1)!.text).toMatch(/Dimas's final approval stands/);
    expect(parseTitle("Merging after the sync")?.key).toBe("mergeAfterSync");
  });
  it("files overlap: no merge on the old approval; the run waits at G2 with the new evidence and names the files", () => {
    const before = recheck(["src/report.ts"]);
    const r = mergeAfterSync(before, T + 4);
    expect(r.applying ?? null).toBeNull();
    expect(r.stage).toBe("verified");
    expect(r.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Final approval asked again" });
    expect(r.log.at(-1)!.text).toMatch(/src\/report\.ts/);
    expect(parseTitle("Final approval asked again")?.key).toBe("finalAskedAgain");
    // a new G2 approval merges, and clears the sync
    const again = decideG2(r, DIMAS, "approve", "Read the new evidence.", T + 5)!;
    expect(again).toMatchObject({ applying: { kind: "merge", sha: NEW, by: "Dimas" }, synced: null });
  });
  it("only the look is left open on the combined code: the approval is asked again and the log says why", () => {
    const r = mergeAfterSync({ ...recheck([]), verdict: "FAIL", looks: LOOK_ROUNDS }, T + 4);
    expect(r.applying ?? null).toBeNull();
    expect(r.log.at(-1)).toMatchObject({ title: "Final approval asked again" });
    expect(r.log.at(-1)!.text).toMatch(/open points in the look only. Dimas's earlier approval/);
    const failed = { ...recheck([]), verdict: "FAIL" as const };
    expect(mergeAfterSync(failed, T + 4)).toBe(failed);
  });
  it("a run that never synced is left alone", () => {
    const r = verified();
    expect(mergeAfterSync(r, T)).toBe(r);
  });
  it("CI fails after the sync: the usual way back to the Software Engineer, and the old approval no longer stands", () => {
    const r = ciResult(syncedWithMain(approved(), MAIN, [], T + 1), false, T + 2, 500);
    expect(r).toMatchObject({ stage: "building", synced: null });
  });
  it("new code after the sync never merges on the old approval: QA FAIL, rework, PASS waits for a new final approval", () => {
    let r = qaResult(ciResult(syncedWithMain(approved(), MAIN, [], T + 1), true, T + 2, 500), "FAIL", T + 3, M);
    expect(r).toMatchObject({ stage: "building", synced: null });
    r = withReviewSha(qaResult(ciResult(buildReady(r, T + 4, M), true, T + 5, 500), "PASS", T + 6, M), NEW);
    const after = mergeAfterSync(r, T + 7);
    expect(after.applying ?? null).toBeNull();
    expect(after.log.some((e) => e.title === "Merging after the sync")).toBe(false);
  });
  it("a final approval asked again, then sent back for rework, drops the sync", () => {
    const asked = mergeAfterSync(recheck(["src/report.ts"]), T + 4);
    expect(decideG2(asked, DIMAS, "rework", "Rename it.", T + 5)).toMatchObject({ stage: "building", synced: null });
  });
  it("the merge after the sync names the commit the approval is applied to", () => {
    expect(mergeAfterSync(recheck([]), T + 4).log.at(-1)).toMatchObject({ version: NEW });
  });
  it("a merge after a sync that clashes still parks as a merge conflict, and the sync is cleared", () => {
    const r = mergeConflicted(mergeAfterSync(recheck([]), T + 4), ["src/x.ts"], T + 5);
    expect(r).toMatchObject({ stage: "parked", parkCause: "mergeConflict", synced: null });
  });
  it("the merge clears the sync", () => {
    const r = effectApplied(mergeAfterSync(recheck([]), T + 4), { kind: "merge", sha: NEW }, T + 5);
    expect(r).toMatchObject({ stage: "merged", synced: null });
  });
});
