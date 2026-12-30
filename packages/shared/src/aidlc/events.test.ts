import { describe, expect, it } from "vitest";
import { ARTIFACTS, EVENT_SCHEMA_VERSION, lastRunOf, parseEvent, runDir, toEvents } from "./events";
import { intakeDone, newRun } from "./run";

const T = 1_800_000_000_000;

describe("aidlc event log (events.jsonl)", () => {
  it("turns a run's log into numbered, versioned events with the run's policy version", () => {
    const r = intakeDone(newRun({ id: 7, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T);
    const evs = toEvents(r);
    expect(evs).toHaveLength(r.log.length);
    expect(evs.map((e) => e.seq)).toEqual(r.log.map((_, i) => i + 1));
    expect(evs[0]).toMatchObject({ v: EVENT_SCHEMA_VERSION, run: 7, actor: "Owner", person: "Rina", policyVersion: r.policyVersion });
  });
  it("reads back a line it wrote, and refuses another version or a missing actor", () => {
    const r = newRun({ id: 7, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T });
    const e = toEvents(r)[0]!;
    expect(parseEvent(JSON.parse(JSON.stringify(e)))).toEqual(e);
    expect(parseEvent({ ...e, v: 999 })).toBeNull();
    expect(parseEvent({ ...e, actor: "Robot" })).toBeNull();
    expect(parseEvent("x")).toBeNull();
  });
  it("keeps a Builder's file edit and command on the event", () => {
    const line = { v: EVENT_SCHEMA_VERSION, run: 1, seq: 3, at: T, actor: "Builder", source: "agent", basis: "evidence", kind: "command", title: "Ran tests", text: "", policyVersion: "p", command: "bun test", exit: 1 };
    expect(parseEvent(line)).toMatchObject({ kind: "command", command: "bun test", exit: 1 });
  });
  it("v4 (PRD 0.59): an edit carries its patch; a v3 line still parses, and a pre-v4 line with a patch is refused", () => {
    const edit = { run: 1, seq: 4, at: T, actor: "Builder", source: "agent", basis: "evidence", kind: "edit", title: "Edited src/a.ts", text: "", policyVersion: "p", file: "src/a.ts" };
    expect(EVENT_SCHEMA_VERSION).toBe(4);
    expect(parseEvent({ ...edit, v: 4, patch: "@@ -1 +1 @@\n-a\n+b" })).toMatchObject({ v: 4, file: "src/a.ts", patch: "@@ -1 +1 @@\n-a\n+b" });
    expect(parseEvent({ ...edit, v: 3 })).toMatchObject({ v: 4, file: "src/a.ts" });
    expect(parseEvent({ ...edit, v: 3 })!.patch).toBeUndefined();
    expect(parseEvent({ ...edit, v: 3, patch: "x" })).toBeNull();
    expect(parseEvent({ ...edit, v: 4, patch: 7 })).toBeNull();
  });
  it("names the per-run artifact files of PRD 5.3 under .aidlc/runs/<id>/", () => {
    expect(runDir(12)).toBe(".aidlc/runs/12/");
    expect(Object.values(ARTIFACTS)).toEqual(expect.arrayContaining(["request.md", "goal-baseline.md", "spec.md", "plan.md", "tasks.md", "qa-verdict.json", "evidence.md", "events.jsonl"]));
  });
});

describe("run numbers a repository brings along", () => {
  it("the highest plain number of up to six digits counts, 0 for none", () => {
    expect(lastRunOf("1\n2\r\n10\n")).toBe(10);
    expect(lastRunOf("4\n007\n1234567\n-9\n1e3\nnotes\n")).toBe(4);
    expect(lastRunOf("")).toBe(0);
  });
});
