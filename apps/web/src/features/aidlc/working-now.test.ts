import { describe, expect, it } from "vitest";
import { newRun, type RunState } from "@starterkit/shared/aidlc/run";
import { handoff } from "./working-now";

// See the work (PRD 12.11 "Serah terima dan kurasi"): the handoff.
const base = newRun({ id: 5, title: "Export invoices", text: "Users export invoices as CSV.", requester: "Owner", at: 0 });
const at = (stage: RunState["stage"], turn?: RunState["turn"]): RunState => ({ ...base, stage, ...(turn ? { turn } : {}) });

describe("handoff: the watched agent's turn ended", () => {
  it("to the next agent: from, to; with a view the sheet follows after the countdown", () => {
    expect(handoff(at("building", "TestAutomation"), at("building"), "TestAutomation")).toEqual({ kind: "next", from: "TestAutomation", to: "Builder", follow: true });
    // The QA Engineer has a view (QA Evaluator), so the sheet follows the work there.
    expect(handoff(at("building"), at("qa"), "Builder")).toEqual({ kind: "next", from: "Builder", to: "QA", follow: true });
  });
  it("to a person: the sheet stays and says who decides", () => {
    expect(handoff(at("planning"), at("g1"), "Planner")).toEqual({ kind: "wait", from: "Planner", gate: "g1" });
    expect(handoff(at("ci"), at("verified"), "Builder")).toBeNull();
    expect(handoff(at("qa"), at("verified"), "QA")).toEqual({ kind: "wait", from: "QA", gate: "g2" });
  });
  it("nothing while the watched agent still works, before anything is known, or when the run ended", () => {
    expect(handoff(at("building"), at("building"), "Builder")).toBeNull();
    expect(handoff(null, at("qa"), "Builder")).toBeNull();
    expect(handoff(at("building"), at("killed"), "Builder")).toBeNull();
  });
});
