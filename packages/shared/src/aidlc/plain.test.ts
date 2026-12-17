import { describe, expect, it } from "vitest";
import { plainLine, plainSize, plainSteps, PLAIN_STEPS } from "./plain";
import { buildReady, ciResult, intakeDone, newRun, planReady, qaResult, triaged, withBaseline, type RunState } from "./run";

/** PRD 12.4 "Bahasa awam di seluruh halaman": six plain steps and a status line with no agent or gate names. */
const T = 1_800_000_000_000, M = { cost: 0.5, ms: 1000 };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const base = (t = LIGHT) => newRun({ id: 1, ...t, requester: "rina", at: T });
const light = triaged(intakeDone(base(), T), T);
const full = triaged(intakeDone(base(FULL), T), T);
const atG1 = withBaseline(planReady(full, T, M), "a".repeat(64));
const atCi = buildReady(light, T, M);
const states = (r: RunState) => plainSteps(r).map((s) => s.state);

describe("plainSteps (the six-step plain stepper)", () => {
  it("has the six steps of PRD 12.5 in order", () => {
    expect(PLAIN_STEPS).toEqual(["request", "plan", "planApproval", "build", "finalApproval", "added"]);
    expect(plainSteps(base()).map((s) => s.key)).toEqual([...PLAIN_STEPS]);
  });
  it("a new request is on its first step", () => {
    expect(states(base())).toEqual(["current", "todo", "todo", "todo", "todo", "todo"]);
  });
  it("plan approval on the full path; building, checks and review all sit under Build and check", () => {
    expect(states(atG1)).toEqual(["done", "done", "current", "todo", "todo", "todo"]);
    expect(states(atCi)).toEqual(["done", "skipped", "skipped", "current", "todo", "todo"]);
    expect(states(qaResult(ciResult(atCi, true, T, 1), "PASS", T, M))).toEqual(["done", "skipped", "skipped", "done", "current", "todo"]);
  });
  it("the light path shows Plan and Plan approval as skipped", () => {
    expect(states({ ...light, stage: "building" })).toEqual(["done", "skipped", "skipped", "current", "todo", "todo"]);
  });
  it("a question waits where the run will resume; a paused run marks the step it waits on; a rejected or killed run ended there", () => {
    expect(states({ ...full, stage: "needsInput", resume: "planning" })).toEqual(["done", "current", "todo", "todo", "todo", "todo"]);
    expect(states({ ...light, stage: "parked", from: "building" })).toEqual(["done", "skipped", "skipped", "stopped", "todo", "todo"]);
    expect(states({ ...light, stage: "rejected", from: "verified" })).toEqual(["done", "skipped", "skipped", "done", "ended", "todo"]);
    expect(states({ ...full, stage: "killed", from: "planning" })).toEqual(["done", "ended", "todo", "todo", "todo", "todo"]);
  });
  it("a run added to the app has every step done (not stuck on the first)", () => {
    expect(states({ ...light, stage: "merged" })).toEqual(["done", "skipped", "skipped", "done", "done", "done"]);
  });
});

describe("plainLine (the status sentence, as a code the page words)", () => {
  it("names no agent and no gate", () => {
    expect(plainLine(base())).toEqual({ kind: "sorting" });
    expect(plainLine({ ...full, stage: "planning" })).toEqual({ kind: "planning", rewriting: false });
    expect(plainLine({ ...full, stage: "planning", replanning: true })).toEqual({ kind: "planning", rewriting: true });
    expect(plainLine(atG1)).toEqual({ kind: "wait", act: "planApproval" });
    expect(plainLine({ ...full, stage: "needsInput", resume: "planning" })).toEqual({ kind: "wait", act: "answer" });
    expect(plainLine({ ...light, stage: "verified" })).toEqual({ kind: "wait", act: "finalApproval" });
    expect(plainLine({ ...light, stage: "ci" })).toEqual({ kind: "checks" });
    expect(plainLine({ ...light, stage: "qa" })).toEqual({ kind: "review" });
    expect(plainLine({ ...light, stage: "killed", from: "building" })).toEqual({ kind: "stopped" });
  });
  it("building says how many fix attempts of the limit", () => {
    expect(plainLine({ ...light, stage: "building" })).toEqual({ kind: "building" });
    expect(plainLine({ ...light, stage: "building", reworks: 1 })).toEqual({ kind: "fixing", attempt: 1, of: 2 });
  });
  it("added to the app carries when; rejected carries at which approval; closed is its own", () => {
    const merged = { ...light, stage: "merged" as const, log: [...light.log, { actor: "Orchestrator" as const, title: "Merged", text: "", at: T + 5 }] };
    expect(plainLine(merged)).toEqual({ kind: "added", at: T + 5 });
    expect(plainLine({ ...light, stage: "rejected", from: "verified" })).toEqual({ kind: "rejected", at: "finalApproval" });
    expect(plainLine({ ...full, stage: "rejected", from: "g1" })).toEqual({ kind: "rejected", at: "planApproval" });
    expect(plainLine({ ...light, stage: "rejected", from: "verified", closed: true })).toEqual({ kind: "closed" });
  });
  it("paused carries its cause and who it waits on", () => {
    expect(plainLine({ ...light, stage: "parked", from: "building", parkCause: "budget" })).toEqual({ kind: "paused", cause: "budget" });
    expect(plainLine({ ...light, stage: "parked", from: "building", parkCause: null })).toEqual({ kind: "paused", cause: null });
  });
});

describe("plainSize (size and extra care, PRD 0.37 Requests tab)", () => {
  const care = (rule: string) => plainSize({ ...full, triage: { path: "full", risk: "High", rule } });
  it("no size before triage; small or larger change after", () => {
    expect(plainSize(base())).toEqual({ size: null, care: null });
    expect(plainSize(light)).toEqual({ size: "small", care: null });
    expect(plainSize(full)).toEqual({ size: "larger", care: null });
  });
  it("high risk names what it touches: the rubric's category, or the high-risk path the change touched", () => {
    expect(care('High-risk category payments: mentions "invoice". High risk always takes the full path.')).toEqual({ size: "larger", care: { category: "payments" } });
    expect(care('High-risk category personal data: mentions "nik". High risk always takes the full path.').care).toEqual({ category: "personalData" });
    expect(care("The diff touches the high-risk path migrations (db/migrations/1.sql).").care).toEqual({ path: "migrations" });
  });
  it("high risk with a rule it can't read still needs extra care, without a reason", () => {
    expect(care("Something else.").care).toEqual({});
  });
});
