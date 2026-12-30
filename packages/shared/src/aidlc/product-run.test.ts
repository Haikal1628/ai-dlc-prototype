import { describe, expect, it } from "vitest";
import { plainLine, plainSteps } from "./plain";
import type { ProductPiece } from "./product";
import { listRun } from "./lists";
import { recommend } from "./recommend";
import { lineCode, statusLine } from "./status";
import { PROPOSAL } from "./event-flows.test-util";
import { answerQuestion, blockCode, decideG1, decideParked, effectApplied, effectRefused, gateFailed, intakeDone, mergeConflicted, newRun, parkedWays, pathChangeProblem, productAsks, productDoing, productPiece, productReady, status, steps, stopRun, triaged, turnOf, waitingOn, type RunState, type Viewer } from "./run";

const T = 1_800_000_000_000, M = { cost: 0.5, ms: 1000 };
const OWNER: Viewer = { person: "Rina", role: "Owner" };
const start = (from: "idea" | "code" = "idea"): RunState => triaged(intakeDone(newRun({ id: 1, title: "Fix typo in the greeting label", text: "The greeting label has a typo.", requester: "Rina", at: T, product: from }), T), T);
const offered = () => productReady(productPiece(start(), "prd", T, M), PROPOSAL, "a".repeat(64), T);

describe("a run that writes the product's plan (PRD 19.2)", () => {
  it("is always planned, however small its words sound, and calls nobody who writes or checks code", () => {
    const r = start();
    expect([r.stage, r.triage?.path, r.triage?.risk]).toEqual(["planning", "full", "Low"]);
    expect(r.roster!.filter((x) => x.assigned).map((x) => x.agent)).toEqual(["Planner", "Architect", "Designer", "QA"]);
    expect(start("code").roster!.find((x) => x.agent === "QA")!.assigned).toBe(false);
  });
  it("says which piece is at work, and each piece's cost stays when the next one breaks", () => {
    const r = productDoing(productPiece(start(), "prd", T, M), "references", 0);
    expect(status(r)).toEqual({ kind: "working", label: "UI/UX Designer is finding references" });
    expect(r.log.at(-1)).toMatchObject({ actor: "Planner", title: "Product PRD ready", cost: 0.5 });
    const lost = productPiece(r, "references", T, null);
    expect([lost.costLowerBound, lost.log.at(-1)!.cost]).toEqual([true, undefined]);
  });
  it("one approval puts it in the project: no locked tests, code, checks, final approval or deploy", () => {
    const r = offered(), yes = decideG1(r, OWNER, "approve", "", T, "a".repeat(64))!;
    expect(steps(r).map((s) => `${s.key} ${s.state}`)).toEqual(["request done", "triage done", "planning done", "g1 current", "merge todo"]);
    expect(yes.applying).toEqual({ kind: "merge", sha: null, by: "Rina" });
    const done = effectApplied(yes, { kind: "merge", sha: "d".repeat(40) }, T);
    expect(done.stage).toBe("merged");
    expect(steps(done).every((s) => s.state === "done")).toBe(true);
    expect(decideG1(r, OWNER, "approve", "", T, "b".repeat(64))).toBeNull(); // another version than the one read
  });
  it("a change goes back with the person's whole words, kept for the agents", () => {
    const long = `Fewer screens. ${"x".repeat(300)}`, r = decideG1(offered(), OWNER, "change", long, T)!;
    expect(r.stage).toBe("planning");
    expect(r.product!.answers.at(-1)!.answer).toBe(long);
    expect(r.product!.result).toEqual(PROPOSAL); // the version they read, to work on
  });
  it("asks one blocking question after another, without an agent between them", () => {
    const q = (text: string) => ({ text, options: ["a", "b"], blocking: true });
    const one = productAsks(start(), [q("Who pays?"), q("Where?")], T);
    expect([one.stage, one.question!.text]).toEqual(["needsInput", "Who pays?"]);
    const two = answerQuestion(one, OWNER, "The buyer", T)!;
    expect([two.stage, two.question!.text]).toEqual(["needsInput", "Where?"]);
    const on = answerQuestion(two, OWNER, "b", T)!;
    expect(on.stage).toBe("planning");
    expect(on.product!.answers).toEqual([{ question: "Who pays?", answer: "The buyer" }, { question: "Where?", answer: "b" }]);
    expect(on.product!.asks).toBeUndefined();
  });
  it("an approval is given once: nothing is decided while its documents go in, and the words say what goes in", () => {
    const yes = decideG1(offered(), OWNER, "approve", "", T, "a".repeat(64))!;
    expect(blockCode(OWNER, yes, "g1")).toEqual({ code: "applying" });
    expect(decideG1(yes, OWNER, "reject", "No", T)).toBeNull();
    expect([lineCode(yes), plainLine(yes)]).toEqual([{ stage: "applying", effect: "merge", product: true }, { kind: "applying", effect: "merge", product: true }]);
    expect(statusLine(yes)).toContain("the plan's documents");
  });
  it("git that no longer holds what was read: the same version is asked again, and a note for the log is no wish", () => {
    const off = effectRefused(decideG1(offered(), OWNER, "approve", "", T, "a".repeat(64))!, "These files are not what was approved: src/x.ts.", T);
    const on = decideParked(off, { person: "Sari", role: waitingOn(off)! }, "resume", "Go on", T)!;
    expect([on.stage, on.product!.answers]).toEqual(["planning", []]);
  });
  it("a clash says what the next version writes anew, and nothing is suggested that the card does not offer", () => {
    const r = mergeConflicted(decideG1(offered(), OWNER, "approve", "", T)!, ["DESIGN.md", "docs/product/requests.json"], T);
    expect(r.log.at(-1)!.card!.cause).toContain("writes docs/product/requests.json anew");
    expect(recommend({ gate: "parked", run: r })).toBeNull();
  });
  it("a row of a list carries where the plan stands, never the plan itself", () => {
    expect(listRun(offered()).product).toEqual({ from: "idea", answers: [] });
    expect(listRun(productDoing(start(), "look", 2)).product!.doing).toEqual({ piece: "look", round: 2 });
  });
  it("whatever stops it, it goes on where it was and never to the code", () => {
    const parked = [gateFailed(start(), "The line went down.", T), mergeConflicted(decideG1(offered(), OWNER, "approve", "", T)!, ["DESIGN.md"], T)];
    for (const r of parked) {
      expect(parkedWays(r)).toEqual(["resume", "close"]);
      expect(decideParked(r, { person: "Sari", role: waitingOn(r)! }, "resume", "", T)!.stage).toBe("planning");
    }
    const moved = decideParked(parked[1]!, OWNER, "resume", "", T)!;
    expect(moved.applying).toEqual({ kind: "rebase" });
    expect(moved.product!.answers.at(-1)!.answer).toContain("DESIGN.md");
    const stopped = stopRun(start(), OWNER, "Wait.", T)!;
    expect(decideParked(stopped, OWNER, "resume", "", T)!.stage).toBe("planning");
    expect(pathChangeProblem(OWNER, start(), "light")).not.toBeNull();
  });
});

describe("what a person reads of a product plan while it is made", () => {
  const at = (piece: ProductPiece) => productDoing(start(), piece, 1);
  it("the agent at work, its sentence and the plain one follow the piece, QA's included", () => {
    expect([turnOf(at("references")), statusLine(at("references")), plainLine(at("references"))]).toEqual(["Designer", "The UI/UX Designer is finding references on the internet.", { kind: "planning", rewriting: false, product: "references" }]);
    expect([turnOf(at("look")), turnOf(at("guide")), turnOf(start())]).toEqual(["QA", "Architect", "Planner"]);
  });
  it("its plain steps have no building and one approval, and it ends as documents in the project", () => {
    expect(plainSteps(at("prd")).map((s) => [s.key, s.state])).toEqual([["request", "done"], ["plan", "current"], ["planApproval", "todo"], ["added", "todo"]]);
    const done = { ...start(), stage: "merged" as const };
    expect(plainSteps(done).every((s) => s.state === "done")).toBe(true);
    expect([statusLine(done), plainLine(done)]).toMatchObject(["The product plan is approved; its documents are in the project.", { kind: "added", product: true }]);
  });
});
