import { describe, expect, it } from "vitest";
import type { AidlcEventDto } from "@starterkit/shared/contracts/aidlc";
import { makeEvent, type EventInput } from "@starterkit/shared/aidlc/events";
import { getT } from "./i18n";
import { activityFilter, activityView, createSeenStore } from "./activity";

/** W2.1 Activity tab data (FR-UI-21, FR-UI-33): the event log, its filter, what is new, and the live coding view's data. */
const T = Date.UTC(2026, 11, 17, 2, 0);
let seq = 0;
const ev = (e: Partial<EventInput> & Pick<EventInput, "actor" | "kind" | "title">): AidlcEventDto => {
  const full = makeEvent({ run: 7, seq: ++seq, at: T + seq * 60_000, text: "", policyVersion: "sim-policy-1", ...e });
  return { seq: full.seq, at: new Date(full.at).toISOString(), event: full as unknown as Record<string, unknown> };
};
seq = 0;
const LOG: AidlcEventDto[] = [
  ev({ actor: "Owner", person: "Rina", kind: "decision", title: "Request sent", text: "Title and description sent to the Orchestrator." }),
  ev({ actor: "Orchestrator", kind: "step", title: "Triage: light path, risk Medium" }),
  ev({ actor: "Builder", kind: "edit", title: "Edited src/greet.ts", file: "src/greet.ts" }),
  ev({ actor: "Builder", kind: "edit", title: "Edited test/greet.test.ts", file: "test/greet.test.ts" }),
  ev({ actor: "Builder", kind: "edit", title: "Edited src/greet.ts", file: "src/greet.ts" }),
  ev({ actor: "CI", kind: "command", title: "Ran bun test", text: "3 pass\n0 fail", command: "bun test", exit: 0 }),
  ev({ actor: "QA", kind: "step", title: "QA verdict: PASS", text: "Both criteria met." }),
  ev({ actor: "Orchestrator", kind: "step", title: "Something an older engine wrote" }),
];

describe("the filter, from the URL", () => {
  it("reads actor and source; anything else is no filter", () => {
    expect(activityFilter(new URLSearchParams("actor=Builder&source=agent"))).toEqual({ actor: "Builder", source: "agent" });
    expect(activityFilter(new URLSearchParams("actor=Hacker&source=robots"))).toEqual({ actor: "", source: "" });
    expect(activityFilter(new URLSearchParams(""))).toEqual({ actor: "", source: "" });
  });
});

describe("the task list in the log (See the work)", () => {
  it("a Task list updated row carries the count only, never the list; the list lives in See the work", () => {
    seq = 0;
    const tasks = [{ title: "A", done: true }, { title: "B", done: true }, { title: "C", done: false }, { title: "D", done: false }, { title: "E", done: false }];
    const v = activityView(getT("en"), [ev({ actor: "Orchestrator", kind: "step", title: "Task list updated", text: "2 of 5 done.", tasks })], { actor: "", source: "" }, 0);
    expect(v.rows[0]).toMatchObject({ tasks: { done: 2, total: 5 }, text: "" });
  });
});

describe("the tasks.md tick in Activity", () => {
  it("has no edit row and no file entry; the Task list updated row says it", () => {
    seq = 0;
    const v = activityView(getT("en"), [ev({ actor: "Builder", kind: "edit", title: "Edited .aidlc/runs/7/tasks.md", file: ".aidlc/runs/7/tasks.md" }), ev({ actor: "Builder", kind: "edit", title: "Edited src/a.js", file: "src/a.js" })], { actor: "", source: "" }, 0);
    expect(v.rows.map((r) => r.title.original ?? r.title.text)).toEqual(["Edited src/a.js"]);
    expect(v.files.map((f) => f.path)).toEqual(["src/a.js"]);
  });
});

describe("the event log", () => {
  const id = getT("id");
  it("newest first; each row with who, the title in the viewer's language, the recorded text, and evidence apart from narrative", () => {
    const v = activityView(id, LOG, { actor: "", source: "" }, 0);
    expect(v.rows.map((r) => r.seq)).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
    const qa = v.rows.find((r) => r.seq === 7)!;
    expect(qa).toMatchObject({ actor: "QA", source: "agent", basis: "narrative", text: "Both criteria met.", at: T + 7 * 60_000 });
    expect(qa.title).toEqual({ text: "Verdict QA: Lulus", original: "QA verdict: PASS" });
    expect(v.rows.find((r) => r.seq === 6)!.basis).toBe("evidence");
    expect(v.rows.find((r) => r.seq === 1)).toMatchObject({ source: "human", basis: "decision", person: "Rina" });
    expect(v.rows.find((r) => r.seq === 8)!.title).toEqual({ text: "Something an older engine wrote" });
  });
  it("filters by actor and by source; the choices offered are the ones in the log, with counts", () => {
    expect(activityView(id, LOG, { actor: "Builder", source: "" }, 0).rows.map((r) => r.seq)).toEqual([5, 4, 3]);
    expect(activityView(id, LOG, { actor: "", source: "system" }, 0).rows.map((r) => r.actor)).toEqual(["Orchestrator", "CI", "Orchestrator"]);
    const v = activityView(id, LOG, { actor: "", source: "" }, 0);
    expect(v.actors).toEqual([{ actor: "Owner", count: 1 }, { actor: "Orchestrator", count: 2 }, { actor: "Builder", count: 3 }, { actor: "CI", count: 1 }, { actor: "QA", count: 1 }]);
    expect(v.sources).toEqual([{ source: "human", count: 1 }, { source: "agent", count: 4 }, { source: "system", count: 3 }]);
  });
  it("marks what came after the last visit, in words and as a count", () => {
    const v = activityView(id, LOG, { actor: "", source: "" }, 6);
    expect(v.rows.filter((r) => r.isNew).map((r) => r.seq)).toEqual([8, 7]);
    expect(v.newCount).toBe(2);
    expect(v.lastSeq).toBe(8);
    expect(activityView(id, [], { actor: "", source: "" }, 0)).toMatchObject({ rows: [], newCount: 0, lastSeq: 0, files: [], terminal: [] });
  });
});

describe("the live coding view's data (§12.11), whatever the filter", () => {
  const v = activityView(getT("en"), LOG, { actor: "QA", source: "" }, 0);
  it("the files the Builder edited, with how often and when last", () => {
    expect(v.files).toEqual([
      { path: "src/greet.ts", edits: 2, lastSeq: 5, lastAt: T + 5 * 60_000 },
      { path: "test/greet.test.ts", edits: 1, lastSeq: 4, lastAt: T + 4 * 60_000 },
    ]);
  });
  it("the terminal: each command with its exit code and output, in order", () => {
    expect(v.terminal).toEqual([{ seq: 6, at: T + 6 * 60_000, actor: "CI", command: "bun test", exit: 0, output: "3 pass\n0 fail" }]);
  });
  it("the replay timeline: every event by seq, time, kind and source", () => {
    expect(v.timeline).toHaveLength(8);
    expect(v.timeline[5]).toEqual({ seq: 6, at: T + 6 * 60_000, kind: "command", source: "system" });
  });
});

describe("last visit, per run, kept in this browser", () => {
  it("remembers the highest seq seen, never goes back, and survives a broken or missing store", () => {
    const mem = new Map<string, string>();
    const s = createSeenStore({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });
    expect(s.get("run-a")).toBe(0);
    s.mark("run-a", 6);
    s.mark("run-a", 3);
    expect(s.get("run-a")).toBe(6);
    expect(s.get("run-b")).toBe(0);
    mem.set("aidlc.seen.run-c", "not a number");
    expect(s.get("run-c")).toBe(0);
    const broken = createSeenStore({ getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("full"); } });
    expect(broken.get("x")).toBe(0);
    expect(() => broken.mark("x", 2)).not.toThrow();
    expect(createSeenStore(null).get("x")).toBe(0);
  });
});

/**
 * Haikal's event schema v3 (ef05868, PRD 4.5.3): the five conditional agents as actors, `handoff` and `security`. The
 * Activity tab and its filter keep every such line and name the new agents in both languages (integration 17 Dec).
 */
describe("event schema v3 (the eight agents)", () => {
  seq = 100;
  const V3: AidlcEventDto[] = [
    ev({ actor: "BusinessAnalyst", kind: "step", title: "Requirements written" }),
    ev({ actor: "Architect", kind: "step", title: "Architecture reviewed", handoff: { from: "Architect", to: "Builder", artifacts: [{ path: "architecture-review.md", version: "a".repeat(64) }] } }),
    ev({ actor: "Designer", kind: "step", title: "Design written" }),
    ev({ actor: "TestAutomation", kind: "step", title: "Tests locked" }),
    ev({ actor: "Security", kind: "step", title: "Security review", security: { counts: { Low: 1, Medium: 1, High: 0, Critical: 0 }, returned: true } }),
  ].map((x) => ({ ...x, event: { ...x.event, v: 3 } })); // written by a v3 engine (the schema is v4 since PRD 0.59)
  it("keeps every v3 line, lists each new agent once, and names it in English and Indonesian", () => {
    expect(V3.every((e) => (e.event as { v: number }).v === 3)).toBe(true);
    const v = activityView(getT("en"), V3, { actor: "", source: "" }, 0);
    expect(v.rows).toHaveLength(V3.length);
    expect(v.actors.map((a) => a.actor).sort()).toEqual(["Architect", "BusinessAnalyst", "Designer", "Security", "TestAutomation"]);
    expect(activityView(getT("en"), V3, { actor: "Security", source: "" }, 0).rows).toHaveLength(1);
    expect(activityFilter(new URLSearchParams("actor=Security")).actor).toBe("Security");
    for (const lang of ["en", "id"] as const) {
      for (const a of ["BusinessAnalyst", "Architect", "Designer", "TestAutomation", "Security"] as const) expect(getT(lang).actor(a), `${lang} ${a}`).not.toBe(a);
    }
  });
});
