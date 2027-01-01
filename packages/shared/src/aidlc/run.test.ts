import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  LOOK_CHECK, LOOK_ROUNDS, STRUCTURE_CHECK, POLICY, areaRefused, askQuestion, lockedTestsNamed, runCost, blockReason, buildReady, ciResult, gateFailed, kill, limits, decideG1, decideG2, decideParked, effectRefused, gateTimeout, intakeDone, newRun, planReady, qaResult, triaged,
  answerQuestion, stepCostStopped, waitingOn, type RunState, type Viewer, upgradeToFull
} from "./run";
import { answerOf } from "./admin-decisions";
import { EVIDENCE_CRITERIA_MAX, type QaCriterion } from "./evidence";
import { type Effort, type AgentSettings, SETTINGS_UNREADABLE } from "./model";
import { recommend } from "./recommend";
import { requestRecord } from "./store";

const T = 1_800_000_000_000;
const OWNER: Viewer = { person: "Rina", role: "Owner" };
const APPROVER: Viewer = { person: "Dimas", role: "Approver" };
const M = { cost: 0.1, ms: 1000 };
const fresh = (title = "Export monthly report to CSV", text = "Admins download the monthly report as CSV.") =>
  newRun({ id: 1, title, text, requester: "Rina", at: T });
/** A full-path run sitting at CI after G1. */
function atCi(): RunState {
  let r = triaged(intakeDone(fresh(), T), T);
  r = planReady(r, T, M);
  r = decideG1(r, OWNER, "approve", "", T)!;
  return buildReady(r, T, M);
}

/** Back with the Software Engineer after a red CI, its plan approved at G1. */
const atCiAgain = () => ciResult(atCi(), false, T, 500);

describe("aidlc run: outcome-driven transitions for the engine", () => {
  it("starts at intake with the requester's event and zero counters", () => {
    const r = fresh();
    expect(r).toMatchObject({ stage: "intake", ci: 0, reworks: 0, replans: 0, totals: { ci: 0, reworks: 0, replans: 0 } });
    expect(r.log[0]).toMatchObject({ actor: "Owner", person: "Rina" });
  });
  it("triage records path and rule; the full path goes to the Planner, the light path to the Builder", () => {
    expect(triaged(intakeDone(fresh(), T), T)).toMatchObject({ stage: "planning", triage: { path: "full" } });
    expect(triaged(intakeDone(fresh("Fix typo in a label", "The label says Recieve."), T), T)).toMatchObject({ stage: "building", triage: { path: "light" } });
  });
  it("the retry's title says high only when the Software Engineer goes on at high: the run's own settings, else the Admin's", () => {
    const title = (admin?: Effort, own?: Effort) =>
      ciResult({ ...atCi(), ...(own ? { agentSettings: { Builder: { model: "claude-opus-5-5", effort: own } } } : {}) }, false, T, 500, POLICY, undefined, admin).log.at(-1)!.title;
    const HIGH = "Retry at high effort", AGAIN = "The Software Engineer tries again";
    expect([title(), title("medium"), title("low"), title("high"), title("max")]).toEqual([HIGH, HIGH, AGAIN, AGAIN, AGAIN]);
    expect([title("high", "medium"), title("medium", "high")]).toEqual([HIGH, AGAIN]);
  });
  it("a request is not recorded with a model or effort that is on no list; {} is none", () => {
    const ask = (agentSettings: unknown) => requestRecord({ id: 1, title: "x", text: "x", requester: "Rina", at: T, agentSettings: agentSettings as AgentSettings }).record.run.agentSettings;
    const good: AgentSettings = { Builder: { model: "claude-sonnet-5-6", effort: "high" } };
    expect([ask(good), ask({}), ask(undefined)]).toEqual([good, undefined, undefined]);
    expect(() => ask({ Builder: { model: "opus --x", effort: "high" } })).toThrow(SETTINGS_UNREADABLE);
  });
  it("what only reads a run brings none of the steps' word readers and rubric into a page (DEC-067)", () => {
    const from = [...readFileSync(new URL("./run.ts", import.meta.url), "utf8").matchAll(/^import (?!type )[^;]*? from "([^"]+)";/gm)].map((m) => m[1]);
    for (const f of ["./model", "./build-with", "./build-words", "./triage", "./triage-rules", "./writable"]) expect(from).not.toContain(f);
    expect(readFileSync(new URL("./build-with.ts", import.meta.url), "utf8")).not.toContain("RegExp");
  });
  it("a CI failure under the limit retries; at the limit it parks; totals count both", () => {
    const once = ciResult(atCi(), false, T, 500);
    expect(once).toMatchObject({ stage: "building", ci: 1, totals: { ci: 1 } });
    const twice = ciResult(buildReady(once, T, M), false, T, 500);
    expect(twice).toMatchObject({ stage: "parked", parkCause: "ciLimit", ci: POLICY.ci, totals: { ci: 2 } });
  });
  describe("no limits (Alvien, 29 Dec 2026): no loop parks a real run", () => {
    const OPEN = { ...POLICY, noLimits: true };
    const red = (r: RunState) => ciResult(buildReady(r, T, M), false, T, 500, OPEN);
    /** Another criterion each time: the same one failing again is a standstill (`standstill.test.ts`). */
    let ac = 0;
    const fail = (r: RunState) => qaResult(ciResult(buildReady(r, T, M), true, T, 500, OPEN), "FAIL", T, M, OPEN, undefined, undefined, [{ criterion: `AC-${++ac} it works`, met: false, evidence: "It does not." }]);
    it("red checks always go back to the Software Engineer", () => {
      let r = ciResult(atCi(), false, T, 500, OPEN);
      for (let i = 0; i < 6; i++) r = red(r);
      expect(r).toMatchObject({ stage: "building", ci: 7, parkCause: null });
      expect(r.log.some((e) => e.title === "CI failed (7)")).toBe(true);
      expect(limits(r, OPEN).ci).toEqual({ used: 7, max: null });
    });
    it("a change that keeps leaving the request's area asks a person: trying again can't open an area", () => {
      const why = "The change is outside the area Billing, which this request is for: src/a.ts.";
      let r = atCi();
      r = ciResult(r, false, T, 500, OPEN);
      for (let i = 0; i < 2; i++) r = areaRefused(r, why, T, M, OPEN);
      expect(r.parkCause).toBeNull();
      for (let i = 0; i < 4 && r.stage === "building"; i++) r = areaRefused(r, why, T, M, OPEN);
      expect(r).toMatchObject(r.triage?.path === "full" ? { stage: "planning" } : { stage: "parked", parkCause: "qaLimit" });
    });
    it("work sent back gets a new plan after every two send-backs of one plan, and never parks", () => {
      let r = qaResult(ciResult(atCi(), true, T, 500, OPEN), "FAIL", T, M, OPEN);
      const seen: string[] = [r.stage];
      for (let i = 0; i < 8; i++) { r = r.stage === "planning" ? planReady(r, T, M) : fail(r); seen.push(r.stage); }
      expect(seen).toEqual(["building", "building", "planning", "building", "building", "building", "planning", "building", "building"]);
      expect(r).toMatchObject({ reworks: 5, replans: 2, parkCause: null });
    });
    it("the light path, which has no plan, is reworked each time", () => {
      let r: RunState = triaged(intakeDone(fresh("Fix typo in a label", "The label says Recieve."), T), T);
      for (let i = 0; i < 5; i++) r = fail(r);
      expect(r).toMatchObject({ stage: "building", reworks: 5, replans: 0, parkCause: null });
    });
    describe("only the look is left (owner, 30 Dec 2026): five rounds, then a person decides", () => {
      const goal = { criterion: "AC-1 the list shows the tasks", met: true, evidence: "test" }, look = { criterion: LOOK_CHECK, met: false, evidence: "M-01 on screen-1.png" };
      const judged = (r: RunState, criteria: QaCriterion[]) => qaResult(ciResult(buildReady(r, T, M), true, T, 500, OPEN), "FAIL", T, M, OPEN, undefined, undefined, criteria);
      const spent = () => { let r = judged(atCiAgain(), [goal, look]); for (let i = 1; i <= LOOK_ROUNDS; i++) r = judged(r, [goal, look]); return r; };
      it("goes back five times without a new plan, then waits at G2 with QA's FAIL as it is", () => {
        let r = atCiAgain();
        for (let i = 1; i <= LOOK_ROUNDS; i++) { r = judged(r, [goal, look]); expect(r).toMatchObject({ stage: "building", looks: i, reworks: i, replans: 0 }); }
        expect(judged(r, [goal, look])).toMatchObject({ stage: "verified", verdict: "FAIL", looks: LOOK_ROUNDS, reworks: LOOK_ROUNDS });
      });
      it("nobody but a person takes it: approving works there, nothing is recommended, and QA's FAIL alone is still refused", () => {
        const r = spent();
        expect(decideG2(r, APPROVER, "approve", "Good enough.", T, OPEN)).toMatchObject({ applying: { kind: "merge" } });
        expect(recommend({ gate: "g2", run: r, checks: { ci: true, qaAllMet: false, safety: true, lockedUnchanged: true, configUnchanged: true }, files: 1, policy: OPEN })?.choice).toBeNull();
        expect(decideG2({ ...r, looks: LOOK_ROUNDS - 1 }, APPROVER, "approve", "", T, OPEN)).toBeNull();
      });
      it("something that does not work is never let through by it, however many rounds the look used", () => {
        const broken = { ...goal, met: false }, screen = { criterion: "Screen check", met: false, evidence: "cut-off text" };
        for (const open of [[broken, look], [broken], [screen, look], [goal, screen]]) {
          const r = judged({ ...atCiAgain(), looks: LOOK_ROUNDS, lookReworks: LOOK_ROUNDS, reworks: LOOK_ROUNDS }, open);
          expect(r.stage).toBe("building");
          expect(r.looks).toBe(LOOK_ROUNDS);
        }
        const many = [...Array.from({ length: EVIDENCE_CRITERIA_MAX - 1 }, () => goal), look];
        expect(judged({ ...atCiAgain(), looks: LOOK_ROUNDS, lookReworks: LOOK_ROUNDS, reworks: LOOK_ROUNDS }, many).stage).toBe("building");
      });
      it("the structure of the code counts in the same rounds (PRD 19.4 S-5), and each time it is said what is left", () => {
        const order = { criterion: STRUCTURE_CHECK, met: false, evidence: "src/lib/money.ts:12 does what format-money.ts does." }, said = (r: RunState) => r.log.at(-1)!.text;
        let r = judged(atCiAgain(), [goal, order]);
        expect(r).toMatchObject({ stage: "building", looks: 1, reworks: 1 });
        expect(said(r)).toContain("Only the structure of the code is left to fix: round 1 of 5.");
        r = judged(r, [goal, look, order]);
        expect(said(r)).toContain("Only the look and the structure of the code are left to fix: round 2 of 5.");
        for (let i = 3; i <= LOOK_ROUNDS; i++) r = judged(r, [goal, look]);
        expect(judged(r, [goal, { ...goal, met: false }, order]).stage).toBe("building");
        r = judged(r, [goal, order]);
        expect(r).toMatchObject({ stage: "verified", verdict: "FAIL" });
        expect(said(r)).toContain("The structure of the code still has open points after 5 rounds;");
      });
      it("the look's rounds do not use up the plan's send-backs, and a person who asks again gives them back", () => {
        const broken = [{ ...goal, met: false }], r = judged({ ...atCiAgain(), looks: 3, lookReworks: 3, reworks: 3 }, broken);
        expect(r).toMatchObject({ stage: "building", reworks: 4, looks: 3, replans: 0 });
        const asked = decideG2(spent(), APPROVER, "rework", "Larger text.", T, OPEN)!;
        expect(asked).toMatchObject({ stage: "building", looks: 0, lookReworks: LOOK_ROUNDS });
        // The person's own rework counts as one, as it always did: one more goes to the code, then a new plan.
        const next = judged(asked, broken);
        expect(next).toMatchObject({ stage: "building", replans: 0 });
        expect(judged(next, broken)).toMatchObject({ stage: "planning", replans: 1 });
      });
    });
    it("a person may ask for a rework at the final approval as often as they like", () => {
      const r = { ...qaResult(ciResult(atCi(), true, T, 500, OPEN), "PASS", T, M, OPEN), reworks: 9 };
      expect(decideG2(r, APPROVER, "rework", "Once more.", T, OPEN)).toMatchObject({ stage: "building", reworks: 10 });
    });
  });
  it("CI green goes to QA", () => {
    expect(ciResult(atCi(), true, T, 500).stage).toBe("qa");
  });
  it("CI green says the failed rounds against the limit, the same count the stepper shows", () => {
    const green = ciResult(buildReady(ciResult(atCi(), false, T, 500), T, M), true, T, 500);
    expect(green.log.find((e) => e.title === "CI green")?.text).toBe(`Lint, build and tests pass. Failed CI rounds this run: 1 of ${POLICY.ci}.`);
    expect(limits(green).ci).toEqual({ used: 1, max: POLICY.ci });
  });
  it("QA PASS waits for G2; INCONCLUSIVE parks; BLOCKED parks escalated with who decides from blockedBy", () => {
    const qa = ciResult(atCi(), true, T, 500);
    expect(qaResult(qa, "PASS", T, M).stage).toBe("verified");
    expect(qaResult(qa, "INCONCLUSIVE", T, M)).toMatchObject({ stage: "parked", parkCause: "inconclusive" });
    const spec = qaResult(qa, "BLOCKED", T, M, POLICY, "spec");
    expect(spec).toMatchObject({ stage: "parked", parkCause: "blocked", blockedBy: "spec", escalated: true });
    expect(waitingOn(spec)).toBe("Owner");
    expect(waitingOn(qaResult(qa, "BLOCKED", T, M, POLICY, "access"))).toBe("Approver");
  });
  it("BLOCKED without a cause is treated as technical (fail closed to a person)", () => {
    const qa = ciResult(atCi(), true, T, 500);
    expect(qaResult(qa, "BLOCKED", T, M).blockedBy).toBe("technical");
  });
  it("QA FAIL reworks, then replans on the full path, then parks", () => {
    let r = ciResult(atCi(), true, T, 500);
    const seen: string[] = [];
    for (let i = 0; i < 6 && r.stage !== "parked"; i++) {
      r = qaResult(r, "FAIL", T, M);
      seen.push(r.stage);
      if (r.stage === "planning") r = planReady(r, T, M);
      if (r.stage === "building") r = ciResult(buildReady(r, T, M), true, T, 500);
    }
    expect(seen).toEqual(["building", "building", "planning", "parked"]);
    expect(r).toMatchObject({ parkCause: "qaLimit", totals: { reworks: 2, replans: 1 } });
  });
  it("a replan goes back to the Builder without a new G1", () => {
    let r = ciResult(atCi(), true, T, 500);
    for (let i = 0; i < 2; i++) r = ciResult(buildReady(qaResult(r, "FAIL", T, M), T, M), true, T, 500);
    r = qaResult(r, "FAIL", T, M);
    expect(r.stage).toBe("planning");
    expect(planReady(r, T, M).stage).toBe("building");
  });
  it("a new plan for one G1 never approved goes to G1 again, never straight to the code", () => {
    const planning = triaged(intakeDone(fresh(), T), T), atG1 = planReady(planning, T, M);
    const late = (r: RunState) => gateTimeout(gateTimeout(r, T), T);
    const stopped: Record<string, RunState> = {
      "a refused change of the System Analyst": gateFailed(planning, "A path outside its own.", T, M, "Planner"),
      "a step at its cost limit": stepCostStopped(planning, T, M, "Planner", 1),
      "a question nobody answered": late(askQuestion(planning, "Planner", { text: "Who is it for?", options: ["Users", "Admins"], blocking: true }, T, M)),
      "a change asked at G1, then a refused one": gateFailed(decideG1(atG1, OWNER, "change", "Shorter", T)!, "A path outside its own.", T, M, "Planner"),
      "G1 past its time": late(atG1),
      "an approval git no longer matched": effectRefused(decideG1(atG1, OWNER, "approve", "", T)!, "The Goal Baseline changed.", T, { baselineVersion: "b".repeat(64) }),
    };
    for (const [why, r] of Object.entries(stopped)) {
      expect(r.stage, why).toBe("parked");
      const again = decideParked(r, { person: "Dimas", role: waitingOn(r)! }, "replan", "Plan it again.", T)!;
      expect(again, why).toMatchObject({ stage: "planning", replanning: false, replans: 0, totals: { replans: 0 } });
      expect(planReady(again, T, M).stage, why).toBe("g1");
    }
  });
  it("a new plan for an approved one stays inside what was agreed: back to the code, also when the replan itself was stopped", () => {
    const by = (r: RunState) => ({ person: "Dimas", role: waitingOn(r)! });
    const limit = gateFailed(atCiAgain(), "Outside.", T, M, "Builder");
    const again = decideParked(limit, by(limit), "replan", "", T)!;
    expect(again).toMatchObject({ stage: "planning", replanning: true, replans: 1 });
    expect(planReady(again, T, M).stage).toBe("building");
    const refused = gateFailed(again, "A path outside its own.", T, M, "Planner");
    expect(planReady(decideParked(refused, by(refused), "replan", "", T)!, T, M).stage).toBe("building");
    // Approved a second time after git no longer matched the first: that approval counts.
    const atG1 = planReady(triaged(intakeDone(fresh(), T), T), T, M);
    const changed = effectRefused(decideG1(atG1, OWNER, "approve", "", T)!, "The Goal Baseline changed.", T, { baselineVersion: "b".repeat(64) });
    const second = gateFailed(decideG1(decideParked(changed, by(changed), "resume", "", T)!, OWNER, "approve", "", T)!, "Outside.", T, M, "Builder");
    expect(planReady(decideParked(second, by(second), "replan", "", T)!, T, M).stage).toBe("building");
  });
  it("a gate past its SLA is escalated to the project Admin first, then parked; never approved (PRD 4.4)", () => {
    const g1 = planReady(triaged(intakeDone(fresh(), T), T), T, M);
    const e1 = gateTimeout(g1, T);
    expect(e1).toMatchObject({ stage: "g1", escalated: true });
    expect(gateTimeout(e1, T)).toMatchObject({ stage: "parked", parkCause: "g1Timeout" });
    const v = qaResult(ciResult(atCi(), true, T, 500), "PASS", T, M);
    const e2 = gateTimeout(v, T);
    expect(e2).toMatchObject({ stage: "verified", escalated: true });
    const p2 = gateTimeout(e2, T);
    expect(p2).toMatchObject({ stage: "parked", parkCause: "g2Timeout" });
    expect(waitingOn(p2)).toBe("Approver");
    expect(decideParked(p2, APPROVER, "resume", "", T)).toMatchObject({ stage: "verified", escalated: false });
    // QA's verdict on the same commit still stands, so the final approval can be given (review B4).
    const back = decideParked(p2, APPROVER, "resume", "", T)!;
    expect(back.verdict).toBe("PASS");
    expect(decideG2(back, APPROVER, "approve", "", T)?.applying).toMatchObject({ kind: "merge" });
  });
  it("human decisions enforce roles; since PRD 0.78 the requester decides G2 of their own run", () => {
    const g1 = planReady(triaged(intakeDone(fresh(), T), T), T, M);
    expect(decideG1(g1, APPROVER, "approve", "", T)).toBeNull();
    const v = qaResult(ciResult(atCi(), true, T, 500), "PASS", T, M);
    expect(blockReason({ person: "Rina", role: "Approver" }, v, "g2")).toBeNull();
    expect(decideG2(v, { person: "Rina", role: "Approver" }, "approve", "", T)?.applying).toMatchObject({ kind: "merge", by: "Rina" });
    expect(decideG2(v, APPROVER, "approve", "ok", T)?.applying).toMatchObject({ kind: "merge" });
  });
  it("resume resets limits and keeps totals", () => {
    const parked = ciResult(buildReady(ciResult(atCi(), false, T, 500), T, M), false, T, 500);
    const r = decideParked(parked, APPROVER, "resume", "", T)!;
    expect(r).toMatchObject({ stage: "building", ci: 0, totals: { ci: 2 } });
  });
  it("a failed deterministic gate parks the run with the gate's reason, decided by the Approver", () => {
    const r = gateFailed(buildReady(triaged(intakeDone(fresh("Fix typo in a label", "The label says Recieve."), T), T), T, M), "Changed a locked test: test/acceptance/a.test.ts", T);
    expect(r).toMatchObject({ stage: "parked", parkCause: "gate", from: "ci" });
    expect(r.log.at(-2)?.text).toMatch(/locked test/);
    expect(waitingOn(r)).toBe("Approver");
    expect(decideParked(r, APPROVER, "resume", "", T)?.stage).toBe("building");
  });
  it("an agent call that ends in a question or a refused change still counts its cost and time", () => {
    const building = triaged(intakeDone(fresh("Fix typo in a label", "The label says Recieve."), T), T);
    const q = { text: "Which label?", options: ["A", "B"], blocking: true };
    expect(runCost(askQuestion(building, "Builder", q, T, { cost: 0.3, ms: 9 }))).toBeCloseTo(0.3);
    const refused = gateFailed(building, "Changed a locked test", T, { cost: 0.4, ms: 9 });
    expect(runCost(refused)).toBeCloseTo(0.4);
    expect(refused.log.find((e) => e.cost)?.actor).toBe("Builder");
  });
  it("a reason the log cuts stays whole on the run, for the agents that act on it; a short one needs no copy", () => {
    const long = `Fix four things. ${"One is about the tablet layout. ".repeat(8)}END-OF-NOTE`;
    const g1 = planReady(triaged(intakeDone(fresh(), T), T), T, M);
    const v2 = qaResult(ciResult(atCi(), true, T, 1), "PASS", T, M);
    expect(decideG1(g1, OWNER, "change", "Shorter, please.", T)?.notes).toBeUndefined();
    expect(decideG1(g1, OWNER, "change", ` ${long} `, T)?.notes).toEqual([{ gate: "g1", person: "Rina", at: T, text: long }]);
    const twice = decideG1(planReady(decideG1(g1, OWNER, "change", long, T)!, T, M), OWNER, "approve", long, T)!;
    expect(twice.notes?.map((n) => n.gate)).toEqual(["g1", "g1"]);
    const rework = decideG2(v2, OWNER, "rework", long, T)!;
    expect(rework.notes?.[0]).toMatchObject({ gate: "g2", text: long });
    expect(rework.log.at(-1)!.text).not.toContain("END-OF-NOTE");
    const light = triaged(intakeDone(fresh("Fix typo in a label", "The label says Recieve."), T), T);
    expect(upgradeToFull(light, OWNER, long, T)?.notes).toEqual([{ gate: "path", person: "Rina", at: T, text: long }]);
    // The last rework allowed was used: it parks, and the note is still there when a person goes on.
    const parked = decideG2({ ...v2, reworks: POLICY.rework }, OWNER, "rework", long, T)!;
    expect(parked).toMatchObject({ stage: "parked", notes: [{ gate: "g2", text: long }] });
    expect(decideParked(parked, { person: "Dimas", role: "Approver" }, "replan", long, T)?.notes?.map((n) => n.gate)).toEqual(["g2", "parked"]);
  });
  it("an answer is one of the options or the person's own words, kept whole; an empty one is none", () => {
    const asked = askQuestion(triaged(intakeDone(fresh("Fix typo in a label", "The label says Recieve."), T), T), "Builder", { text: "Which label?", options: ["A", "B"], blocking: true }, T);
    const own = "Neither. Use the words from the old page:\n\"Receive\", with a capital R.";
    const r = answerQuestion(asked, OWNER, `  ${own} `, T);
    expect(r).toMatchObject({ stage: "building", question: { text: "Which label?", answer: own } });
    // The log's sentence ends once, whether or not the answer brought its own full stop.
    expect(r!.log.at(-1)!.text).toBe(`"Which label?" Answer: ${own}`);
    expect(answerOf(r!.log.at(-1)!.text)).toBe(own.slice(0, -1));
    expect(answerQuestion(asked, OWNER, "  ", T)).toBeNull();
  });
  it("an unanswered question parks after the gate SLA, the Owner decides, and resume asks the same question again", () => {
    const q = { text: "Which label?", options: ["A", "B"], blocking: true };
    const asked = askQuestion(triaged(intakeDone(fresh("Fix typo in a label", "The label says Recieve."), T), T), "Builder", q, T);
    expect(gateTimeout(asked, T + 1)).toMatchObject({ stage: "needsInput", escalated: true });
    const r = gateTimeout(gateTimeout(asked, T + 1), T + 2);
    expect(r).toMatchObject({ stage: "parked", parkCause: "questionTimeout", question: { text: "Which label?" }, resume: "building" });
    expect(waitingOn(r)).toBe("Owner");
    expect(decideParked(r, APPROVER, "resume", "", T)).toBeNull();
    expect(decideParked(r, OWNER, "resume", "", T)).toMatchObject({ stage: "needsInput", question: { text: "Which label?" } });
  });
  it("the Orchestrator can flag locked tests named in the plan at G1, only while G1 waits", () => {
    const g1 = planReady(triaged(intakeDone(fresh(), T), T), T, M);
    const r = lockedTestsNamed(g1, ["test/acceptance/greet.accept.test.ts"], T);
    expect(r.log.at(-1)).toMatchObject({ actor: "Orchestrator", title: "Locked tests named in the plan" });
    expect(r.log.at(-1)?.text).toMatch(/greet\.accept\.test\.ts/);
    expect(lockedTestsNamed(g1, [], T)).toBe(g1);
    expect(lockedTestsNamed(triaged(intakeDone(fresh(), T), T), ["x"], T).log.some((e) => e.title === "Locked tests named in the plan")).toBe(false);
  });
  it("only an Admin may pull the kill switch; a killed run stops for good", () => {
    const r = fresh();
    expect(kill(r, OWNER, "stop", T)).toBeNull();
    const k = kill(r, { person: "Sari", role: "Admin" }, "Budget alarm", T)!;
    expect(k).toMatchObject({ stage: "killed", from: "intake" });
    expect(k.log.at(-1)).toMatchObject({ actor: "Admin", person: "Sari" });
    expect(kill(k, { person: "Sari", role: "Admin" }, "again", T)).toBeNull();
    expect(kill({ ...r, stage: "merged" }, { person: "Sari", role: "Admin" }, "late", T)).toBeNull();
  });
});

