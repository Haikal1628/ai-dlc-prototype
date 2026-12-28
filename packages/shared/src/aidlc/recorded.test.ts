import { describe, expect, it } from "vitest";
import { EVENT_SCHEMA_VERSION, toEvents } from "./events";
import { assigned, buildReady, ciResult, decideG2, decideParked, intakeDone, newRun, qaResult, triaged, waitingOn, withReviewSha, type RunState } from "./run";
import { checkSequence } from "./store";
import { importLog } from "./recorded";

/**
 * Importing an engine run log (plan WB, design ruling on WB 4c): the event log is the source of truth, so the record is
 * derived from it; every line is checked with parseEvent and the sequence, refused with its line number.
 */
const T = 1_800_000_000_000;
const M = { cost: 0.25, ms: 1000 };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const verified = (): RunState => {
  const r = qaResult(ciResult(buildReady(triaged(intakeDone(newRun({ id: 4, ...LIGHT, requester: "Rina", at: T }), T), T), T, M), true, T, 500), "PASS", T, M);
  return withReviewSha(r, "c".repeat(40));
};
const lines = (r: RunState) => JSON.parse(JSON.stringify(toEvents(r))) as Record<string, unknown>[];
const ok = (x: ReturnType<typeof importLog>) => { if ("problem" in x) throw new Error(x.problem); return x; };

describe("importLog", () => {
  it("a merged run: renumbered to the project's number, its stage, requester, cost and log kept; the record matches its events", () => {
    const merged = decideG2(verified(), { person: "Dimas", role: "Approver" }, "approve", "ok", T)!;
    const done = { ...merged, stage: "merged" as const, log: [...merged.log, { actor: "Orchestrator" as const, title: "Merged", text: "Merged into main as ccccccc.", at: T }] };
    const out = ok(importLog(lines(done), { id: 9, title: LIGHT.title, sha256: "e".repeat(64) }));
    expect(out.record.run).toMatchObject({ id: 9, title: LIGHT.title, requester: "Rina", stage: "merged" });
    expect(out.record.recorded).toEqual({ fromRun: 4, sha256: "e".repeat(64), stage: "merged", reason: null });
    expect(out.events.every((e) => e.run === 9)).toBe(true);
    expect(out.record.run.log).toHaveLength(out.events.length);
    expect(out.record).toMatchObject({ seq: out.events.length, logged: out.events.length });
    expect(() => checkSequence(out.record, out.events, 1)).not.toThrow();
    expect(out.record.run.log.reduce((s, e) => s + (e.cost ?? 0), 0)).toBeCloseTo(0.5);
  });

  it("waiting and stopped stages come from their markers; a decision after the last marker leaves the stage unknown, with why", () => {
    expect(ok(importLog(lines(verified()), { id: 1, title: "t", sha256: "e".repeat(64) })).record.recorded!.stage).toBe("verified");
    const p = qaResult(ciResult(buildReady(triaged(intakeDone(newRun({ id: 4, ...LIGHT, requester: "Rina", at: T }), T), T), T, M), true, T, 500), "INCONCLUSIVE", T, M);
    expect(p.stage).toBe("parked");
    expect(ok(importLog(lines(p), { id: 1, title: "t", sha256: "e".repeat(64) })).record.recorded!.stage).toBe("parked");
    const resumed = decideParked(p, { person: "Ana", role: waitingOn(p)! }, "resume", "go on", T)!;
    const out = ok(importLog(lines(resumed), { id: 1, title: "t", sha256: "e".repeat(64) }));
    expect(out.record.recorded).toMatchObject({ stage: null, reason: expect.stringMatching(/^The log ends after "Run resumed"/) });
  });

  it("the run's agent list is kept, so its conditional agents stay on it", () => {
    const full = triaged(intakeDone(newRun({ id: 4, title: "Add a date filter", text: "New filter", requester: "Rina", at: T, roles: ["Architect", "Designer", "Security"] }), T), T);
    const listed = full.log.findLast((e) => e.roster)!.roster!;
    expect(assigned(full, "Architect")).toBe(true);
    expect(ok(importLog(lines(full), { id: 1, title: "t", sha256: "e".repeat(64) })).record.run.log.findLast((e) => e.roster)?.roster).toEqual(listed);
  });

  it("refuses with the line number: a line that is not an event, a gap in seq, another run's line, an empty log", () => {
    const l = lines(verified());
    expect(importLog([...l.slice(0, 2), { nope: true }, ...l.slice(3)], { id: 1, title: "t", sha256: "e".repeat(64) })).toEqual({ problem: "Line 3 is not a run event of schema v1 or v2." });
    expect(importLog([l[0]!, l[2]!], { id: 1, title: "t", sha256: "e".repeat(64) })).toEqual({ problem: "Line 2 has seq 3; the log must count up from 1 without a gap (expected 2)." });
    expect(importLog([l[0]!, { ...l[1]!, run: 5 }], { id: 1, title: "t", sha256: "e".repeat(64) })).toEqual({ problem: "Line 2 belongs to run 5, not run 4: import one run's log at a time." });
    expect(importLog([], { id: 1, title: "t", sha256: "e".repeat(64) })).toEqual({ problem: "The log holds no events." });
  });

  it("a schema v1 line (E3) is read and stored as the current version", () => {
    const l = lines(verified()).map((e) => { const { source: _s, basis: _b, roster: _r, ...rest } = e; return { ...rest, v: 1 }; });
    const out = ok(importLog(l, { id: 1, title: "t", sha256: "e".repeat(64) }));
    expect(out.events.every((e) => e.v === EVENT_SCHEMA_VERSION)).toBe(true);
  });
});
