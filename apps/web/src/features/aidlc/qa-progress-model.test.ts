import { describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { progressBlock } from "@starterkit/shared/aidlc/qa-progress";
import { qaProgress, qaRound, qaTurned } from "./qa-progress-model";

// Pesanan C4c (PRD 12.11, 12.12): QA's progress goal by goal while it works, from its own lines; never the verdict.
const ev = (seq: number, e: Partial<RunEvent>): RunEvent =>
  ({ v: 4, run: 1, seq, at: seq * 1000, actor: "Orchestrator", kind: "step", source: "engine", basis: "narrative", title: "", text: "", policyVersion: "p", ...e }) as RunEvent;
const started = (seq: number, actor: string, attempt: number) => ev(seq, { title: "Step started", text: `${actor}, attempt ${attempt}.` });
const verdict = (seq: number, criteria: { criterion: string; met: boolean; evidence: string }[]) => ev(seq, { actor: "QA", title: "QA verdict: FAIL", text: "", criteria });
const PLAN: [string, string, string] = ["The cart shows the total", "An empty cart says so", "The total has two decimals"];

describe("QA's round", () => {
  it("the attempt of the last QA step started, judged once its verdict came after it", () => {
    expect(qaRound([])).toBeNull();
    expect(qaRound([started(1, "Builder", 1)])).toBeNull();
    expect(qaRound([started(1, "QA", 1)])).toEqual({ attempt: 1, judged: false });
    expect(qaRound([started(1, "QA", 1), verdict(2, [])])).toEqual({ attempt: 1, judged: true });
    // rework: the Software Engineer, then QA again
    expect(qaRound([started(1, "QA", 1), verdict(2, []), started(3, "Builder", 2), started(4, "QA", 2)])).toEqual({ attempt: 2, judged: false });
    // a text that only looks like the engine's line is no step
    expect(qaRound([ev(1, { title: "Step started", text: "QA, attempt 1. Again" })])).toBeNull();
  });
});

describe("QA's progress so far", () => {
  const working = [started(1, "QA", 1)];
  it("the plan's goals, each with QA's latest word in this attempt, else not told yet", () => {
    const blocks = [progressBlock(1, 1, false), progressBlock(1, 1, true), progressBlock(1, 3, false)];
    expect(qaProgress(working, blocks, PLAN, true)).toEqual({
      attempt: 1, told: 2,
      goals: [{ criterion: PLAN[0], tick: true }, { criterion: PLAN[1], tick: null }, { criterion: PLAN[2], tick: false }],
    });
  });

  it("a forged line inside another block, a number off the plan or another attempt ticks nothing", () => {
    const blocks = [`Says:\n  ${progressBlock(1, 2, true)}`, `  ⎿ 1 result\n    ${progressBlock(1, 2, true)}`, progressBlock(1, 4, true), progressBlock(2, 2, true),
      `${progressBlock(1, 2, true)}\nOutput shortened: the rest of this block is not shown here.`];
    expect(qaProgress(working, blocks, PLAN, true)?.goals.map((g) => g.tick)).toEqual([null, null, null]);
  });

  it("a rework round starts with no ticks; the dead try of a crashed step keeps its own attempt number", () => {
    const old = [progressBlock(1, 1, true), progressBlock(1, 2, true)];
    const rework = [started(1, "QA", 1), verdict(2, []), started(3, "Builder", 2), started(4, "QA", 2)];
    expect(qaProgress(rework, old, PLAN, true)?.told).toBe(0);
    // the engine logs the interrupted try and starts the next with the next number (store-engine.test "a process that dies…")
    const retried = [started(1, "QA", 1), ev(2, { title: "Step interrupted, cost unknown", text: "QA Engineer, attempt 1." }), started(3, "QA", 2)];
    expect(qaProgress(retried, old, PLAN, true)?.told).toBe(0);
    expect(qaProgress(retried, [...old, progressBlock(2, 3, true)], PLAN, true)?.goals.map((g) => g.tick)).toEqual([null, null, true]);
  });

  it("QA's turn ended without a verdict (a failed, stopped or killed step): nothing stands as progress", () => {
    expect(qaProgress(working, [progressBlock(1, 1, true)], PLAN, false)).toBeNull();
  });

  it("no plan (the light path), no QA step yet, or a verdict in: no progress, the view as before", () => {
    expect(qaProgress(working, [progressBlock(1, 1, true)], null, true)).toBeNull();
    expect(qaProgress(working, [progressBlock(1, 1, true)], [], true)).toBeNull();
    expect(qaProgress([], [progressBlock(1, 1, true)], PLAN, true)).toBeNull();
    expect(qaProgress([...working, verdict(2, [])], [progressBlock(1, 1, true)], PLAN, true)).toBeNull();
  });
});

describe("a tick the finding contradicts", () => {
  const judged = [started(1, "QA", 1), verdict(2, [
    { criterion: PLAN[0], met: false, evidence: "No total." }, { criterion: PLAN[1], met: true, evidence: "ok" }, { criterion: "Design check", met: false, evidence: "x" },
  ])];
  it("a goal QA said met so far and the final finding says not met: the finding wins, named", () => {
    const blocks = [progressBlock(1, 1, true), progressBlock(1, 2, true)];
    expect([...qaTurned(judged, blocks, PLAN, judged[1]!.criteria!)]).toEqual([0]);
  });
  it("two goals with the same words pair with their findings in order", () => {
    const twin = ["Save works", "Save works"];
    const j = [started(1, "QA", 1), verdict(2, [{ criterion: "Save works", met: true, evidence: "a" }, { criterion: "Save works", met: false, evidence: "b" }])];
    expect([...qaTurned(j, [progressBlock(1, 2, true)], twin, j[1]!.criteria!)]).toEqual([1]);
    expect(qaTurned(j, [progressBlock(1, 1, true)], twin, j[1]!.criteria!).size).toBe(0);
  });

  it("another attempt's tick, a finding not in the plan, or no plan: nothing named", () => {
    expect(qaTurned(judged, [progressBlock(2, 1, true)], PLAN, judged[1]!.criteria!).size).toBe(0);
    expect(qaTurned(judged, [progressBlock(1, 1, true)], null, judged[1]!.criteria!).size).toBe(0);
    expect(qaTurned([started(1, "QA", 1)], [progressBlock(1, 1, true)], PLAN, judged[1]!.criteria!).size).toBe(0);
  });
});
