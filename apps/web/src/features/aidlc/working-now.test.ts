import { describe, expect, it } from "vitest";
import { newRun, type RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcRequestRowDto } from "@starterkit/shared/contracts/aidlc";
import { handoff, workingNow } from "./working-now";

// See the work (PRD 12.11 "Working now, serah terima, dan kurasi"): who works now across requests, and the handoff.
const base = newRun({ id: 5, title: "Export invoices", text: "Users export invoices as CSV.", requester: "Owner", at: 0 });
const at = (stage: RunState["stage"], turn?: RunState["turn"]): RunState => ({ ...base, stage, ...(turn ? { turn } : {}) });
const row = (id: string, run: RunState, title = "Export invoices"): AidlcRequestRowDto =>
  ({ id, number: 3, title, projectName: "Billing", spaceId: "s", projectId: "p", run }) as unknown as AidlcRequestRowDto;

describe("workingNow: one item per request, the agent whose turn it is", () => {
  it("lists the agent at work in each running request; a stage with no agent at work (a gate) is left out", () => {
    const items = workingNow([row("a", at("building")), row("b", at("building", "TestAutomation"), "Fix the date"), row("c", at("planning")), row("d", at("g1"))]);
    expect(items).toEqual([
      { runId: "a", number: 3, title: "Export invoices", projectName: "Billing", actor: "Builder" },
      { runId: "b", number: 3, title: "Fix the date", projectName: "Billing", actor: "TestAutomation" },
      { runId: "c", number: 3, title: "Export invoices", projectName: "Billing", actor: "Planner" },
    ]);
  });
});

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
