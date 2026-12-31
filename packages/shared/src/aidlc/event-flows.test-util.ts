import {
  answerQuestion, planAlsoChanges, askQuestion, buildReady, ciResult, costOverCap, decideG1, decideG2, decideParked, effectApplied, effectRefused, gateFailed, gateTimeout, stepCostStopped, areaMissing, areaRefused, sharedTouched,
  humanReview, intakeDone, kill, lockedTestsNamed, newRun, planReady, POLICY, qaResult, rerouteToFull, stepCutOff, stepInterrupted, stepRetried, systemStop, triaged,
  callFailed, planCheckDropped, planChecked, upgradeToFull, withBaseline, withReviewSha, SYSTEM_STOPS, type RunState, type SystemStop, type Viewer,
  CONDITIONAL_AGENTS, designReady, stopRun, reopenRun, requirementsReady, reviewReady, rosterUpdate, securityResult, testsReady,
  decideG3, decideRollback, deployCommandFailed, deployReadiness, productionChecked, releaseBlocked, decideReleaseAgain, rollbackFailed, stagingChecked,
  rootCauseReady, QA_NO_ANSWER, LOOK_CHECK, LOOK_ROUNDS, planMisplaced, STRUCTURE_CHECK, clashWarning, mergeAfterSync, mergeConflicted, previewChecked, previewDeferred, previewStopped, syncedWithMain,
  productAsks, productDoing, productPiece, productReady, checkAgain, settleAgain,
} from "./run";
import { PRODUCT_PIECES, type ProductProposal } from "./product";
import { requestRecord } from "./store";
import { oldBudgetPark } from "./block-fixtures.test-util";

/**
 * Every transition of the run rules that writes an event, driven once: through parks, reroutes, effects, budget and
 * system stops, deploy and the conditional agents. The title and the sentence catalogs both check themselves on it
 * (event-titles.test.ts, event-texts.test.ts), so a new event joins here and both then ask for its words.
 */
const T = 1_800_000_000_000, M = { cost: 0.1, ms: 1000 };
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const OWNER = v("Owen", "Owner"), ANA = v("Ana", "Owner"), DIMAS = v("Dimas", "Approver"), ADMIN = v("Sari", "Admin");
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const HIGH = { title: "Change the login rate limit", text: "Sign-in allows 5 attempts per minute instead of 10." };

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

export function eventFlows(): RunState[] {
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
  // The same loops on a real run, which has no limits: red checks, send-backs up to a new plan, a person's rework
  const open = { ...POLICY, noLimits: true };
  w(ciResult(buildReady(building(), T, M), false, T, 500, open));
  let sentBack = building();
  for (let i = 1; i <= 3; i++) sentBack = w(qaResult(ciResult(buildReady(sentBack, T, M), true, T, 500, open), "FAIL", T, M, open, undefined, undefined, [{ criterion: `AC-${i} it works`, met: false, evidence: "It does not." }]));
  w(decideG2(verified(), DIMAS, "rework", "Once more.", T, open));
  // Only the look comes back: its rounds, then G2 with what is still open
  let look = building();
  for (let i = 0; i <= LOOK_ROUNDS; i++) look = w(qaResult(ciResult(buildReady(look, T, M), true, T, 500, open), "FAIL", T, M, open, undefined, undefined, [{ criterion: LOOK_CHECK, met: false, evidence: "M-01 on screen-1.png." }]));
  // So does the structure of the code, alone or with the look
  for (const checks of [[STRUCTURE_CHECK], [LOOK_CHECK, STRUCTURE_CHECK]]) {
    let left = building();
    for (let i = 0; i <= LOOK_ROUNDS; i++) left = w(qaResult(ciResult(buildReady(left, T, M), true, T, 500, open), "FAIL", T, M, open, undefined, undefined, checks.map((criterion) => ({ criterion, met: false, evidence: "src/a.ts:3." }))));
  }
  // A standstill in QA (PRD 19.1): evidence asked for, asked in vain, the root cause and other ways, then a person
  const judge = (r: RunState, verdict: "FAIL" | "INCONCLUSIVE" | "BLOCKED", criterion = "AC-1 the file has a header row") =>
    w(qaResult(r.stage === "qa" ? r : ciResult(buildReady(r, T, M), true, T, 500, open), verdict, T, M, open, verdict === "BLOCKED" ? "technical" : undefined, undefined, [{ criterion, met: false, evidence: "No picture shows it." }]));
  const withArchitect = (): RunState => ({ ...building(), roles: [...CONDITIONAL_AGENTS] });
  judge(judge(judge(withArchitect(), "INCONCLUSIVE"), "BLOCKED"), "INCONCLUSIVE");
  let failing = withArchitect();
  for (const found of [{ cause: "The list is read before it is saved.", way: "Save first. Then read it back." }, null]) {
    while (failing.turn !== "Architect") failing = judge(failing, "FAIL");
    failing = w(rootCauseReady(failing, T, M, found));
  }
  judge(failing, "FAIL");
  let alone = building();
  for (let i = 0; i < 3; i++) alone = judge(alone, "FAIL");
  judge(judge(building(), "INCONCLUSIVE", QA_NO_ANSWER), "INCONCLUSIVE", QA_NO_ANSWER);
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
  // A plan that puts files where the structure has no place goes back by itself, twice, then a person is asked
  let astray = triaged(intakeDone(newRun({ id: 9, ...FULL, requester: "Rina", at: T }), T), T);
  for (let i = 0; i < 3; i++) astray = w(planMisplaced(astray, `The plan ${i ? "names new files another way than docs/structure.md asks" : "puts new files where docs/structure.md has no place for them"}: src/x/a.ts.`, T, M));
  if (astray.stage !== "parked") throw new Error(`expected a person to be asked, not ${astray.stage}`);
  w(stepCostStopped(building(), T, M, "Builder", 3));
  w(areaRefused(building(), "The change touches the area Product catalog, which this request is not for: src/catalog/list.ts.", T, M));
  w(sharedTouched(building(), ["src/lib/money.ts"], T));
  w(planAlsoChanges({ ...building(), stage: "g1", area: { id: "a", name: "A", paths: ["a/"] } }, ["b/x.ts"], [{ id: "b", name: "B", paths: ["b/"] }], T));
  w(areaMissing({ ...newRun({ id: 9, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T, area: "gone" }), applying: { kind: "start" } }, T));
  w(stepRetried(building(), T, 0.2, 1));
  w(stepInterrupted(building(), T, "Builder", 1));
  w(stepCutOff(building(), T, "Builder", 1));
  w(stepCutOff(atG1(), T, null));
  // calls that failed: what they cost counts, or nobody knows it; the plan check dropped once the run moved on
  for (const m of [M, null]) { w(callFailed(building(), T, "Builder", 1, m)); w(planCheckDropped(atG1(), T, m)); }
  w(planChecked(callFailed(withBaseline(atG1(), "a".repeat(64)), T, null, 1, null), null, T, null));
  w(qaResult(callFailed(ciResult(buildReady(building(), T, M), true, T, 500), T, "QA", 1, null), "INCONCLUSIVE", T, null));
  // light path: rerouted by the Orchestrator, moved up by an Owner
  w(rerouteToFull(buildReady(building(LIGHT), T, M), "The change touched 5 files.", T, M));
  w(upgradeToFull(buildReady(building(LIGHT), T, M), OWNER, "Bigger than it looked.", T));
  // a decision whose git effect is refused: G1's lock and G2's merge
  w(effectRefused(decideG1(atG1(), ANA, "approve", "", T)!, "The Goal Baseline changed.", T, { baselineVersion: "9".repeat(64) }));
  w(effectRefused(decideG2(verified(), DIMAS, "approve", "ok", T)!, "The branch moved.", T));
  // an app whose tools are not on this computer: approved all the same, checked again without them, then with them
  const NONE = { kind: "flutter", missing: ["Flutter"] } as const, lacks = { ...NONE, missing: [...NONE.missing] };
  const judged = (r: RunState, u?: typeof lacks) => withReviewSha(qaResult(ciResult(r, true, T, 500, open, u), "PASS", T, M, open), "c".repeat(40));
  const unseen = w(judged(buildReady(building(), T, M), lacks)), known = w(decideG2(unseen, DIMAS, "approve", "", T, open, undefined, true));
  const inMain = w(effectApplied(known, { kind: "merge", sha: "d".repeat(40) }, T, { deploy: true })), once = w(checkAgain(inMain, DIMAS, "Flutter is here now.", T));
  w(ciResult(once, true, T, 500, open, lacks));
  for (const same of [true, false]) w(settleAgain(judged(once), T, same));
  w(mergeAfterSync(judged(syncedWithMain(decideG2(verified(), DIMAS, "approve", "", T)!, "f".repeat(40), [], T), lacks), T));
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
  // A release turned back before it began (PRD 19.6), and a version released again from the project's page
  w(releaseBlocked(releasing, { kind: "address", address: "http://127.0.0.1:13707/", project: { id: "p-1", name: "lapak-kerja" } }, T));
  w(releaseBlocked(releasing, { kind: "address", address: "http://127.0.0.1:13707/" }, T));
  w(releaseBlocked(releasing, { kind: "keys", keys: ["DEPLOY_TOKEN", "API_KEY"] }, T));
  w(decideReleaseAgain(effectApplied(decideG3(g3, OWNER, "cancel", "Not this week.", T)!, { kind: "stopStaging", sha: "" }, T), OWNER, "The address is free now.", T));
  w(deployCommandFailed(w(decideG3(g3, OWNER, "cancel", "Not now.", T)), "The stop command exited 1.", T));
  // sync before merge (PRD section 7): main moved after G2, re-checked, then merged on the same approval or asked again
  const recheck = (overlap: string[]) => withReviewSha(qaResult(ciResult(w(syncedWithMain(merging, "f".repeat(40), overlap, T)), true, T, 500), "PASS", T, M), "9".repeat(40));
  w(mergeAfterSync(recheck([]), T));
  w(mergeAfterSync(recheck(["src/report.ts"]), T));
  for (const checks of [[LOOK_CHECK], [STRUCTURE_CHECK], [LOOK_CHECK, STRUCTURE_CHECK]]) {
    const r = recheck([]), open = checks.map((criterion) => ({ criterion, met: false, evidence: "src/a.ts:3." }));
    w(mergeAfterSync({ ...r, verdict: "FAIL", looks: LOOK_ROUNDS, log: [...r.log, { ...r.log.at(-1)!, criteria: open }] }, T));
  }
  w(decideParked(w(systemStop(merging, "stepFailed", "It was tried several times and failed each time. The details are in the server log.", T)), ADMIN, "replan", "Not this way.", T));
  w(clashWarning(atG1(), [{ run: 3, files: ["src/report.ts"] }], T));
  // the run's own test server at G2 (kontrak-agent-0.79 section 5): ready, not healthy, would not stop
  const up = previewChecked(verified(), "http://127.0.0.1:41234/health", true, null, T);
  w(up);
  w(previewChecked(verified(), "http://127.0.0.1:41234/health", false, null, T));
  w(previewStopped(up, false, T));
  w(previewDeferred(verified(), T));
  // the other wordings of the same moments: an escalated decision, a clash with main, each park's own way back, a light
  // path's limits, counts of one and many, a missing reason or address
  const late = gateTimeout(atG1(), T);
  w(decideG1(late, ADMIN, "approve", "", T));
  w(decideG2(gateTimeout(verified(), T), ADMIN, "approve", "ok", T));
  w(answerQuestion(gateTimeout(asked, T), ADMIN, "comma", T));
  w(askQuestion(building(), "Builder", { text: "Which delimiter?", options: ["comma", "semicolon"], blocking: true, suggested: 0, suggestedWhy: "The old export used it." }, T));
  /** A park decided by whoever may: the seat differs per cause. */
  const parked = (r: RunState, d: "resume" | "close") => w([OWNER, DIMAS, ADMIN].map((v) => decideParked(r, v, d, "", T)).find(Boolean) ?? null);
  // one request stopped by a person: while an agent works and at a question, with and without a reason; then on, planned anew, closed
  const halted = w(stopRun(building(), OWNER, "Wrong page.", T, { agent: "Builder", attempt: 1 }));
  parked(halted, "resume");
  w(reopenRun(parked(halted, "close"), OWNER, "Needed after all.", T));
  w(decideParked(halted, OWNER, "replan", "Start from the export page.", T));
  w(decideParked(w(stopRun(asked, ADMIN, "", T)), OWNER, "resume", "Go on.", T));
  const clashed = w(mergeConflicted(merging, ["src/report.ts"], T));
  w(mergeConflicted(merging, [], T));
  w(effectApplied(parked(clashed, "resume"), { kind: "rebase", sha: "e".repeat(40) }, T));
  w(qaFailsToPark(building(LIGHT)));
  const outside = (r: RunState) => { for (let i = 0; i < 20 && r.stage !== "parked"; i++) r = r.stage === "planning" ? planReady(r, T, M) : areaRefused(r, "The change is outside the area Cart, which this request is for: src/x.ts.", T, M); return r; };
  w(outside(building()));
  w(outside(building(LIGHT)));
  const unsafe = (r: RunState) => {
    r = { ...r, roles: [...CONDITIONAL_AGENTS], roster: [{ agent: "Security", assigned: true, reason: "highRiskPath" }] };
    for (let i = 0; i < 20 && r.stage !== "parked"; i++) r = r.stage === "planning" ? planReady(r, T, M) : securityResult(ciResult(buildReady(r, T, M), true, T, 500), { Low: 0, Medium: 1, High: 0, Critical: 0 }, T, M);
    return r;
  };
  w(unsafe(building()));
  w(unsafe(building(LIGHT)));
  w(securityResult(e, { Low: 0, Medium: 0, High: 0, Critical: 0 }, T, M));
  w(stepRetried(building(), T, 0.2, 3));
  w(rerouteToFull(building(LIGHT), "The diff changes 9 files, past the light-path limit of 3.", T, M, false, { files: [{ path: "src/a.ts", lines: 1 }, { path: "src/b.ts", lines: 12 }], sha256: "a".repeat(64) }));
  for (const label of ["acGap", "qaMissed", "retracted"] as const) for (const note of ["", "The total is wrong."]) w(humanReview(verified(), DIMAS, { label, blind: label === "acGap", note }, T));
  parked(systemStop(staging, "stepFailed", "The worker cannot go on.", T), "resume");
  parked(systemStop(staging, "stepFailed", "The worker cannot go on.", T), "close");
  w(previewChecked(verified(), null, false, null, T));
  w(previewChecked(verified(), null, false, ".aidlc/project.json is not valid JSON", T));
  w(clashWarning(atG1(), Array.from({ length: 12 }, (_, i) => ({ run: i + 1, files: Array.from({ length: i ? 1 : 23 }, (_, n) => `src/${n}.ts`) })), T));
  w(effectApplied(merging, { kind: "merge", sha: "d".repeat(40) }, T, { deploy: false, added: true }));
  w(effectApplied(merging, { kind: "merge", sha: "d".repeat(40) }, T, { deploy: false, fixed: true }));
  const notReady = deployReadiness(staging, { config: false, secrets: [] }, T);
  w(deployReadiness(staging, null as never, T));
  parked(notReady, "resume");
  parked(notReady, "close");
  w(stagingChecked(ready, { ...h("staging", true), status: 503 }, T));
  w(productionChecked(releasing, { ...h("production", true), status: 503 }, T));
  w(productionChecked({ ...releasing, applying: { kind: "release", by: "Owen", sha: null } }, h("production", true), T));
  for (const at of [ready, releasing, decideG3(g3, OWNER, "cancel", "Not now.", T)!]) w(deployCommandFailed(at, "", T));
  const stuck = w(rollbackFailed(productionChecked(releasing, h("production", false), T), "", T));
  parked(stuck, "resume");
  parked(stuck, "close");
  const back = decideRollback(live, OWNER, "Users report errors.", T)!;
  w(effectApplied(back, { kind: "rollback", sha: "" }, T));
  w(effectApplied(back, { kind: "rollback", sha: "" }, T, { nothingBefore: true }));
  // A product plan (PRD 19.2): from an idea and from code, with questions, a wish, and its documents moved meanwhile
  const product = (from: "idea" | "code") => w(triaged(intakeDone(newRun({ id: 3, ...FULL, requester: "Rina", at: T, product: from }), T), T));
  let idea = product("idea");
  for (const piece of PRODUCT_PIECES) idea = w(productPiece(productDoing(idea, piece, 0), piece, T, piece === "fix" ? null : M));
  const twice = w(productAsks(idea, [{ text: "Who pays?", options: ["Seller", "Buyer"], blocking: true }, { text: "Which city?", options: ["Banjarmasin", "Banjarbaru"], blocking: true, suggested: 0, suggestedWhy: "Named in your idea." }], T));
  w(answerQuestion(w(answerQuestion(twice, OWNER, "Seller", T)), OWNER, "Banjarmasin", T));
  const offer = w(productReady(idea, PROPOSAL, "f".repeat(64), T));
  w(decideG1(offer, ANA, "change", "Fewer screens.", T));
  w(decideG1(offer, ANA, "reject", "Not now.", T));
  const agreed = w(decideG1(offer, ANA, "approve", "", T));
  w(effectApplied(agreed, { kind: "merge", sha: "d".repeat(40) }, T));
  parked(mergeConflicted(agreed, ["DESIGN.md"], T), "resume");
  w(productPiece(product("code"), "prdCode", T, M));
  // An agent that works as an Admin chose (PRD 19.7): the titles that name no effort.
  const chosen: RunState = { ...building(), agentSettings: { Builder: { model: "claude-opus-5-5", effort: "max" } } };
  w(buildReady(w(ciResult(w(buildReady(chosen, T, M, [], "max")), false, T, 500)), T, M, [], "max"));
  return out;
}
export const PROPOSAL: ProductProposal = {
  kind: "A stock list for small shops", screens: [{ id: "stock", name: "Stock", drawn: true }, { id: "help", name: "Help", drawn: false }], questions: ["Which rules apply?"],
  requests: [{ id: "R-1", title: "Stock list", text: "Show every item with its count.", priority: "Must", covers: ["E-1"], screens: ["stock"], dependsOn: [], wave: 1 }, { id: "R-2", title: "Help", text: "Explain the list on a page of its own.", priority: "Could", covers: ["E-2"], screens: ["help"], dependsOn: ["R-1"], wave: 2 }],
  references: [{ title: "Stockly", url: "https://stockly.example.com/", field: "same" }], look: { passed: true, rounds: 1, scores: [{ aspect: "type", score: 4 }], open: [] }, pictures: ["stock-desktop-light.png"],
};
