import { describe, expect, it } from "vitest";
import { EVENT_SCHEMA_VERSION, parseEvent } from "./events";
import { TASKS_MAX, TASK_TITLE_MAX, isTaskBookkeeping, sameTasks, taskList } from "./tasks";

// The plan's task list in the log (design, See the work): the engine reads tasks.md and the web shows "3 of 5".
describe("taskList: the checklist lines of tasks.md", () => {
  it("reads - [ ] and - [x] items (also * and numbered), in order; other lines are not tasks", () => {
    const md = ["# Tasks", "", "- [x] Read the invoice list screen", "* [X] Turn invoices into CSV", "1. [ ] Add the Export CSV button", "- a note, not a task", "  - [ ] Write 3 tests"].join("\n");
    expect(taskList(md)).toEqual([
      { title: "Read the invoice list screen", done: true },
      { title: "Turn invoices into CSV", done: true },
      { title: "Add the Export CSV button", done: false },
      { title: "Write 3 tests", done: false },
    ]);
    expect(taskList("Just prose, no checklist.")).toEqual([]);
  });
  it("keeps at most 30 items of at most 140 characters, redacted the way the log is", () => {
    const many = Array.from({ length: 40 }, (_, i) => `- [ ] Task ${i + 1}`).join("\n");
    expect(taskList(many)).toHaveLength(TASKS_MAX);
    expect(TASKS_MAX).toBe(30);
    const long = taskList(`- [ ] ${"x".repeat(300)}`)[0]!.title;
    expect(long.length).toBeLessThanOrEqual(TASK_TITLE_MAX);
    expect(TASK_TITLE_MAX).toBe(140);
    expect(taskList("- [ ] Set secret=JBSWY3DPEHPK3PXP in the config")[0]!.title).toBe("Set secret=[redacted] in the config");
  });
  it("sameTasks compares titles and ticks", () => {
    const a = [{ title: "A", done: false }];
    expect(sameTasks(a, [{ title: "A", done: false }])).toBe(true);
    expect(sameTasks(a, [{ title: "A", done: true }])).toBe(false);
    expect(sameTasks(a, undefined)).toBe(false);
  });
});

describe("isTaskBookkeeping: a Builder's tick of its run's tasks.md is bookkeeping, hidden from file lists", () => {
  it("matches a tasks.md edit in a run folder only", () => {
    expect(isTaskBookkeeping({ kind: "edit", file: ".aidlc/runs/12/tasks.md" })).toBe(true);
    expect(isTaskBookkeeping({ kind: "edit", file: ".aidlc/runs/12/plan.md" })).toBe(false);
    expect(isTaskBookkeeping({ kind: "edit", file: "src/tasks.md" })).toBe(false);
    expect(isTaskBookkeeping({ kind: "step", file: ".aidlc/runs/12/tasks.md" })).toBe(false);
  });
});

describe("the tasks field on an event (v4)", () => {
  const base = { run: 1, seq: 9, at: 0, actor: "Orchestrator", source: "system", basis: "evidence", kind: "step", title: "Task list updated", text: "", policyVersion: "p" };
  it("a doc (PRD 0.61) parses on v4 as a string; refused on an older line or when not a string", () => {
    expect(parseEvent({ ...base, kind: "edit", v: 4, file: ".aidlc/runs/1/plan.md", doc: "# Plan" })?.doc).toBe("# Plan");
    expect(parseEvent({ ...base, kind: "edit", v: 3, file: ".aidlc/runs/1/plan.md", doc: "# Plan" })).toBeNull();
    expect(parseEvent({ ...base, kind: "edit", v: 4, file: ".aidlc/runs/1/plan.md", doc: 3 })).toBeNull();
  });
  it("parses on a v4 line within the caps; refused on an older line or past the caps", () => {
    const tasks = [{ title: "A", done: true }, { title: "B", done: false }];
    expect(parseEvent({ ...base, v: EVENT_SCHEMA_VERSION, tasks })?.tasks).toEqual(tasks);
    expect(parseEvent({ ...base, v: 3, tasks })).toBeNull();
    expect(parseEvent({ ...base, v: 4, tasks: Array.from({ length: 31 }, () => ({ title: "x", done: false })) })).toBeNull();
    expect(parseEvent({ ...base, v: 4, tasks: [{ title: "x".repeat(141), done: false }] })).toBeNull();
    expect(parseEvent({ ...base, v: 4, tasks: [{ title: "x", done: "yes" }] })).toBeNull();
  });
});
