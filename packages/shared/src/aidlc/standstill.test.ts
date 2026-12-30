import { describe, expect, it } from "vitest";
import type { QaCriterion } from "./evidence";
import { statusLine } from "./status";
import {
  buildReady, ciResult, CONDITIONAL_AGENTS, decideG1, decideG2, decideParked, effectApplied, findsCause, gateFailed, intakeDone, LOOK_CHECK, newRun, parkedWays, planReady, POLICY, QA_NO_ANSWER, qaResult, rootCauseReady,
  STANDSTILL, status, triaged, turnOf, upgradeToFull, waitingOn, withBaseline, withPlanSummary, type BlockedBy, type RunState, type Verdict, type Viewer,
} from "./run";

/** PRD 19.1 Q-1 and Q-2: the agents get past a standstill in QA by themselves, and it never goes round without end. */
const T = 1_800_000_000_000, M = { cost: 0.1, ms: 1000 }, OPEN = { ...POLICY, noLimits: true };
const RINA: Viewer = { person: "Rina", role: "Owner" }, DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const CRITERIA = ["The list shows every job", "A job can be closed"];
const full = (roles = [...CONDITIONAL_AGENTS] as RunState["roles"]): RunState => {
  let r: RunState = { ...triaged(intakeDone(newRun({ id: 1, title: "Export monthly report to CSV", text: "Admins download it.", requester: "Rina", at: T }), T), T), roles };
  r = withPlanSummary(withBaseline(planReady({ ...r, roster: null }, T, M), "a".repeat(64)), { build: "x", criteria: CRITERIA, notIncluded: [], fields: ["frontend"] });
  while (r.stage === "planning") r = { ...r, stage: "g1", turn: null };
  r = effectApplied(decideG1(r, RINA, "approve", "", T)!, { kind: "lock", sha: "b".repeat(40) }, T);
  return { ...r, stage: "building", turn: null };
};
const light = (): RunState => triaged(intakeDone(newRun({ id: 2, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T);
const open = (...xs: string[]): QaCriterion[] => xs.map((criterion) => ({ criterion, met: false, evidence: "nothing shows it" }));
/** The Software Engineer's work through green checks to QA's answer (or QA's alone, when it judges again). */
const judged = (r: RunState, v: Verdict, criteria: QaCriterion[] = open("AC-1"), by?: BlockedBy) =>
  qaResult(r.stage === "qa" ? r : ciResult(buildReady(r, T, M), true, T, 500, OPEN), v, T, M, OPEN, by, undefined, criteria);
const titles = (r: RunState) => r.log.map((e) => e.title);
const FOUND = { cause: "The list is read before it is saved", way: "Save first, then read" };

describe("Q-1: evidence is missing", () => {
  it("INCONCLUSIVE and BLOCKED (technical) go to the Software Engineer with the criteria named; then QA passes it and nobody decided anything", () => {
    for (const [v, by] of [["INCONCLUSIVE", undefined], ["BLOCKED", "technical"], ["BLOCKED", undefined]] as const) {
      const asked = judged(full(), v, open("AC-1"), by);
      expect(asked).toMatchObject({ stage: "building", proving: ["AC-1"], reworks: 0, parkCause: null, blockedBy: null, escalated: false });
      expect(asked.log.at(-1)).toMatchObject({ title: "Evidence asked for" });
      expect(asked.log.at(-1)!.text).toContain('"AC-1"');
      expect([turnOf(asked), waitingOn(asked)]).toEqual(["Builder", null]);
      const done = judged(asked, "PASS", [{ criterion: "AC-1", met: true, evidence: "test" }]);
      expect(done).toMatchObject({ stage: "verified", verdict: "PASS" });
      expect(done.log.slice(asked.log.length).some((e) => e.person)).toBe(false);
      expect([done.open, done.proving, done.ways]).toEqual([undefined, undefined, undefined]);
    }
  });
  it("what only a person can settle still waits for one: the goal, the scope, a locked test, access", () => {
    for (const by of ["spec", "scope", "lockedTest", "access"] as const) expect(judged(full(), "BLOCKED", open("AC-1"), by)).toMatchObject({ stage: "parked", parkCause: "blocked", blockedBy: by, escalated: true });
  });
  it("asked twice and still not enough is one failure of that criterion, not a third request", () => {
    let r = full();
    for (let i = 0; i < STANDSTILL.asks; i++) r = judged(r, "INCONCLUSIVE");
    expect(r.open).toEqual([{ key: "AC-1", name: "AC-1", asked: 2, failed: 0, ways: 0 }]);
    r = judged(r, "INCONCLUSIVE");
    expect(r).toMatchObject({ stage: "building", reworks: 1, open: [{ asked: 0, failed: 1 }] });
    expect(r.proving).toBeUndefined();
    expect(titles(r)).toContain("Evidence still not enough");
  });
  it("when one runs out of requests, what was asked of the others stands", () => {
    let r = judged(judged(full(), "INCONCLUSIVE", open("AC-1")), "INCONCLUSIVE", open("AC-1"));
    r = judged(r, "INCONCLUSIVE", open("AC-1", "AC-2"));
    expect(r).toMatchObject({ stage: "building", proving: ["AC-2"], open: expect.arrayContaining([expect.objectContaining({ key: "AC-1", failed: 1 }), expect.objectContaining({ key: "AC-2", asked: 1 })]) });
  });
  it("QA that names no criterion still said something: the evidence is asked for the request as a whole", () => {
    expect(judged(full(), "INCONCLUSIVE", [])).toMatchObject({ stage: "building", proving: ["the request as a whole"] });
  });
  it("an answer nobody can read says nothing about the change: QA judges it once more, then a person is asked", () => {
    const once = judged(full(), "INCONCLUSIVE", open(QA_NO_ANSWER));
    expect(once).toMatchObject({ stage: "qa", unread: true });
    expect(turnOf(once)).toBe("QA");
    expect(judged(once, "INCONCLUSIVE", open(QA_NO_ANSWER))).toMatchObject({ stage: "parked", parkCause: "inconclusive" });
    const read = judged(once, "PASS", []);
    expect(read.stage).toBe("verified");
    expect(read.unread).toBeUndefined();
  });
  it("without `noLimits` (an old record) both still stop the run", () => {
    const r = ciResult(buildReady(full(), T, M), true, T, 500);
    expect(qaResult(r, "INCONCLUSIVE", T, M)).toMatchObject({ stage: "parked", parkCause: "inconclusive" });
    expect(qaResult(r, "BLOCKED", T, M, POLICY, "technical")).toMatchObject({ stage: "parked", parkCause: "blocked" });
  });
});

describe("Q-2: the same criterion keeps failing", () => {
  const failed = (r: RunState, n: number, ...xs: string[]) => { for (let i = 0; i < n; i++) r = judged(r, "FAIL", open(...(xs.length ? xs : ["AC-1"]))); return r; };
  it("three times: the Solution Architect finds the cause, then the Software Engineer works another way, with the cause at hand", () => {
    const two = failed(full(), 2);
    expect(two).toMatchObject({ stage: "building", reworks: 2, replans: 0 });
    expect(findsCause(two)).toBe(false);
    const three = failed(two, 1);
    expect(findsCause(three)).toBe(true);
    expect([three.stage, three.replans, three.reworks]).toEqual(["building", 0, 2]);
    expect(status(three).label).toBe("Solution Architect is looking for the root cause");
    expect(statusLine(three)).toBe("The Solution Architect is looking for the reason the same thing keeps failing.");
    const found = rootCauseReady(three, T, M, FOUND);
    expect([turnOf(found), found.stage]).toEqual(["Builder", "building"]);
    expect(found.ways).toEqual([{ for: ["AC-1"], ...FOUND }]);
    expect(found.log.at(-1)).toMatchObject({ actor: "Architect", title: "Root cause found" });
  });
  it("a second way that fails the same waits for a person, with what was tried", () => {
    let r = rootCauseReady(failed(full(), 3), T, M, FOUND);
    r = failed(r, 1);
    expect(findsCause(r)).toBe(true);
    r = rootCauseReady(r, T, M, { cause: "Two tabs write at once", way: "Lock the file" });
    r = failed(r, 1);
    expect(r).toMatchObject({ stage: "parked", parkCause: "qaLimit" });
    expect(r.log.at(-1)!.text).toBe('Still not met after 2 other ways: "AC-1". Way 1: "Save first, then read". Way 2: "Lock the file". A person decides what happens next.');
    expect(r.log.at(-1)!.card?.attempts).not.toContain("none left");
    expect(r.log.slice(1).filter((e) => e.person).map((e) => e.title)).toEqual(["G1 approved"]);
    expect(parkedWays(r)).toContain("resume");
    const on = decideParked(r, DIMAS, "resume", "Try the third way.", T)!;
    expect([on.stage, on.open, on.ways]).toEqual(["building", undefined, undefined]);
  });
  it("however QA words the criterion, it is the same one; the light path, without a plan, counts the request as a whole", () => {
    expect(findsCause(judged(judged(judged(full(), "FAIL", open("AC-1")), "FAIL", open("AC-1: the list shows every job")), "FAIL", open("The list shows every job.")))).toBe(true);
    let r: RunState = { ...light(), roles: [...CONDITIONAL_AGENTS] };
    for (const words of ["The label is right", "the label reads well", "Label"]) r = judged(r, "FAIL", open(words));
    expect(findsCause(r)).toBe(true);
  });
  it("two criteria that share words stay two: the number says which, else the longest one named", () => {
    const base = full(), r: RunState = { ...base, planSummary: { ...base.planSummary!, criteria: ["Users can log in", "Users can log in with Google"] } };
    const keys = (...xs: string[]) => judged(r, "FAIL", open(...xs)).open!.map((o) => o.key);
    expect(keys("AC-2 Users can log in with Google", "AC-1: Users can log in")).toEqual(["AC-2", "AC-1"]);
    expect(keys("Users can log in with Google", "Users can log in")).toEqual(["AC-2", "AC-1"]);
  });
  it("stopped while the cause is looked for (a usage limit), it goes on knowing what it looks for; a person's answer to a real stop starts anew", () => {
    const three = failed(full(), 3), stopped = gateFailed(three, "The Solution Architect failed to run: usage limit reached.", T);
    const on = decideParked(stopped, DIMAS, "resume", "", T)!;
    expect([findsCause(on), on.open, on.ways]).toEqual([true, three.open, three.ways]);
    expect(rootCauseReady(on, T, M, FOUND).ways).toEqual([{ for: ["AC-1"], ...FOUND }]);
    const again = decideParked(stopped, DIMAS, "replan", "Another plan.", T)!;
    expect([again.stage, again.open, findsCause(again)]).toEqual(["planning", undefined, false]);
  });
  it("different criteria do not add up: the plan is written again as before", () => {
    const r = judged(failed(full(), 2, "AC-1"), "FAIL", open("AC-2"));
    expect(r).toMatchObject({ stage: "planning", replans: 1 });
  });
  it("an engine without a Solution Architect goes straight to another way", () => {
    const r = failed(full([]), 3);
    expect([findsCause(r), turnOf(r), r.log.at(-1)!.title]).toEqual([false, "Builder", "Another way asked for"]);
  });
  it("the look alone keeps its own rounds and calls nobody", () => {
    const r = failed(full(), 4, LOOK_CHECK);
    expect([r.looks, r.open, r.stage]).toEqual([4, undefined, "building"]);
  });
  it("a person who sends it back starts the count again, and so does a new plan for a light request", () => {
    const done = { ...judged(failed(full(), 2), "PASS", []), reviewSha: "c".repeat(40) };
    expect(done.open).toBeUndefined();
    const look = { ...done, verdict: "FAIL" as const, looks: 5, open: [{ key: "AC-1", name: "AC-1", asked: 0, failed: 2, ways: 1 }] };
    expect(decideG2(look, DIMAS, "rework", "Again.", T, OPEN)!.open).toBeUndefined();
    expect(upgradeToFull(judged(light(), "FAIL", open("x")), RINA, "Touches more", T)!.open).toBeUndefined();
  });
  it("no mix of answers goes round without end: it always reaches a person or passes", () => {
    let seed = 7;
    const pick = <X>(xs: readonly X[]) => xs[(seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) % xs.length]!;
    for (let run = 0; run < 200; run++) {
      let r = run % 2 ? full() : { ...light(), roles: [...CONDITIONAL_AGENTS] } as RunState, steps = 0;
      while (r.stage !== "parked" && steps < 80) {
        steps++;
        if (r.stage === "planning") r = planReady(r, T, M);
        else if (findsCause(r)) r = rootCauseReady(r, T, M, pick([FOUND, null]));
        else r = judged(r, pick(["FAIL", "INCONCLUSIVE", "BLOCKED"] as const), pick([open("AC-1"), open("AC-2"), open("AC-1", "AC-2"), open(`Something ${steps}`), open(`AC-${steps + 5} new`), open(QA_NO_ANSWER), []]), "technical");
      }
      expect(r.stage, `run ${run}`).toBe("parked");
    }
  });
});
