import { describe, expect, it } from "vitest";
import { newRun, type RunState } from "@starterkit/shared/aidlc/run";
import { nextDecision, runMode, decisionBody, deskActor, gateOf, overCap, pendingKey, personName, workActor, runTab } from "./run-page";

const base = newRun({ id: 5, title: "Fix the date format", text: "Steps to reproduce: 1.", requester: "Owner", at: 0 });
const at = (r: Partial<RunState>): RunState => ({ ...base, ...r }) as RunState;

describe("run page: the run's cost against its cap (PRD 0.64, a warning only)", () => {
  it("over only past the cap, and never without one", () => {
    expect(overCap(1.4, 1)).toBe(true);
    expect(overCap(1, 1)).toBe(false);
    expect(overCap(0.2, 1)).toBe(false);
    expect(overCap(3, 0)).toBe(false);
  });
});

describe("run page: which decision the run waits on", () => {
  it("G1 at g1, G2 when verified, a question when input is needed, the parked choice when parked, else none", () => {
    expect(gateOf(at({ stage: "g1" }))).toBe("g1");
    expect(gateOf(at({ stage: "verified" }))).toBe("g2");
    // Real runs 1 and 2: a run parked with its approved merge still pending waits on a person; the card must show.
    expect(gateOf(at({ stage: "parked", parkCause: "liveOff", applying: { kind: "merge", sha: "a".repeat(40), by: "u" } }))).toBe("parked");
    expect(gateOf(at({ stage: "verified", applying: { kind: "merge", sha: "a".repeat(40), by: "u" } }))).toBeNull();
    expect(gateOf(at({ stage: "needsInput" }))).toBe("answer");
    expect(gateOf(at({ stage: "parked" }))).toBe("parked");
    expect(gateOf(at({ stage: "building" }))).toBeNull();
  });
  it("no decision while an earlier decision's git step is still being applied", () => {
    expect(gateOf(at({ stage: "verified", applying: { kind: "merge", sha: "abc", by: "u1" } }))).toBeNull();
  });
});

describe("run page: the decision sent to the API", () => {
  it("G1 is bound to the plan version and G2 to the reviewed commit; without them nothing is sent", () => {
    expect(decisionBody(at({ stage: "g1", baselineVersion: "v1" }), "g1", "approve", "")).toEqual({ gate: "g1", choice: "approve", reason: "", version: "v1" });
    expect(decisionBody(at({ stage: "verified", reviewSha: "abc" }), "g2", "rework", "Dates still wrong")).toEqual({ gate: "g2", choice: "rework", reason: "Dates still wrong", sha: "abc" });
    expect(decisionBody(at({ stage: "g1", baselineVersion: null }), "g1", "approve", "")).toBeNull();
    expect(decisionBody(at({ stage: "verified", reviewSha: null }), "g2", "approve", "")).toBeNull();
  });
  it("an answer carries the text; a parked run its way and note", () => {
    expect(decisionBody(base, "answer", "answer", "Use day first")).toEqual({ gate: "answer", answer: "Use day first" });
    expect(decisionBody(base, "parked", "replan", "")).toEqual({ gate: "parked", choice: "replan", reason: "" });
  });
  it("the pressed option shows pending: a question's option by its text, a typed answer as answer, else the choice", () => {
    const q = at({ question: { text: "Which format?", options: ["Day first", "Month first"] } as RunState["question"] });
    expect(pendingKey(q, "answer", "answer", "Day first")).toBe("Day first");
    expect(pendingKey(q, "answer", "answer", "Something else")).toBe("answer");
    expect(pendingKey(q, "g2", "approve", "")).toBe("approve");
  });
});

describe("run page: activity", () => {
  it("a desk opens the activity of whoever works there; an unknown desk opens nothing", () => {
    expect(deskActor("builder")).toBe("Builder");
    // See the work (PRD 12.11): only the agents with a coding view open it from the URL; anything else is no view.
    expect(workActor("Builder")).toBe("Builder");
    expect(workActor("TestAutomation")).toBe("TestAutomation");
    expect(workActor("CI")).toBe("CI"); // the full terminal (PRD 12.11)
    expect(workActor("QA")).toBe("QA"); // the goals and their evidence (QA Evaluator)
    expect(workActor("Owner")).toBeNull();
    expect(workActor("<script>")).toBeNull();
    expect(workActor(null)).toBeNull();
    expect(deskActor("verified")).toBe("Orchestrator");
    expect(deskActor("nowhere")).toBeNull();
  });
  it("a stored user id is never shown as a person's name", () => {
    expect(personName("01a28217-1014-76f4-b0ab-8b22c8d982d9")).toBeUndefined();
    expect(personName("Rina Saputri")).toBe("Rina Saputri");
    expect(personName(undefined)).toBeUndefined();
  });
});

describe("Q5: the run's mode beside its title (PRD 12.4, less text)", () => {
  it("practice data reads Practice, a recorded run Recorded, a real run Live", () => {
    expect(runMode("simulation")).toBe("practice");
    expect(runMode("recorded")).toBe("recorded");
    expect(runMode("live")).toBe("live");
  });
});

describe("runTab (Q18): Flow, Activity, Files in the URL", () => {
  it("reads ?tab=, Flow by default and for anything unknown", () => {
    const at = (q: string) => runTab(new URLSearchParams(q));
    expect([at(""), at("tab=activity"), at("tab=files"), at("tab=flow"), at("tab=nope")]).toEqual(["flow", "activity", "files", "flow", "flow"]);
  });
  it("a link from before the tabs that filters Activity by an agent (?actor=) opens Activity", () => {
    expect(runTab(new URLSearchParams("actor=Builder"))).toBe("activity");
    expect(runTab(new URLSearchParams("actor=Builder&tab=files"))).toBe("files");
  });
});

describe("Q21: the next decision waiting for the viewer (PRD 12.4, G2: an Approver deciding one after another)", () => {
  const row = (runId: string, title: string) => ({ runId, title });
  it("the first one waiting that is not this run, as the list's order (soonest due first) gives it", () => {
    expect(nextDecision([row("a", "Fix the date"), row("b", "Export CSV")], "a")).toEqual({ href: "/aidlc/requests/b#decision", title: "Export CSV" });
    expect(nextDecision([row("b", "Export CSV"), row("a", "Fix the date")], "a")).toEqual({ href: "/aidlc/requests/b#decision", title: "Export CSV" });
  });
  it("none when nothing else waits, or the list is not read", () => {
    expect(nextDecision([row("a", "Fix the date")], "a")).toBeNull();
    expect(nextDecision([], "a")).toBeNull();
    expect(nextDecision(undefined, "a")).toBeNull();
  });
  it("the id is encoded in the address", () => {
    expect(nextDecision([row("x/y", "Odd")], "a")?.href).toBe("/aidlc/requests/x%2Fy#decision");
  });
});
