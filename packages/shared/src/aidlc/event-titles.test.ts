import { describe, expect, it } from "vitest";
import { EVENT_TITLES, parseTitle, type EventTitleKey } from "./event-titles";
import {
  answerQuestion, planAlsoChanges, askQuestion, buildReady, ciResult, costOverCap, decideG1, decideG2, decideParked, effectApplied, effectRefused, gateFailed, gateTimeout, stepCostStopped, areaMissing, areaRefused, sharedTouched,
  humanReview, intakeDone, kill, lockedTestsNamed, newRun, planReady, POLICY, qaResult, rerouteToFull, stepInterrupted, stepRetried, systemStop, triaged,
  planChecked, upgradeToFull, withBaseline, withReviewSha, SYSTEM_STOPS, type RunState, type SystemStop, type Viewer,
  CONDITIONAL_AGENTS, designReady, requirementsReady, reviewReady, rosterUpdate, securityResult, testsReady,
  decideG3, decideRollback, deployCommandFailed, deployReadiness, productionChecked, rollbackFailed, stagingChecked,
  clashWarning, mergeAfterSync, previewChecked, previewDeferred, previewStopped, syncedWithMain,
} from "./run";
import { requestRecord } from "./store";
import { oldBudgetPark } from "./block-fixtures.test-util";

/**
 * Event titles from the write side (design ruling on W1): every transition that writes a title is driven here, through
 * parks, reroutes, effects and budget and system stops, and every title written must have an entry. The engine's own
 * titles are driven in apps/engine (event-titles-engine.test.ts). Then every entry must have been written by one of them.
 */
const T = 1_800_000_000_000, M = { cost: 0.1, ms: 1000 };
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const OWNER = v("Owen", "Owner"), ANA = v("Ana", "Owner"), DIMAS = v("Dimas", "Approver"), ADMIN = v("Sari", "Admin");
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const HIGH = { title: "Change the login rate limit", text: "Sign-in allows 5 attempts per minute instead of 10." };
/** Written outside the run rules: by the engine (driven in apps/engine) and by the demo seed (checked in apps/api). */
const ENGINE_ONLY: EventTitleKey[] = ["stepStarted", "appliedToBranch", "gatePassed", "gateRefused", "edited", "ran", "queued", "handoff", "autoTestsLocked", "demoData", "pushed", "pushFailed", "pushOff", "tookSource", "tasksUpdated"]; // pushOff, tookSource: the worker's send to and take from the source (source-push.ts)

const start = (t = FULL) => triaged(intakeDone(newRun({ id: 1, ...t, requester: "Rina", at: T }), T), T);
const atG1 = (t = FULL) => withBaseline(planReady(start(t), T, M, ["Default: CSV uses commas."]), "a".repeat(64));
/** Building on the path triage chose: the full path through G1 and its test lock, the light path straight away. */
const building = (t = FULL) => {
  const s = start(t);
  return s.triage?.path === "full" ? effectApplied(decideG1(atG1(t), ANA, "approve", "", T)!, { kind: "lock", sha: "b".repeat(40) }, T) : s;
};
const verified = (t = FULL) => withReviewSha(qaResult(ciResult(buildReady(building(t), T, M), true, T, 500), "PASS", T, M), "c".repeat(40));
/** QA fails every round (the Planner replans when the reworks run out) until the run parks. */
const qaFailsToPark = (r: RunState) => {
  for (let i = 0; i < 20 && r.stage !== "parked"; i++) r = r.stage === "planning" ? planReady(r, T, M) : qaResult(ciResult(buildReady(r, T, M), true, T, 500), "FAIL", T, M);
  return r;
};

function flows(): RunState[] {
  const out: RunState[] = [];
  let step = 0;
  const w = (r: RunState | null) => { step++; if (!r) throw new Error(`flow step ${step} was refused by the rules`); out.push(r); return r; };
  // full path to merge, with a question, a locked test named, a high-risk two-approval G2 and the git effects
  w(lockedTestsNamed(atG1(), ["test/acceptance/login.test.ts"], T));
  const asked = askQuestion(building(), "Builder", { text: "Which delimiter?", options: ["comma", "semicolon"], blocking: true }, T);
  w(answerQuestion(asked, OWNER, "comma", T));
  const hi = verified(HIGH);
  w(effectApplied(w(decideG2(hi, DIMAS, "approve", "ok", T)), { kind: "merge", sha: "d".repeat(40) }, T));
  w(effectApplied(requestRecord({ id: 2, ...FULL, requester: "Rina", at: T }).record.run, { kind: "start", sha: "e".repeat(40) }, T)); // the API's request
  // G1 change and reject, G2 rework (counted and not) and reject, a human review, the kill switch
  w(decideG1(atG1(), ANA, "change", "Tighten the scope.", T));
  w(decideG1(atG1(), ANA, "reject", "Not needed.", T));
  w(decideG2(verified(), DIMAS, "rework", "Rename the column.", T));
  w(decideG2({ ...verified(), reworks: POLICY.rework }, DIMAS, "rework", "Once more.", T)); // past the limit: parks
  w(decideG2(verified(), DIMAS, "reject", "Wrong approach.", T));
  w(humanReview(verified(), DIMAS, { label: "confirmed", blind: true, note: "" }, T));
  w(kill(building(), ADMIN, "Stop.", T));
  // CI failing to its limit, QA failing to rework and replan limits, inconclusive and blocked, then resume, replan, close
  const ciPark = w(ciResult(buildReady(ciResult(buildReady(building(), T, M), false, T, 500), T, M), false, T, 500));
  w(decideParked(ciPark, DIMAS, "resume", "Try again.", T));
  const qaPark = w(qaFailsToPark(building()));
  w(decideParked(qaPark, DIMAS, "replan", "", T));
  w(decideParked(qaPark, DIMAS, "close", "Stop here.", T));
  for (const verdict of ["INCONCLUSIVE", "BLOCKED"] as const) w(qaResult(ciResult(buildReady(building(), T, M), true, T, 500), verdict, T, M, POLICY, "technical"));
  // gates timing out (escalated, then parked), at G1, a question and G2
  for (const r of [atG1(), asked, verified()]) w(gateTimeout(gateTimeout(r, T), T));
  // the plan check at the plan approval: approve, change, nothing usable
  for (const c of ["approve", "change", null] as const) w(planChecked(withBaseline(atG1(), "a".repeat(64)), c && { recommend: c, reasons: ["One.", "Two."], check: [] }, T, M));
  // stops: budget, every system stop, a gate refusal; retried and interrupted steps
  w(oldBudgetPark(building(), "Run cap reached.", T));
  w(costOverCap(buildReady(building(), T, { cost: 1.5, ms: 1 }), 1, T));
  for (const c of SYSTEM_STOPS) w(systemStop(building(), c as SystemStop, "The worker cannot go on.", T));
  w(gateFailed(building(), "A locked test changed.", T, M, "Builder"));
  w(stepCostStopped(building(), T, M, "Builder", 3));
  w(areaRefused(building(), "The change touches the area Product catalog, which this request is not for: src/catalog/list.ts.", T, M));
  w(sharedTouched(building(), ["src/lib/money.ts"], T));
  w(planAlsoChanges({ ...building(), stage: "g1", area: { id: "a", name: "A", paths: ["a/"] } }, ["b/x.ts"], [{ id: "b", name: "B", paths: ["b/"] }], T));
  w(areaMissing({ ...newRun({ id: 9, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T, area: "gone" }), applying: { kind: "start" } }, T));
  w(stepRetried(building(), T, 0.2, 1));
  w(stepInterrupted(building(), T, "Builder", 1));
  // light path: rerouted by the Orchestrator, moved up by an Owner
  w(rerouteToFull(buildReady(building(LIGHT), T, M), "The change touched 5 files.", T, M));
  w(upgradeToFull(buildReady(building(LIGHT), T, M), OWNER, "Bigger than it looked.", T));
  // a decision whose git effect is refused: G1's lock and G2's merge
  w(effectRefused(decideG1(atG1(), ANA, "approve", "", T)!, "The Goal Baseline changed.", T, { baselineVersion: "9".repeat(64) }));
  w(effectRefused(decideG2(verified(), DIMAS, "approve", "ok", T)!, "The branch moved.", T));
  // the eight agents (PRD 4.5): every conditional role on, a screen task and a high-risk diff, Security sending work back once
  let e = triaged(intakeDone(newRun({ id: 3, ...FULL, requester: "Rina", at: T, roles: CONDITIONAL_AGENTS }), T), T);
  e = w(reviewReady(planReady(rosterUpdate(requirementsReady(e, T, M), "Designer", true, T), T, M), T, M));
  e = w(testsReady(designReady(effectApplied(decideG1(e, ANA, "approve", "", T)!, { kind: "lock", sha: "b".repeat(40) }, T), T, M), T, M));
  e = ciResult(rosterUpdate(buildReady(e, T, M), "Security", true, T), true, T, 500);
  w(securityResult(e, { Low: 0, Medium: 1, High: 0, Critical: 0 }, T, M));
  w(securityResult(e, { Low: 1, Medium: 0, High: 0, Critical: 0 }, T, M));
  // deploy, G3 and rollback (kontrak G3): no deploy set up; not ready; test server unhealthy; hold, cancel, release;
  // production unhealthy (automatic rollback) and the rollback failing; live, a rollback asked and done; a kill at G3
  const merging = decideG2(verified(), DIMAS, "approve", "ok", T)!;
  w(effectApplied(merging, { kind: "merge", sha: "d".repeat(40) }, T, { deploy: false }));
  const staging = effectApplied(merging, { kind: "merge", sha: "d".repeat(40) }, T, { deploy: true });
  w(deployReadiness(staging, { config: true, secrets: [{ name: "DEPLOY_TOKEN", set: false }] }, T));
  const ready = w(deployReadiness(staging, { config: true, secrets: [] }, T));
  const h = (target: "staging" | "production", ok: boolean) => ({ target, url: target === "staging" ? "http://127.0.0.1:4801/health" : "http://127.0.0.1:4802/health", status: ok ? 200 : 503, ms: 5, ok, checks: 1 });
  w(stagingChecked(ready, h("staging", false), T));
  const g3 = w(stagingChecked(ready, h("staging", true), T));
  w(decideG3(g3, OWNER, "hold", "Wait for the demo.", T));
  w(effectApplied(w(decideG3(g3, OWNER, "cancel", "Not this week.", T)), { kind: "stopStaging", sha: "" }, T));
  w(effectApplied(w(kill(g3, ADMIN, "Stop.", T)), { kind: "stopStaging", sha: "" }, T));
  const releasing = w(decideG3(g3, OWNER, "release", "Looks right.", T));
  w(rollbackFailed(w(productionChecked(releasing, h("production", false), T)), "The rollback command failed (1).", T));
  const live = w(productionChecked(releasing, h("production", true), T));
  w(effectApplied(w(decideRollback(live, OWNER, "Users report errors.", T)), { kind: "rollback", sha: "e".repeat(40) }, T));
  w(deployCommandFailed(ready, "The start command exited 1.", T));
  w(deployCommandFailed(releasing, "The release command exited 1.", T));
  w(deployCommandFailed(w(decideG3(g3, OWNER, "cancel", "Not now.", T)), "The stop command exited 1.", T));
  // sync before merge (PRD section 7): main moved after G2, re-checked, then merged on the same approval or asked again
  const recheck = (overlap: string[]) => withReviewSha(qaResult(ciResult(w(syncedWithMain(merging, "f".repeat(40), overlap, T)), true, T, 500), "PASS", T, M), "9".repeat(40));
  w(mergeAfterSync(recheck([]), T));
  w(mergeAfterSync(recheck(["src/report.ts"]), T));
  w(clashWarning(atG1(), [{ run: 3, files: ["src/report.ts"] }], T));
  // the run's own test server at G2 (kontrak-agent-0.79 section 5): ready, not healthy, would not stop
  const up = previewChecked(verified(), "http://127.0.0.1:41234/health", true, null, T);
  w(up);
  w(previewChecked(verified(), "http://127.0.0.1:41234/health", false, null, T));
  w(previewStopped(up, false, T));
  w(previewDeferred(verified(), T));
  return out;
}

describe("event titles", () => {
  const titles = [...new Set(flows().flatMap((r) => r.log.map((e) => e.title)))].sort();
  it("every title the run rules write has an entry", () => {
    expect(titles.filter((t) => !parseTitle(t))).toEqual([]);
  });
  it("every entry but the engine's own is written by some transition (no dead entry)", () => {
    const seen = new Set(titles.map((t) => parseTitle(t)!.key));
    expect((Object.keys(EVENT_TITLES) as EventTitleKey[]).filter((k) => !seen.has(k) && !ENGINE_ONLY.includes(k))).toEqual([]);
  });
  it("parameters come out as written", () => {
    expect(parseTitle("CI failed (1/2)")).toEqual({ key: "ciFailed", params: { n: "1", max: "2" } });
    expect(parseTitle("Triage: light path, risk Medium")).toEqual({ key: "triage", params: { path: "light", risk: "Medium" } });
    expect(parseTitle("The question escalated")).toEqual({ key: "escalated", params: { gate: "The question" } });
    expect(parseTitle("Ran bun test")).toEqual({ key: "ran", params: { command: "bun test" } });
  });
  it("matches whole titles only, a parameter only its own kind of value", () => {
    for (const t of ["CI green.", "Merged into main", "QA verdict: MAYBE", "CI failed (one/2)", "Triage: medium path, risk Medium", "G3 escalated", " Merged"]) {
      expect(parseTitle(t), t).toBeNull();
    }
  });
});
