import { describe, expect, it } from "vitest";
import type { Health, ReleaseBlock } from "./deploy";
import { parseEvent, toEvents } from "./events";
import { viewerFor, type Project } from "./members";
import { plainLine, plainSteps } from "./plain";
import {
  blockCode, blockText, buildReady, deployCommandFailed, deploySha, ciResult, decideG1, decideG2, decideG3, decideParked, decideRollback, decideReleaseAgain, releaseAgainProblem, releaseBlocked, releaseHold, releaseStands, deployReadiness, effectApplied, effectRefused,
  failureCode, intakeDone, isEnded, kill, newRun, planReady, POLICY, productionChecked, qaResult, rollbackFailed, stagingChecked, status, steps, systemStop,
  triaged, waitingOn, withBaseline, withReviewSha, type Policy, type RunState, type Viewer,
} from "./run";
import { lineCode, statusLine } from "./status";
import { recordWith, requestRecord } from "./store";
import { importLog } from "./recorded";

/** Deploy, G3 and rollback (kontrak G3, PRD 8.6): from the G2 merge to live or rolled back, every rule and refusal. */
const T = 1_800_000_000_000, M = { cost: 0.1, ms: 1000 };
const v = (person: string, role: Viewer["role"]): Viewer => ({ person, role });
const ANA = v("Ana", "Owner"), DIMAS = v("Dimas", "Approver"), SARI = v("Sari", "Admin");
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const SHA = "c".repeat(40), MAIN = "d".repeat(40), PREV = "e".repeat(40);

function verified(p: Policy = POLICY): RunState {
  const atG1 = withBaseline(planReady(triaged(intakeDone(newRun({ id: 7, ...FULL, requester: "Rina", at: T, policy: p }), T), T), T, M), "a".repeat(64));
  let r = decideG1(atG1, ANA, "approve", "", T)!;
  r = effectApplied(r, { kind: "lock", sha: "b".repeat(40) }, T);
  return withReviewSha(qaResult(ciResult(buildReady(r, T, M), true, T, 500), "PASS", T, M), SHA);
}
const merging = (p: Policy = POLICY) => decideG2(verified(p), DIMAS, "approve", "Evidence read.", T, p)!;
const staging = (p: Policy = POLICY) => effectApplied(merging(p), { kind: "merge", sha: MAIN }, T + 1, { deploy: true });
const ready = (p: Policy = POLICY) => deployReadiness(staging(p), { config: true, secrets: [{ name: "DEPLOY_TOKEN", set: true }] }, T + 2);
const health = (target: Health["target"], ok: boolean): Health => ({
  target, url: target === "staging" ? "http://127.0.0.1:4801/health" : "http://127.0.0.1:4802/health", status: ok ? 200 : 503, ms: 8, ok, checks: 2,
});
const atG3 = (p: Policy = POLICY) => stagingChecked(ready(p), health("staging", true), T + 3);
const releasing = () => decideG3(atG3(), ANA, "release", "Checked the test server.", T + 4)!;
const live = () => productionChecked(releasing(), health("production", true), T + 5);
const last = (r: RunState) => r.log.at(-1)!;

describe("after the G2 merge", () => {
  it("a caller that says nothing about deploy keeps the old ending: merged, nothing more", () => {
    const r = effectApplied(merging(), { kind: "merge", sha: MAIN }, T + 1);
    expect(r).toMatchObject({ stage: "merged", applying: null });
    expect(last(r).title).toBe("Merged");
    expect(isEnded(r)).toBe(true);
  });
  it("a project without deploy settings ends merged, and the log says so", () => {
    const r = effectApplied(merging(), { kind: "merge", sha: MAIN }, T + 1, { deploy: false });
    expect(r).toMatchObject({ stage: "merged", applying: null });
    expect(r.log.slice(-2).map((e) => e.title)).toEqual(["Merged", "No deploy set up"]);
    expect(last(r).text).toBe("This project has no deploy set up. The run ends at the merge.");
    expect(steps(r).map((s) => s.key)).not.toContain("staging");
  });
  it("a project with deploy settings goes to the test server, the readiness check first", () => {
    const r = staging();
    expect(r).toMatchObject({ stage: "staging", applying: { kind: "staging", ready: false } });
    expect(last(r).title).toBe("Merged");
    expect(isEnded(r)).toBe(false);
    expect(status(r)).toEqual({ kind: "working", label: "Checking the deploy before the test server starts" });
    expect(statusLine(r)).toBe("The Orchestrator is checking the deploy settings and keys before the test server starts.");
    expect(steps(r).map((s) => [s.key, s.state]).slice(-4)).toEqual([["merge", "done"], ["staging", "current"], ["g3", "todo"], ["live", "todo"]]);
  });
});

describe("readiness before the test server (kontrak G3 section 8)", () => {
  it("ready: logged with the facts, and the test server starts next", () => {
    const r = ready();
    expect(r).toMatchObject({ stage: "staging", applying: { kind: "staging", ready: true } });
    expect(last(r)).toMatchObject({ actor: "Orchestrator", title: "Deploy readiness checked", text: "Deploy settings valid. Deploy keys set: 1 of 1.", readiness: { config: true, secrets: [{ name: "DEPLOY_TOKEN", set: true }] } });
    expect(status(r).label).toBe("Starting the test server");
    expect(lineCode(r)).toEqual({ stage: "staging", ready: true });
  });
  it("a deploy key missing: parked for the Admin, the test server not started, the key named", () => {
    const r = deployReadiness(staging(), { config: true, secrets: [{ name: "DEPLOY_TOKEN", set: false }] }, T + 2);
    expect(r).toMatchObject({ stage: "parked", parkCause: "deployNotReady", from: "staging", applying: null });
    expect(waitingOn(r)).toBe("Admin");
    const card = last(r).card!;
    expect(card).toMatchObject({ what: "The deploy is not ready: a deploy setting or a deploy key is missing.", causedBy: "system" });
    expect(card.cause).toBe("Deploy settings valid. Deploy keys set: 0 of 1. The deploy key DEPLOY_TOKEN is not set. The test server was not started.");
    expect(card.impact).toBe("The change is in main. Production is not touched, and nothing is released until a person decides.");
    expect(failureCode(r)).toMatchObject({ cause: "deployNotReady", by: "Admin", attempts: { kind: "deploy" } });
  });
  it("settings that do not parse: parked the same way, the problem in words", () => {
    const r = deployReadiness(staging(), { config: false, secrets: [], problem: ".aidlc/project.json: deploy.production must be set, with a command and a health address" }, T + 2);
    expect(r.parkCause).toBe("deployNotReady");
    expect(last(r).card!.cause).toMatch(/^The deploy settings are not valid\. \.aidlc\/project\.json: deploy\.production must be set/);
  });
  it("checked only once, and only while it is due", () => {
    const r = ready();
    expect(deployReadiness(r, { config: true, secrets: [] }, T + 9)).toBe(r);
    const m = merging();
    expect(deployReadiness(m, { config: true, secrets: [] }, T + 9)).toBe(m);
  });
  it("the Admin resumes: the check runs again from the start; the agents' limits and the verdict stay", () => {
    const parked = deployReadiness(staging(), { config: true, secrets: [{ name: "DEPLOY_TOKEN", set: false }] }, T + 2);
    expect(decideParked(parked, ANA, "resume", "", T + 3)).toBeNull(); // not the Owner's
    expect(decideParked(parked, SARI, "replan", "", T + 3)).toBeNull(); // the change is in main already
    const r = decideParked(parked, SARI, "resume", "Key added.", T + 3)!;
    expect(r).toMatchObject({ stage: "staging", applying: { kind: "staging", ready: false }, parkCause: null, from: null, verdict: "PASS", ci: parked.ci, reworks: parked.reworks });
    expect(last(r)).toMatchObject({ title: "Run resumed", person: "Sari", text: 'The deploy check and the test server run again. Reason: "Key added.".' });
  });
  it("the Admin closes: the change stays in main, nothing is released", () => {
    const parked = deployReadiness(staging(), { config: false, secrets: [] }, T + 2);
    const r = decideParked(parked, SARI, "close", "No server yet.", T + 3)!;
    // Parked before the test server started; stopping it anyway is harmless and never leaves one behind.
    expect(r).toMatchObject({ stage: "rejected", closed: true, applying: { kind: "stopStaging", by: "Sari" } });
    expect(last(r).text).toBe('Closed without a release. The change stays in main. Reason: "No server yet.".');
    expect(statusLine(r)).toBe("Closed after the change was added to the app, without a release.");
  });
});

describe("the test server's health check", () => {
  it("not before the readiness check, and only a test server's check", () => {
    const s = staging(), r = ready();
    expect(stagingChecked(s, health("staging", true), T)).toBe(s);
    expect(stagingChecked(r, health("production", true), T)).toBe(r);
  });
  it("healthy: waits for G3 from an Owner, with the check on the log", () => {
    const r = atG3();
    expect(r).toMatchObject({ stage: "g3", applying: null });
    expect(r.log.slice(-2).map((e) => e.title)).toEqual(["Test server healthy", "Waiting for G3"]);
    expect(r.log.at(-2)).toMatchObject({ health: health("staging", true), text: "The test server answered 200 at http://127.0.0.1:4801/health after 2 checks (last 8 ms)." });
    expect(waitingOn(r)).toBe("Owner");
    expect(status(r)).toEqual({ kind: "waiting", label: "Waiting for the requester, a Product Owner or an Admin (release approval)" });
    expect(statusLine(r)).toBe("Waiting on the requester, a Product Owner or an Admin for release approval: release, hold or cancel.");
    expect(plainLine(r)).toEqual({ kind: "wait", act: "releaseApproval" });
  });
  it("not healthy: parked for the Admin, production not touched; resume runs the check and the test server again", () => {
    const r = stagingChecked(ready(), health("staging", false), T + 3);
    expect(r).toMatchObject({ stage: "parked", parkCause: "stagingUnhealthy", from: "staging", applying: null });
    expect(r.log.at(-2)!.title).toBe("Test server not healthy");
    expect(last(r).card!.cause).toBe("The test server answered 503 at http://127.0.0.1:4801/health after 2 checks (last 8 ms). Not healthy. Production is not touched.");
    expect(steps(r).find((s) => s.key === "staging")!.state).toBe("stopped");
    expect(decideParked(r, SARI, "resume", "", T + 4)).toMatchObject({ stage: "staging", applying: { kind: "staging", ready: false } });
  });
});

describe("G3: who decides (kontrak G3 section 2)", () => {
  it("a Product Owner or an Admin, the Admin without any escalation; never another Member", () => {
    const r = atG3();
    expect(blockCode(ANA, r, "g3")).toBeNull();
    expect(blockCode(SARI, r, "g3")).toBeNull();
    expect(blockCode(DIMAS, r, "g3")).toEqual({ code: "wrongRole", d: "g3", need: "Owner", have: "Approver" });
    expect(blockText(blockCode(DIMAS, r, "g3")!)).toBe("Release approval is decided by the requester, an Owner or an Admin. You are viewing as Approver.");
    expect(decideG3(r, DIMAS, "release", "", T)).toBeNull();
  });
  it("the requester decides G3 of their own request, whatever their role (PRD 0.78 and 1.09)", () => {
    const r = atG3(), rina = v("Rina", "Approver"); // a Member, at the seat Dimas is refused at above
    expect(blockCode(rina, r, "g3")).toBeNull();
    expect(decideG3(r, rina, "release", "", T)).toMatchObject({ stage: "releasing" });
  });
  it("as members: the requester, a Product Owner, an Admin; another Member never", () => {
    const p: Project = { members: [{ person: "Ana", roles: ["Owner"] }, { person: "Sari", roles: ["Admin"] }, { person: "Dimas", roles: ["Approver"] }, { person: "Rina", roles: ["Requester"] }], delegations: [] };
    const r = atG3();
    expect(viewerFor(p, "Ana", "g3", r, T)).toEqual({ person: "Ana", role: "Owner" });
    expect(viewerFor(p, "Sari", "g3", r, T)).toEqual({ person: "Sari", role: "Admin" });
    expect(viewerFor(p, "Dimas", "g3", r, T)).toBe("Dimas cannot decide the release approval: it is decided by the requester, a Product Owner or an Admin.");
    expect(viewerFor(p, "Dimas", "rollback", r, T)).toBe("Dimas cannot decide a rollback: it is decided by the requester, a Product Owner or an Admin.");
    // Rina sent the request: she decides its release and its rollback, at the Owner seat as at G1.
    expect(viewerFor(p, "Rina", "g3", r, T)).toEqual({ person: "Rina", role: "Owner" });
    expect(viewerFor(p, "Eko", "g3", r, T)).toBe("Eko is not a member of this project.");
  });
  it("not at G3: refused, and once decided it says by whom", () => {
    expect(blockCode(ANA, ready(), "g3")).toEqual({ code: "notAt", d: "g3" });
    expect(blockCode(ANA, releasing(), "g3")).toMatchObject({ code: "alreadyDecided", person: "Ana" });
  });
});

describe("G3: hold, cancel, release", () => {
  it("hold: the run stays at G3, the test server keeps running, and G3 can be decided later", () => {
    const r = decideG3(atG3(), ANA, "hold", "Demo on Friday.", T + 4)!;
    expect(r).toMatchObject({ stage: "g3", applying: null });
    expect(last(r)).toMatchObject({ actor: "Owner", person: "Ana", title: "G3 held", text: 'The release waits; the test server keeps running. Reason: "Demo on Friday.".' });
    expect(decideG3(r, SARI, "release", "", T + 5)).toMatchObject({ stage: "releasing" });
  });
  it("cancel needs a reason", () => {
    const r = atG3();
    expect(decideG3(r, ANA, "cancel", "  ", T)).toBeNull();
    expect(blockText({ code: "reasonRequired", act: "cancel" })).toBe("A reason is required to cancel the release.");
  });
  it("cancel: the test server is stopped, then the run ends merged; nothing else is decided meanwhile", () => {
    const r = decideG3(atG3(), ANA, "cancel", "Not this week.", T + 4)!;
    expect(r).toMatchObject({ stage: "g3", applying: { kind: "stopStaging", by: "Ana" } });
    expect(last(r).title).toBe("G3 cancelled");
    expect(status(r).label).toBe("Stopping the test server");
    expect(blockCode(SARI, r, "g3")).toEqual({ code: "applying" });
    const done = effectApplied(r, { kind: "stopStaging", sha: "" }, T + 5);
    expect(done).toMatchObject({ stage: "merged", applying: null });
    expect(last(done)).toMatchObject({ title: "Release cancelled", text: "The code stays in main; the test server is stopped." });
    expect(isEnded(done)).toBe(true);
    expect(steps(done).slice(-3).map((s) => [s.key, s.state])).toEqual([["staging", "done"], ["g3", "stopped"], ["live", "skipped"]]);
  });
  it("release: production is updated next; healthy is live", () => {
    const r = releasing();
    expect(r).toMatchObject({ stage: "releasing", applying: { kind: "release", by: "Ana" } });
    expect(last(r)).toMatchObject({ title: "G3 released", person: "Ana" });
    expect(status(r).label).toBe("Releasing to production");
    expect(productionChecked(r, health("staging", true), T)).toBe(r);
    const l = live();
    expect(l).toMatchObject({ stage: "live", applying: null });
    expect(l.log.slice(-2).map((e) => e.title)).toEqual(["Production healthy", "Live"]);
    expect(status(l)).toEqual({ kind: "done", label: "Live" });
    expect(statusLine(l)).toBe("Live in production.");
    expect(isEnded(l)).toBe(true);
    expect(steps(l).every((s) => s.state === "done" || s.state === "skipped")).toBe(true);
    expect(plainSteps(l).every((s) => s.state === "done")).toBe(true);
  });
  it("production not healthy: the previous version goes back at once, by the Orchestrator", () => {
    const r = productionChecked(releasing(), health("production", false), T + 5);
    expect(r).toMatchObject({ stage: "releasing", applying: { kind: "rollback", by: null } });
    expect(r.log.slice(-2).map((e) => e.title)).toEqual(["Production not healthy", "Rolling back"]);
    expect(isEnded(r)).toBe(false);
    expect(lineCode(r)).toEqual({ stage: "releasing", rollingBack: true });
    const back = effectApplied(r, { kind: "rollback", sha: PREV }, T + 6);
    expect(back).toMatchObject({ stage: "rolledBack", applying: null });
    expect(last(back)).toMatchObject({ actor: "Orchestrator", title: "Rolled back", text: `Rolled back to ${PREV.slice(0, 7)}.`, version: PREV });
    expect(status(back)).toEqual({ kind: "rejected", label: "Rolled back" });
    expect(steps(back).at(-1)).toMatchObject({ key: "live", state: "stopped" });
  });
});

describe("rollback once live", () => {
  it("an Owner or an Admin, with a reason; then the previous version goes back", () => {
    const l = live();
    expect(decideRollback(l, DIMAS, "Errors.", T)).toBeNull();
    expect(decideRollback(l, ANA, "", T)).toBeNull();
    expect(blockText({ code: "reasonRequired", act: "rollback" })).toBe("A reason is required to roll back.");
    const r = decideRollback(l, SARI, "Users report errors.", T + 6)!;
    expect(r).toMatchObject({ stage: "live", applying: { kind: "rollback", by: "Sari" } });
    expect(last(r)).toMatchObject({ title: "Roll back asked", person: "Sari" });
    expect(isEnded(r)).toBe(false);
    expect(blockCode(ANA, r, "rollback")).toEqual({ code: "applying" });
    expect(effectApplied(r, { kind: "rollback", sha: PREV }, T + 7).stage).toBe("rolledBack");
  });
  it("only once live", () => {
    expect(blockCode(ANA, atG3(), "rollback")).toEqual({ code: "notAt", d: "rollback" });
    expect(blockText({ code: "notAt", d: "rollback" })).toBe("This request is not live, so there is nothing to roll back.");
  });
  it("a rollback that does not finish parks for the Admin; resume runs it again where it was", () => {
    const asked = decideRollback(live(), ANA, "Errors.", T + 6)!;
    const r = rollbackFailed(asked, "The rollback command failed (1).", T + 7);
    expect(r).toMatchObject({ stage: "parked", parkCause: "rollbackFailed", from: "live", applying: null });
    expect(last(r).card!.impact).toBe("Production may still run the new version. Check it now; nothing else happens until a person decides.");
    expect(decideParked(r, SARI, "resume", "", T + 8)).toMatchObject({ stage: "live", applying: { kind: "rollback", by: "Sari" } });
    const auto = rollbackFailed(productionChecked(releasing(), health("production", false), T + 5), "", T + 6);
    expect(auto).toMatchObject({ parkCause: "rollbackFailed", from: "releasing" });
    expect(auto.log.at(-2)!.text).toBe("The rollback command failed.");
    expect(decideParked(auto, SARI, "resume", "", T + 7)).toMatchObject({ stage: "releasing", applying: { kind: "rollback", by: "Sari" } });
    const closed = decideParked(auto, SARI, "close", "Fixed by hand.", T + 7)!;
    expect(last(closed).text).toBe('Closed with the rollback unfinished: check production. Reason: "Fixed by hand.".');
  });
  it("a failure report with no rollback under way changes nothing", () => {
    const l = live();
    expect(rollbackFailed(l, "x", T)).toBe(l);
  });
});

describe("kill switch and other stops around the deploy", () => {
  it("at the test server or G3: killed, and the test server is stopped next", () => {
    for (const r of [ready(), atG3()]) {
      const k = kill(r, SARI, "Stop.", T + 9)!;
      expect(k).toMatchObject({ stage: "killed", applying: { kind: "stopStaging", by: "Sari" } });
      expect(last(k).text).toBe('Every agent of this run stops. The test server is stopped next. Reason: "Stop.".');
      const stopped = effectApplied(k, { kind: "stopStaging", sha: "" }, T + 10);
      expect(stopped).toMatchObject({ stage: "killed", applying: null });
      expect(last(stopped).title).toBe("Test server stopped");
    }
  });
  it("a run parked at the test server or G3, killed or closed, has its test server stopped too", () => {
    const parked = systemStop(atG3(), "liveOff", "Live mode is off.", T + 5);
    expect(kill(parked, SARI, "Stop.", T + 6)).toMatchObject({ stage: "killed", applying: { kind: "stopStaging", by: "Sari" } });
    const closed = decideParked(parked, SARI, "close", "Done.", T + 6)!;
    expect(closed).toMatchObject({ stage: "rejected", closed: true, applying: { kind: "stopStaging", by: "Sari" } });
    expect(isEnded(closed)).toBe(false);
    expect(isEnded(effectApplied(closed, { kind: "stopStaging", sha: "" }, T + 7))).toBe(true);
    const unhealthy = decideParked(stagingChecked(ready(), health("staging", false), T + 3), SARI, "close", "No.", T + 4)!;
    expect(unhealthy.applying).toEqual({ kind: "stopStaging", by: "Sari" });
    const building = kill(verified(), SARI, "Stop.", T)!;
    expect(building.applying ?? null).toBeNull();
  });
  it("a release under way is never cut off, and an ended run is not killed", () => {
    expect(kill(releasing(), SARI, "Stop.", T)).toBeNull();
    expect(kill(live(), SARI, "Stop.", T)).toBeNull();
  });
  it("a git refusal never touches a deploy step, and staging and release report through their own functions", () => {
    const r = ready(), rel = releasing();
    expect(effectRefused(r, "x", T)).toBe(r);
    expect(effectApplied(r, { kind: "staging", sha: "" }, T)).toBe(r);
    expect(effectApplied(rel, { kind: "release", sha: "" }, T)).toBe(rel);
  });
  it("a system stop at G3 parks for the Admin and resumes at G3", () => {
    const r = systemStop(atG3(), "killSwitch", "The project's kill switch is on.", T + 5);
    expect(r).toMatchObject({ stage: "parked", from: "g3" });
    expect(decideParked(r, SARI, "resume", "", T + 6)).toMatchObject({ stage: "g3" });
  });
});

describe("the deploy on the event log (kontrak G3 section 5)", () => {
  it("health and readiness ride on their events and read back", () => {
    const evs = toEvents(live());
    const withHealth = evs.filter((e) => e.health), withReadiness = evs.filter((e) => e.readiness);
    expect(withHealth.map((e) => [e.title, e.health!.target])).toEqual([["Test server healthy", "staging"], ["Production healthy", "production"]]);
    expect(withReadiness.map((e) => e.title)).toEqual(["Deploy readiness checked"]);
    for (const e of evs) expect(parseEvent(JSON.parse(JSON.stringify(e)))).toEqual(e);
    const g3 = evs.find((e) => e.title === "G3 released")!;
    expect(g3).toMatchObject({ kind: "decision", source: "human", basis: "decision", person: "Ana" });
  });
  it("a deploy command carries its step; an older line or another kind carrying deploy fields is refused", () => {
    const cmd = { v: 4, run: 7, seq: 30, at: T, actor: "Orchestrator", source: "system", basis: "evidence", kind: "command", title: "Ran bun run deploy", text: "", policyVersion: "p", command: "bun run deploy", exit: 0, deploy: "production" };
    expect(parseEvent(cmd)).toMatchObject({ deploy: "production", command: "bun run deploy" });
    expect(parseEvent({ ...cmd, deploy: "canary" })).toBeNull();
    expect(parseEvent({ ...cmd, kind: "step" })).toBeNull();
    expect(parseEvent({ ...cmd, v: 3 })).toBeNull();
    const step = { ...cmd, kind: "step", deploy: undefined, title: "Test server healthy", health: health("staging", true) };
    expect(parseEvent(step)).toMatchObject({ health: health("staging", true) });
    expect(parseEvent({ ...step, health: { ...health("staging", true), ok: false } })).toBeNull();
    expect(parseEvent({ ...step, v: 3 })).toBeNull();
    expect(parseEvent({ ...step, health: undefined, readiness: { config: true, secrets: [{ name: "lower", set: true }] } })).toBeNull();
  });
});

describe("plain words for the deploy stages", () => {
  it("the six plain steps are all done from the merge on; the status sentence names the deploy step", () => {
    for (const r of [ready(), atG3(), releasing(), live()]) expect(plainSteps(r).every((s) => s.state === "done")).toBe(true);
    expect(plainLine(ready())).toEqual({ kind: "testServer" });
    expect(plainLine(releasing())).toEqual({ kind: "releasing", rollingBack: false });
    expect(plainLine(live())).toEqual({ kind: "live", rollingBack: false });
    expect(plainLine(effectApplied(productionChecked(releasing(), health("production", false), T), { kind: "rollback", sha: PREV }, T))).toEqual({ kind: "rolledBack" });
  });
});

describe("review of the deploy rules (findings 1 to 8)", () => {
  it("the version tested is the version released: the merge commit rides on every deploy step", () => {
    expect(effectApplied(merging(), { kind: "merge", sha: MAIN }, T + 1).log.at(-1)!.version).toBeUndefined(); // no deploy: as before
    const s = staging();
    expect(s.applying).toEqual({ kind: "staging", ready: false, sha: MAIN });
    expect(last(s).version).toBe(MAIN);
    expect(ready().applying).toEqual({ kind: "staging", ready: true, sha: MAIN });
    expect(atG3().log.at(-2)).toMatchObject({ title: "Test server healthy", version: MAIN });
    expect(releasing().applying).toEqual({ kind: "release", by: "Ana", sha: MAIN });
    expect(last(live())).toMatchObject({ title: "Live", version: MAIN, text: `The release is live at ${MAIN.slice(0, 7)}. The requester, a Product Owner or an Admin may still roll it back.` });
    expect(deploySha(atG3())).toBe(MAIN);
  });
  it("a system stop never cuts a deploy step under way: release, automatic rollback, starting test server, stopping it", () => {
    const autoBack = productionChecked(releasing(), health("production", false), T + 5);
    const cancelled = decideG3(atG3(), ANA, "cancel", "No.", T + 4)!;
    for (const r of [releasing(), autoBack, ready(), cancelled]) expect(systemStop(r, "killSwitch", "On.", T + 9)).toBe(r);
    // so a cancel always ends merged: never back at G3 to be released after all
    expect(effectApplied(systemStop(cancelled, "killSwitch", "On.", T + 9), { kind: "stopStaging", sha: "" }, T + 10).stage).toBe("merged");
  });
  it("a deploy step the system cannot run at all has failed: nobody is left with a release that never ends", () => {
    for (const cause of ["stepFailed", "repoMissing"] as const) {
      const stop = (r: RunState) => systemStop(r, cause, "It failed each time.", T + 9);
      const release = stop(releasing());
      expect(release).toMatchObject({ stage: "releasing", applying: { kind: "rollback", by: null } });
      expect(release.log.slice(-2).map((e) => e.title)).toEqual(["Release failed", "Rolling back"]);
      // The version before cannot be put back either: a person decides.
      expect(stop(release)).toMatchObject({ stage: "parked", parkCause: "rollbackFailed", from: "releasing", applying: null });
      expect(stop(decideRollback(live(), ANA, "Errors.", T)!)).toMatchObject({ stage: "parked", parkCause: "rollbackFailed", from: "live" });
      expect(stop(ready())).toMatchObject({ stage: "parked", parkCause: "stagingUnhealthy", from: "staging", applying: null });
      expect(last(stop(ready())).text).toContain("It failed each time. Production is not touched.");
      expect(stop(decideG3(atG3(), ANA, "cancel", "No.", T + 4)!)).toMatchObject({ stage: "merged", applying: null });
      // A run killed at G3 whose test server cannot be stopped has ended all the same, and its log says so.
      const killed = stop(kill(atG3(), SARI, "Stop.", T + 4)!);
      expect(killed).toMatchObject({ stage: "killed", applying: null });
      expect(last(killed)).toMatchObject({ title: "Test server did not stop", text: "It failed each time. It may still be running: stop it by hand." });
      expect(isEnded(killed)).toBe(true);
    }
  });
  it("a system stop before the readiness check holds the run; its resume checks again from the start", () => {
    const r = systemStop(staging(), "killSwitch", "On.", T + 2);
    expect(r).toMatchObject({ stage: "parked", from: "staging", applying: null, parkCause: "killSwitch" });
    expect(decideParked(r, SARI, "resume", "", T + 3)).toMatchObject({ stage: "staging", applying: { kind: "staging", ready: false, sha: MAIN } });
  });
  it("a system stop at G3 resumes at G3 with nothing reset; replan is refused (the change is in main)", () => {
    const r = systemStop(atG3(), "liveOff", "Off.", T + 5);
    expect(decideParked(r, SARI, "replan", "", T + 6)).toBeNull();
    const back = decideParked(r, SARI, "resume", "", T + 6)!;
    expect(back).toMatchObject({ stage: "g3", verdict: "PASS", ci: r.ci, reworks: r.reworks, applying: null });
    expect(last(back).text).toBe("The run goes on where it stopped. No reason given.");
  });
  it("the kill switch refuses while a release or a rollback runs, at any stage", () => {
    expect(kill(productionChecked(releasing(), health("production", false), T + 5), SARI, "Stop.", T)).toBeNull();
    expect(kill(decideRollback(live(), ANA, "Errors.", T)!, SARI, "Stop.", T)).toBeNull();
  });
  it("health and readiness reach the event log through the one writer the engine and the API use", () => {
    const rec = requestRecord({ id: 7, ...FULL, requester: "Rina", at: T }).record;
    const out = recordWith(rec, live()).events;
    expect(out.filter((e) => e.health).map((e) => e.title)).toEqual(["Test server healthy", "Production healthy"]);
    expect(out.find((e) => e.readiness)?.readiness).toEqual({ config: true, secrets: [{ name: "DEPLOY_TOKEN", set: true }] });
    for (const e of out) expect(parseEvent(JSON.parse(JSON.stringify(e)))).toEqual(e);
  });
  it("a report that does not hold together is never taken as healthy or ready (fail closed)", () => {
    const lie = { ...health("staging", true), status: 503 };
    const r = stagingChecked(ready(), lie, T + 3);
    expect(r).toMatchObject({ stage: "parked", parkCause: "stagingUnhealthy" });
    expect(r.log.at(-2)).toMatchObject({ title: "Test server not healthy", text: "The health check result could not be read, so it counts as not healthy." });
    expect(r.log.some((e) => e.health)).toBe(false);
    const offLocal = stagingChecked(ready(), { ...health("staging", true), url: "http://10.0.0.5:4801/health" }, T + 3);
    expect(offLocal.parkCause).toBe("stagingUnhealthy");
    const prod = productionChecked(releasing(), { ...health("production", true), status: 500 }, T + 5);
    expect(prod).toMatchObject({ stage: "releasing", applying: { kind: "rollback", by: null } });
    const bad = deployReadiness(staging(), { config: true, secrets: [{ name: "lower", set: true }] }, T + 2);
    expect(bad).toMatchObject({ stage: "parked", parkCause: "deployNotReady" });
    expect(last(bad).card!.cause).toBe("The deploy settings are not valid. The readiness check could not be read. The test server was not started.");
  });
  it("a deploy command that fails before any health check: each step has its outcome", () => {
    const s = deployCommandFailed(ready(), "bun run start exited 1.", T + 3);
    expect(s).toMatchObject({ stage: "parked", parkCause: "stagingUnhealthy", applying: null });
    expect(s.log.at(-2)).toMatchObject({ title: "Test server did not start", text: "bun run start exited 1." });
    const rel = deployCommandFailed(releasing(), "", T + 5);
    expect(rel).toMatchObject({ stage: "releasing", applying: { kind: "rollback", by: null } });
    expect(rel.log.slice(-2).map((e) => [e.title, e.text])).toEqual([["Release failed", "The release command failed."], ["Rolling back", "The release did not finish; the previous version is put back next."]]);
    expect(deployCommandFailed(rel, "exit 2", T + 6)).toMatchObject({ stage: "parked", parkCause: "rollbackFailed", from: "releasing" });
    for (const r of [staging(), atG3(), live()]) expect(deployCommandFailed(r, "x", T)).toBe(r);
  });
  it("a rollback command that does not name its commit: plain words, no version", () => {
    const back = effectApplied(decideRollback(live(), ANA, "Errors.", T)!, { kind: "rollback", sha: "" }, T + 1);
    expect(last(back)).toMatchObject({ title: "Rolled back", text: "Rolled back to the previous version." });
    expect(last(back).version).toBeUndefined();
    // A first release has no version before it: production is stopped, and the words say so.
    const first = effectApplied(decideRollback(live(), ANA, "Errors.", T)!, { kind: "rollback", sha: "" }, T + 1, { nothingBefore: true });
    expect(last(first)).toMatchObject({ title: "Rolled back", text: "Rolled back: there was no version before this one, so production is stopped." });
    expect(first.stage).toBe("rolledBack");
    expect(statusLine(first)).toBe("Rolled back: this release was taken out of production.");
  });
  it("a run rolled back after a failed rollback was resumed keeps no stale stop", () => {
    const parked = rollbackFailed(decideRollback(live(), ANA, "Errors.", T)!, "x", T + 1);
    const back = effectApplied(decideParked(parked, SARI, "resume", "", T + 2)!, { kind: "rollback", sha: PREV }, T + 3);
    expect(back).toMatchObject({ stage: "rolledBack", parkCause: null, from: null });
  });
  it("closed after a failed rollback says the release happened; closed before it says it did not", () => {
    const parked = rollbackFailed(decideRollback(live(), ANA, "Errors.", T)!, "x", T + 1);
    const closed = decideParked(parked, SARI, "close", "Checked by hand.", T + 2)!;
    expect(statusLine(closed)).toBe("Closed with the rollback unfinished: check production.");
    expect(plainLine(closed)).toEqual({ kind: "closed", after: "release" });
    const notReady = decideParked(deployReadiness(staging(), { config: false, secrets: [] }, T + 2), SARI, "close", "x", T + 3)!;
    expect(plainLine(notReady)).toEqual({ kind: "closed", after: "merge" });
  });
  it("a test server that does not stop never leaves the run stuck", () => {
    const cancelled = decideG3(atG3(), ANA, "cancel", "No.", T + 4)!;
    const r = deployCommandFailed(cancelled, "kill exited 1.", T + 5);
    expect(r).toMatchObject({ stage: "merged", applying: null });
    expect(r.log.slice(-2).map((e) => [e.title, e.text])).toEqual([
      ["Test server did not stop", "kill exited 1. It may still be running: stop it by hand."],
      ["Release cancelled", "The code stays in main. The test server may still be running."],
    ]);
    const killed = deployCommandFailed(kill(atG3(), SARI, "Stop.", T + 4)!, "", T + 5);
    expect(killed).toMatchObject({ stage: "killed", applying: null });
    expect(isEnded(killed)).toBe(true);
  });
  it("a system stop at G3, closed: the log says the change stays in main, like the status line", () => {
    const closed = decideParked(systemStop(atG3(), "liveOff", "Off.", T + 5), SARI, "close", "Done.", T + 6)!;
    expect(last(closed).text).toBe('Closed without a release. The change stays in main. Reason: "Done.".');
    expect(statusLine(closed)).toBe("Closed after the change was added to the app, without a release.");
  });
  it("an imported log that went into the deploy shows its deploy stage, health and readiness kept", () => {
    const rec = requestRecord({ id: 7, ...FULL, requester: "Rina", at: T }).record;
    const lines = (r: RunState) => recordWith({ ...rec, seq: 0, logged: 0 }, r).events.map((e) => JSON.parse(JSON.stringify(e)) as unknown);
    const stageOf = (r: RunState) => { const out = importLog(lines(r), { id: 9, title: "x", sha256: "f".repeat(64) }); return "problem" in out ? out.problem : out.record.recorded!.stage; };
    expect(stageOf(atG3())).toBe("g3");
    expect(stageOf(decideG3(atG3(), ANA, "hold", "Friday.", T + 4)!)).toBe("g3");
    expect(stageOf(live())).toBe("live");
    expect(stageOf(effectApplied(decideRollback(live(), ANA, "Errors.", T)!, { kind: "rollback", sha: PREV }, T + 1))).toBe("rolledBack");
    expect(stageOf(effectApplied(decideG3(atG3(), ANA, "cancel", "No.", T + 4)!, { kind: "stopStaging", sha: "" }, T + 5))).toBe("merged");
    const out = importLog(lines(live()), { id: 9, title: "x", sha256: "f".repeat(64) });
    expect("problem" in out ? [] : out.record.run.log.filter((e) => e.health).map((e) => e.title)).toEqual(["Test server healthy", "Production healthy"]);
  });
  it("a killed run never keeps a pending merge: nothing is applied after the kill switch", () => {
    const k = kill(merging(), SARI, "Stop.", T + 2)!;
    expect(k).toMatchObject({ stage: "killed", applying: null });
    expect(isEnded(k)).toBe(true);
    expect(status(k).label).not.toMatch(/Applying/);
  });
});

describe("a release that cannot start (PRD 19.6 R-1, R-2)", () => {
  const LAPAK: ReleaseBlock = { kind: "address", address: "http://127.0.0.1:13707/", project: { id: "p-1", name: "lapak-kerja" } };
  it("waits at G3 again with the reason, nothing rolled back; the next release is all it takes", () => {
    const r = releaseBlocked(releasing(), LAPAK, T + 5);
    expect(r).toMatchObject({ stage: "g3", applying: null, parkCause: null });
    expect(r.log.slice(-2).map((e) => e.title)).toEqual(["Release not started", "Waiting for G3"]);
    expect(releaseHold(r)).toMatchObject({ releaseBlock: LAPAK, text: "The live app of lapak-kerja uses this project's address, http://127.0.0.1:13707/. Nothing in production changed: once that is solved, release again." });
    expect(releaseStands(r)).toBe(false);
    expect(waitingOn(r)).toBe("Owner");
    const again = decideG3(r, ANA, "release", "It is off now.", T + 6)!;
    expect(again).toMatchObject({ stage: "releasing", applying: { kind: "release", sha: MAIN } });
    expect([releaseHold(again), releaseStands(again)]).toEqual([null, true]);
    expect(productionChecked(again, health("production", true), T + 7).stage).toBe("live");
  });
  it("keys by name only, and only while a release is due", () => {
    expect(last(releaseBlocked(releasing(), { kind: "keys", keys: ["DEPLOY_TOKEN"] }, T + 5)).title).toBe("Waiting for G3");
    expect(releaseHold(releaseBlocked(releasing(), { kind: "keys", keys: ["A", "B"] }, T + 5))!.text).toMatch(/^The deploy keys A, B are not set\. Nothing in production changed/);
    for (const r of [atG3(), live(), decideRollback(live(), ANA, "Errors.", T)!]) expect(releaseBlocked(r, LAPAK, T)).toBe(r);
  });
  it("travels through the log as it was, and one that does not hold together is no event", () => {
    const rec = requestRecord({ id: 7, ...FULL, requester: "Rina", at: T }).record;
    const e = recordWith(rec, releaseBlocked(releasing(), LAPAK, T + 5)).events.find((x) => x.releaseBlock)!;
    expect(parseEvent(JSON.parse(JSON.stringify(e)))).toEqual(e);
    for (const bad of [{ kind: "keys", keys: [] }, { kind: "keys", keys: ["secret value"] }, { kind: "address", address: "13707" }, { ...LAPAK, project: { id: "../x", name: "x" } }, { ...LAPAK, project: { id: "p-1", name: "a\nb" } }, { kind: "other" }]) {
      expect(parseEvent({ ...e, releaseBlock: bad }), JSON.stringify(bad)).toBeNull();
    }
    expect(parseEvent({ ...e, v: 3 })).toBeNull();
  });
});

describe("a version in main that is not live is released again (PRD 19.6 R-3)", () => {
  const cancelled = () => effectApplied(decideG3(atG3(), ANA, "cancel", "Not now.", T + 4)!, { kind: "stopStaging", sha: "" }, T + 5);
  const closed = () => effectApplied(decideParked(deployReadiness(staging(), { config: true, secrets: [{ name: "DEPLOY_TOKEN", set: false }] }, T + 2), SARI, "close", "No key.", T + 3)!, { kind: "stopStaging", sha: "" }, T + 4);
  const failed = () => effectApplied(deployCommandFailed(releasing(), "Address taken.", T + 5), { kind: "rollback", sha: "" }, T + 6, { nothingBefore: true });
  it("cancelled, closed or failed: the readiness check, the test server and G3 as always, by who may release", () => {
    for (const r of [cancelled(), closed(), failed()]) {
      expect(releaseAgainProblem(r), r.stage).toBeNull();
      const a = decideReleaseAgain(r, ANA, "The key is set.", T + 9)!;
      expect(a).toMatchObject({ stage: "staging", closed: false, parkCause: null, from: null, applying: { kind: "staging", ready: false, sha: MAIN }, verdict: "PASS" });
      expect(last(a)).toMatchObject({ title: "Release asked again", person: "Ana", text: 'The version in main goes to the test server, then waits for the release approval. No agent works on it. Reason: "The key is set.".' });
      expect(isEnded(a)).toBe(false);
      expect(releaseStands(a)).toBe(false);
      const g3 = stagingChecked(deployReadiness(a, { config: true, secrets: [] }, T + 10), health("staging", true), T + 11);
      expect(g3.stage).toBe("g3");
      expect(productionChecked(decideG3(g3, ANA, "release", "", T + 12)!, health("production", true), T + 13).stage).toBe("live");
      expect(steps(a).slice(-3).map((s) => [s.key, s.state])).toEqual([["staging", "current"], ["g3", "todo"], ["live", "todo"]]);
      expect(decideReleaseAgain(r, DIMAS, "", T)).toBeNull();
    }
  });
  it("not one that is live, on its way, being applied, or that was never set up to go live", () => {
    for (const r of [live(), atG3(), releasing(), staging(), verified()]) expect(releaseAgainProblem(r), r.stage).not.toBeNull();
    expect(releaseAgainProblem(decideParked(deployReadiness(staging(), { config: false, secrets: [] }, T + 2), SARI, "close", "No.", T + 3)!)).toMatch(/being applied/);
    expect(releaseAgainProblem(effectApplied(merging(), { kind: "merge", sha: MAIN }, T + 1, { deploy: false }))).toMatch(/not set up to go live/);
  });
});
