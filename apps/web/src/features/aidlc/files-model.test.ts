import { describe, expect, it } from "vitest";
import { makeEvent, type RunEvent } from "@starterkit/shared/aidlc/events";
import { filesOf } from "./files-model";

let seq = 0;
const ev = (p: Partial<RunEvent> & Pick<RunEvent, "actor" | "kind" | "title">): RunEvent =>
  makeEvent({ run: 1, seq: ++seq, at: 1_000 * seq, text: "", policyVersion: "p", ...p });
const SHA = "a".repeat(64);
const EVIDENCE = { ci: { green: true, round: 2 }, qa: { verdict: "PASS" as const, criteria: [{ criterion: "CSV downloads", met: true, evidence: "test" }] }, lockedUnchanged: true,
  configUnchanged: true, safety: { killSwitchOff: true, security: "passed" as const }, files: [{ path: "src/report.ts", added: 18, removed: 2 }], risk: "Low" as const };

function story(): RunEvent[] {
  seq = 0;
  return [
    ev({ actor: "Planner", kind: "edit", title: "Edit", file: ".aidlc/runs/1/goal-baseline.md", doc: "# Goal\nv1" }),
    ev({ actor: "Planner", kind: "edit", title: "Edit", file: ".aidlc/runs/1/goal-baseline.md", doc: "# Goal\nv2" }),
    ev({ actor: "Planner", kind: "edit", title: "Edit", file: ".aidlc/runs/1/spec.md", doc: "# Spec" }),
    ev({ actor: "Planner", kind: "edit", title: "Edit", file: "tests/acceptance/export.test.ts" }),
    ev({ actor: "Planner", kind: "edit", title: "Edit", file: "tests/acceptance/columns.test.ts" }),
    ev({ actor: "Owner", kind: "decision", title: "G1 approved", person: "u-owen", version: SHA }),
    ev({ actor: "Builder", kind: "edit", title: "Edit", file: "src/report.ts", patch: "@@ -1 +1 @@\n-a\n+b" }),
    ev({ actor: "CI", kind: "command", title: "CI failed (1/2)", command: "bun test", exit: 1 }),
    ev({ actor: "CI", kind: "command", title: "CI green", command: "bun test", exit: 0 }),
    ev({ actor: "QA", kind: "step", title: "QA verdict: PASS", criteria: [{ criterion: "CSV downloads", met: true, evidence: "test" }] }),
    ev({ actor: "Orchestrator", kind: "step", title: "Verified PR: waiting for G2", evidence: EVIDENCE }),
  ];
}

/** The run as the page has it: its own log holds every result, whatever part of the events is here. */
const RUN = { text: "x", requester: "u-rina", log: [] as RunEvent[] };
const f0 = (e: RunEvent[], log = e) => filesOf({ ...RUN, log }, e);
describe("what changed: the same files as the Stepper counts", () => {
  const edit = (file: string) => ev({ actor: "Builder", kind: "edit", title: "Edit", file });
  it("the evidence's files with their lines; without it, or once the code changed after it, the logged edits without lines", () => {
    expect(f0(story()).items.changed).toMatchObject({ added: 18, removed: 2 });
    seq = 0;
    const edits = [edit("src/a.ts"), edit("src/b.ts"), edit("src/a.ts"), edit(".aidlc/runs/1/departures.md")];
    expect(f0(edits).items.changed).toMatchObject({ added: null, removed: null, changes: [{ path: "src/a.ts", added: null }, { path: "src/b.ts", added: null }] });
    const later = [...story(), edit("src/new.ts")];
    expect(f0(later).items.changed.changes.map((c) => [c.path, c.added])).toEqual([["src/report.ts", null], ["src/new.ts", null]]);
  });
  it("a change set aside for the full path is no longer what changed", () => {
    seq = 0;
    expect(f0([edit("src/a.ts"), ev({ actor: "Orchestrator", kind: "step", title: "Rerouted to the full path" })]).items.changed.changes).toEqual([]);
  });
});
describe("Files tab model (PRD 0.95, Q18)", () => {
  it("three groups in the order of the work: the request, the plan, the proof", () => {
    const f = filesOf({ text: "Admins download the report.", requester: "u-rina", log: [] }, story());
    expect(f.groups.map((g) => [g.key, g.items.map((i) => i.key)])).toEqual([
      ["request", ["request"]], ["plan", ["goal", "spec", "plan", "tests"]], ["proof", ["checks", "changed", "review", "pack"]],
    ]);
  });
  it("a document is its latest text with its version number; one not written yet has no text", () => {
    const f = f0(story());
    const goal = f.items.goal;
    expect([goal.text, goal.version, goal.file]).toEqual(["# Goal\nv2", 2, "goal-baseline.md"]);
    expect(f.items.plan.text).toBeNull();
  });
  it("the plan group names who approved it, from the G1 event", () => {
    expect(f0(story()).approved).toEqual({ person: "u-owen", at: 6_000 });
    expect(f0(story().slice(0, 5)).approved).toBeNull();
  });
  it("tests written before the code: the System Analyst's files outside its run folder, locked once G1 approved", () => {
    const tests = f0(story()).items.tests;
    expect([tests.files, tests.mark]).toEqual([["tests/acceptance/export.test.ts", "tests/acceptance/columns.test.ts"], "locked"]);
  });
  it("the proof: CI rounds and the last result, what changed with its patches, the review's criteria, the pack's checks", () => {
    const f = f0(story());
    expect(f.items.checks).toMatchObject({ mark: "passed", rounds: [{ command: "bun test", exit: 1 }, { command: "bun test", exit: 0 }] });
    expect(f.items.changed).toMatchObject({ mark: "lines", changes: [{ path: "src/report.ts", added: 18, removed: 2, patch: "@@ -1 +1 @@\n-a\n+b" }] });
    expect(f.items.review).toMatchObject({ mark: "passed", criteria: [{ criterion: "CSV downloads", met: true }] });
    expect(f.items.pack).toMatchObject({ mark: "checks", passed: 5, of: 5 });
    expect(f.items.pack.checks.map(([k]) => k)).toEqual(["ci", "qaAllMet", "safety", "lockedUnchanged", "configUnchanged"]);
  });
  it("a check that did not run stays one of the five, marked not run, never counted as passed", () => {
    const f = f0(story().map((e) => (e.evidence ? { ...e, evidence: { ...e.evidence, ci: null } } : e)));
    expect(f.items.pack).toMatchObject({ mark: "checks", passed: 4, of: 5 });
    expect(f.items.pack.checks[0]).toEqual(["ci", null]);
  });
  it("before any proof: nothing to mark, nothing to read (each item shows its empty state)", () => {
    const f = f0(story().slice(0, 3));
    expect([f.items.checks.mark, f.items.changed.changes, f.items.review.mark, f.items.pack.mark, f.items.tests.files]).toEqual([null, [], null, null, []]);
  });
});
