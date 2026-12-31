import { describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { checkKind, ciRounds, patchLines, qaReview, plainHeadline, workCommands, workFiles, workStatus, workSummary, workTasks } from "./work-model";

// See the work (PRD 12.11, 0.59): what the Software Engineer and QA Automation views read from the run's real events.
const T = Date.UTC(2026, 11, 18, 8, 0, 0);
let seq = 0;
const ev = (e: Partial<RunEvent> & Pick<RunEvent, "actor" | "kind">): RunEvent =>
  ({ v: 4, run: 1, seq: ++seq, at: T + seq * 1000, source: "agent", basis: "evidence", title: "", text: "", policyVersion: "p", ...e }) as RunEvent;

const PATCH = [
  "diff --git a/src/date.js b/src/date.js",
  "index 1111111..2222222 100644",
  "--- a/src/date.js",
  "+++ b/src/date.js",
  "@@ -3,3 +3,4 @@ export function fmt(d) {",
  "   const y = d.getFullYear();",
  "-  return `${y}`;",
  "+  const m = d.getMonth() + 1;",
  "+  return `${y}-${m}`;",
  " }",
  "\\ No newline at end of file",
].join("\n");

describe("patchLines: a unified diff as lines, coloured by their first character, numbered from the hunk", () => {
  it("drops the file headers, keeps the hunk line, and numbers old and new lines from the hunk", () => {
    const lines = patchLines(PATCH);
    expect(lines.map((l) => l.kind)).toEqual(["hunk", "ctx", "del", "add", "add", "ctx", "note"]);
    expect(lines[0]).toEqual({ kind: "hunk", text: "@@ -3,3 +3,4 @@ export function fmt(d) {", at: 3 });
    expect(lines[1]).toEqual({ kind: "ctx", text: "  const y = d.getFullYear();", old: 3, new: 3 });
    expect(lines[2]).toEqual({ kind: "del", text: "  return `${y}`;", old: 4 });
    expect(lines[3]).toEqual({ kind: "add", text: "  const m = d.getMonth() + 1;", new: 4 });
    expect(lines[4]).toEqual({ kind: "add", text: "  return `${y}-${m}`;", new: 5 });
    expect(lines[5]).toEqual({ kind: "ctx", text: "}", old: 5, new: 6 });
  });
  it("keeps the engine's cut line as a note, and text that looks like HTML stays text", () => {
    const lines = patchLines("@@ -0,0 +1,2 @@\n+<img src=x onerror=alert(1)>\n+ok\ncut at 4,000 characters, the full change is in the branch");
    expect(lines[1]).toEqual({ kind: "add", text: "<img src=x onerror=alert(1)>", new: 1 });
    expect(lines.at(-1)).toEqual({ kind: "note", text: "cut at 4,000 characters, the full change is in the branch" });
  });
});

describe("workFiles: the files one agent touched, in the order first touched, the latest change of each", () => {
  it("added or changed from the patch, unknown without one; a QA Automation file is a locked test", () => {
    seq = 0;
    const events = [
      ev({ actor: "Builder", kind: "edit", file: "src/date.js", patch: "@@ -1 +1 @@\n-a\n+b" }),
      ev({ actor: "Builder", kind: "edit", file: "src/new.js", patch: "diff --git a/src/new.js b/src/new.js\nnew file mode 100644\n@@ -0,0 +1 @@\n+x" }),
      ev({ actor: "Builder", kind: "edit", file: "src/date.js", patch: "@@ -1 +1 @@\n-b\n+c" }),
      ev({ actor: "Builder", kind: "edit", file: "assets/logo.png" }),
      ev({ actor: "TestAutomation", kind: "edit", file: "tests/acceptance/date.test.js", patch: "@@ -0,0 +1 @@\n+t" }),
    ];
    expect(workFiles(events, "Builder")).toEqual([
      { file: "src/date.js", patch: "@@ -1 +1 @@\n-b\n+c", change: "changed", locked: false, at: T + 3000 },
      { file: "src/new.js", patch: expect.stringContaining("new file mode"), change: "added", locked: false, at: T + 2000 },
      { file: "assets/logo.png", patch: undefined, change: null, locked: false, at: T + 4000 },
    ]);
    expect(workFiles(events, "TestAutomation")[0]).toMatchObject({ file: "tests/acceptance/date.test.js", locked: true });
  });
  it("never makes a patch up: a file without a patch stays without one", () => {
    seq = 0;
    expect(workFiles([ev({ actor: "Builder", kind: "edit", file: "src/date.js" })], "Builder")[0]!.patch).toBeUndefined();
  });
});

describe("workCommands: what the system ran, with exit code, time and the last 20 lines", () => {
  it("in order, the output cut to its last 20 lines", () => {
    seq = 0;
    const out = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join("\n");
    const cmds = workCommands([ev({ actor: "CI", kind: "command", command: "bun test", exit: 1, ms: 1200, text: out }), ev({ actor: "Builder", kind: "step", title: "x" })]);
    expect(cmds).toHaveLength(1);
    expect(cmds[0]).toMatchObject({ command: "bun test", exit: 1, ms: 1200 });
    expect(cmds[0]!.lines).toHaveLength(20);
    expect(cmds[0]!.lines[0]).toBe("line 11");
    expect(cmds[0]!.lines.at(-1)).toBe("line 30");
  });
});

describe("plainHeadline: the step in plain words, without the effort or the model (those live in Technical details)", () => {
  it("drops a trailing effort or model note", () => {
    expect(plainHeadline("Code and self-tests pushed (effort medium)")).toBe("Code and self-tests pushed");
    expect(plainHeadline("Plan written (model claude-x, effort high)")).toBe("Plan written");
    expect(plainHeadline("Triage: light path, risk Medium")).toBe("Triage: light path, risk Medium");
  });
});

describe("workFiles: the tasks.md tick is bookkeeping", () => {
  it("is not listed under Files touched (the Steps column shows it)", () => {
    seq = 0;
    const files = workFiles([ev({ actor: "Builder", kind: "edit", file: "src/a.js" }), ev({ actor: "Builder", kind: "edit", file: ".aidlc/runs/3/tasks.md", patch: "@@ -1 +1 @@\n-- [ ] A\n+- [x] A" })], "Builder");
    expect(files.map((f) => f.file)).toEqual(["src/a.js"]);
  });
});

describe("workSummary: the one-sentence status for Summary only", () => {
  it("names the current task when a list is logged, else what the agent did last", () => {
    seq = 0;
    const tasks = [{ title: "A", done: true }, { title: "Add the button", done: false }, { title: "C", done: false }];
    expect(workSummary([ev({ actor: "Orchestrator", kind: "step", tasks }), ev({ actor: "Builder", kind: "step", title: "Code and self-tests pushed (effort medium)" })], "Builder", true))
      .toEqual({ kind: "task", n: 2, total: 3, title: "Add the button" });
    expect(workSummary([ev({ actor: "Builder", kind: "step", title: "Code and self-tests pushed (effort medium)" })], "Builder", true)).toEqual({ kind: "live", headline: "Code and self-tests pushed (effort medium)" });
    expect(workSummary([ev({ actor: "Builder", kind: "step", title: "Code and self-tests pushed" })], "Builder", false)).toMatchObject({ kind: "last", headline: "Code and self-tests pushed" });
    expect(workSummary([ev({ actor: "Orchestrator", kind: "step", tasks: [{ title: "A", done: true }] })], "Builder", false)).toEqual({ kind: "done", total: 1 });
    expect(workSummary([], "Builder", false)).toBeNull();
  });
});

describe("workTasks: the latest logged task list, the first undone one current", () => {
  it("reads the last tasks event; none logged yet is null", () => {
    seq = 0;
    const one = [{ title: "A", done: false }, { title: "B", done: false }];
    const two = [{ title: "A", done: true }, { title: "B", done: false }, { title: "C", done: false }];
    expect(workTasks([ev({ actor: "Builder", kind: "step" })])).toBeNull();
    expect(workTasks([ev({ actor: "Orchestrator", kind: "step", tasks: one }), ev({ actor: "Orchestrator", kind: "step", tasks: two })])).toEqual({ items: two, done: 1, current: 1 });
    expect(workTasks([ev({ actor: "Orchestrator", kind: "step", tasks: [{ title: "A", done: true }] })])).toEqual({ items: [{ title: "A", done: true }], done: 1, current: -1 });
  });
});

describe("workStatus: the status bar from the agent's own events", () => {
  it("started, time spent and cost summed, the latest headline, the last event's time", () => {
    seq = 0;
    const events = [
      ev({ actor: "Builder", kind: "step", title: "Step started" }),
      ev({ actor: "Orchestrator", kind: "gate", title: "Gate passed", source: "system" }),
      ev({ actor: "Builder", kind: "step", title: "Code and self-tests pushed", cost: 0.42, ms: 60_000 }),
      ev({ actor: "Builder", kind: "edit", file: "src/a.js" }),
    ];
    expect(workStatus(events, "Builder")).toEqual({ startedAt: T + 1000, ms: 60_000, cost: 0.42, headline: "Code and self-tests pushed", lastAt: T + 4000 });
    expect(workStatus([], "Builder")).toBeNull();
  });

  it("Cost so far is the run's total, every role's events, the same number as the G2 card (Alvien, run 2: $0.02 vs $0.04)", () => {
    seq = 0;
    const events = [
      ev({ actor: "Planner", kind: "step", title: "Plan ready", cost: 0.015 }),
      ev({ actor: "Builder", kind: "step", title: "Code and self-tests pushed", cost: 0.02 }),
      ev({ actor: "QA", kind: "step", title: "QA passed", cost: 0.005 }),
    ];
    expect(workStatus(events, "Builder")?.cost).toBeCloseTo(0.04);
  });
});

describe("ciRounds: the checks as CI ran them, round by round (PRD 12.11, CI full terminal)", () => {
  it("a round is its commands up to the result; the last one without a result is still running", () => {
    seq = 0;
    const cmd = (command: string, exit: number, text = "") => ev({ actor: "CI", kind: "command", source: "system", command, exit, ms: 100, text });
    const events = [
      cmd("bun run lint", 0), cmd("bun run build", 0), cmd("bun test", 1, "(pass) a\n(fail) b"),
      ev({ actor: "CI", kind: "step", source: "system", title: "CI failed (1/2)" }),
      ev({ actor: "Builder", kind: "step", title: "Fix pushed (effort high)" }),
      cmd("bun run lint", 0), cmd("bun run build", 0), cmd("bun test", 0, "(pass) a\n(pass) b"),
      ev({ actor: "CI", kind: "step", source: "system", title: "CI green" }),
      cmd("bun run lint", 0),
    ];
    const r = ciRounds(events);
    expect(r.map((x) => `${x.n}:${x.result}:${x.checks.map((c) => `${c.kind}${c.exit}`).join(",")}`)).toEqual([
      "1:failed:lint0,build0,test1", "2:passed:lint0,build0,test0", "3:running:lint0",
    ]);
    expect(r[0]!.checks[2]!.lines).toEqual(["(pass) a", "(fail) b"]);
    expect(ciRounds([])).toEqual([]);
  });
  it("a round the system stopped, because a check could not run here, ends there: what runs after the resume is a new round", () => {
    seq = 0;
    const cmd = (command: string, exit: number) => ev({ actor: "CI", kind: "command", source: "system", command, exit, ms: 100, text: "" });
    const stop = ev({ actor: "Orchestrator", kind: "step", source: "system", title: "Step could not be finished" });
    const rounds = (events: Parameters<typeof ciRounds>[0]) => ciRounds(events).map((x) => `${x.n}:${x.result}:${x.checks.map((c) => `${c.kind}${c.exit}`).join(",")}`);
    expect(rounds([cmd("bun test", 0), cmd("browser check (index.html)", 3), stop])).toEqual(["1:failed:test0,browser3"]);
    expect(rounds([cmd("bun test", 0), cmd("browser check (index.html)", 3), stop, cmd("bun test", 0), cmd("browser check (index.html)", 0), ev({ actor: "CI", kind: "step", source: "system", title: "CI green" })]))
      .toEqual(["1:failed:test0,browser3", "2:passed:test0,browser0"]);
    // A stop outside a round makes none.
    expect(rounds([stop])).toEqual([]);
  });
  it("names a check by its command: lint, build, tests, the browser check, the deploy check, else the command itself", () => {
    expect(["bun run lint", "npm run build", "bun test", "vitest run", "browser check", "deploy check (bun src/serve.ts)", "make deploy"].map(checkKind)).toEqual(["lint", "build", "test", "test", "browser", "deploy", "other"]);
    // The engine's own two checks name the project's command: that never makes them a build or a test.
    expect(["structure check", "format and lint check"].map(checkKind)).toEqual(["structure", "lint"]);
    expect(["deploy check (bun run build)", "browser check (test/index.html)"].map(checkKind)).toEqual(["deploy", "browser"]);
  });
});

describe("qaReview: the QA Engineer's verdict and its goals (PRD 12.11, QA Evaluator)", () => {
  it("the latest verdict, its note, and the goals the Verified PR's evidence carries", () => {
    seq = 0;
    const criteria = [{ criterion: "Zero shows No open tasks", met: true, evidence: "openCount([]) is \"No open tasks\"." }];
    const events = [
      ev({ actor: "QA", kind: "step", title: "QA verdict: FAIL", text: "One goal is not met. Cost $0.02." }),
      ev({ actor: "QA", kind: "step", title: "QA verdict: PASS", text: "Every goal is met. Cost $0.03." }),
      ev({ actor: "Orchestrator", kind: "step", title: "Verified PR: waiting for G2",
        evidence: { ci: { green: true, round: 1 }, qa: { verdict: "PASS", criteria }, lockedUnchanged: true, configUnchanged: true, safety: { killSwitchOff: true, security: "notCalled" }, files: [], risk: "Low" } }),
    ];
    expect(qaReview(events)).toEqual({ verdict: "PASS", note: "Every goal is met.", criteria, notChecked: null });
  });
  it("the engine's own sentence for a verdict is no note: only the QA Engineer's words count (design review of 02c7224)", () => {
    seq = 0;
    expect(qaReview([ev({ actor: "QA", kind: "step", title: "QA verdict: PASS", text: "Every acceptance criterion is shown met, with evidence. Cost $0.04." })])!.note).toBe("");
    seq = 0;
    expect(qaReview([ev({ actor: "QA", kind: "step", title: "QA verdict: BLOCKED", text: "QA cannot go on without a person (blocked by: access). Cost $0.01." })])!.note).toBe("");
  });
  it("a FAIL's goals ride on its own verdict event (design ruling on gap 1); they win over an older Verified PR's", () => {
    seq = 0;
    const failed = [{ criterion: "Zero shows No open tasks", met: false, evidence: "It still says 0 open tasks." }];
    const events = [
      ev({ actor: "Orchestrator", kind: "step", title: "Verified PR: waiting for G2", evidence: { ci: null, qa: { verdict: "PASS", criteria: [{ criterion: "old", met: true, evidence: "old" }] }, lockedUnchanged: true, configUnchanged: true, safety: { killSwitchOff: true, security: "notCalled" }, files: [], risk: "Low" } }),
      ev({ actor: "QA", kind: "step", title: "QA verdict: FAIL", text: "At least one acceptance criterion is not met. Cost $0.02.", criteria: failed }),
    ];
    expect(qaReview(events)).toEqual({ verdict: "FAIL", note: "", criteria: failed, notChecked: null });
  });
  it("a verdict without recorded goals has none; no verdict yet is null", () => {
    seq = 0;
    expect(qaReview([ev({ actor: "QA", kind: "step", title: "QA verdict: BLOCKED", text: "A locked test needs a change. Cost $0.01." })]))
      .toEqual({ verdict: "BLOCKED", note: "A locked test needs a change.", criteria: null, notChecked: null });
    expect(qaReview([ev({ actor: "QA", kind: "step", title: "Reading the change" })])).toBeNull();
  });
});
