import { describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { docBlocks, docSections, workDocs, workSteps } from "./doc-model";

let seq = 0;
const ev = (e: Partial<RunEvent> & Pick<RunEvent, "actor" | "kind">): RunEvent =>
  ({ v: 4, run: 4, seq: ++seq, at: 1_000 + seq, title: "x", text: "", ...e }) as RunEvent;
const edit = (actor: RunEvent["actor"], file: string, doc?: string) => ev({ actor, kind: "edit", file, title: `Edited ${file}`, ...(doc === undefined ? {} : { doc }) });

// PRD 0.61, See the work's document view: the analyst roles' own documents, as text, never HTML.
describe("docBlocks: markdown as plain blocks", () => {
  it("reads headings, list items (bullets, numbers, checkboxes) and paragraphs; inline marks go, words stay", () => {
    expect(docBlocks("# Goal Baseline\n\n**Outcome:** export the `invoices`.\nSecond line.\n\n- one\n* [x] two\n2. three\n\n> quoted")).toEqual([
      { kind: "h", level: 1, text: "Goal Baseline" },
      { kind: "p", text: "Outcome: export the invoices. Second line." },
      { kind: "li", text: "one" }, { kind: "li", text: "two" }, { kind: "li", text: "three" },
      { kind: "p", text: "quoted" },
    ]);
  });
  it("keeps code fences and table rows as their own lines; never parses HTML or links into markup", () => {
    expect(docBlocks("```js\nconst a = 1;\n```\n| A | B |\n|---|---|\n| 1 | 2 |\n<b>hi</b> [site](https://x.test)")).toEqual([
      { kind: "code", text: "const a = 1;" },
      { kind: "p", text: "A · B" }, { kind: "p", text: "1 · 2" },
      { kind: "p", text: "<b>hi</b> site" },
    ]);
  });
});

describe("docSections: one per heading, with what changed since the version before", () => {
  it("splits by heading; a heading with nothing under it is not written yet", () => {
    const s = docSections("# Plan\nIntro.\n## Steps\n- a\n## Risks\n", undefined);
    expect(s.map((x) => [x.heading, x.blocks.length, x.empty])).toEqual([["Plan", 1, false], ["Steps", 1, false], ["Risks", 0, true]]);
  });
  it("a title with no text of its own but written sections under it is not \"not written yet\" (run #3)", () => {
    const s = docSections("# Requirements\n## Goals\nShip it.\n## Risks\n", undefined);
    expect(s.map((x) => [x.heading, x.empty])).toEqual([["Requirements", false], ["Goals", false], ["Risks", true]]);
  });
  it("the active section is the last one that changed from the previous version", () => {
    const before = "# Plan\nIntro.\n## Steps\n- a\n## Risks\nNone.";
    const after = "# Plan\nIntro.\n## Steps\n- a\n- b\n## Risks\nNone.";
    expect(docSections(after, before).map((x) => x.active)).toEqual([false, true, false]);
  });
  it("without a version before, the last written section is the active one", () => {
    expect(docSections("# A\nx\n## B\ny\n## C\n", undefined).map((x) => x.active)).toEqual([false, true, false]);
  });
  it("nothing changed: no section is active", () => {
    expect(docSections("# A\nx", "# A\nx").some((x) => x.active)).toBe(false);
  });
});

describe("workDocs: the role's own documents, latest text and the one before", () => {
  it("keeps only the actor's edits that carry a doc, in first-touch order, with the previous text", () => {
    const docs = workDocs([
      edit("Planner", ".aidlc/runs/4/goal-baseline.md", "# Goal\nv1"),
      edit("Planner", ".aidlc/runs/4/tasks.md"),
      edit("Planner", ".aidlc/runs/4/plan.md", "# Plan"),
      edit("Builder", "src/a.js"),
      edit("BusinessAnalyst", ".aidlc/runs/4/requirements.md", "# Req"),
      edit("Planner", ".aidlc/runs/4/goal-baseline.md", "# Goal\nv2"),
    ], "Planner");
    expect(docs.map((d) => [d.name, d.text, d.prev])).toEqual([["goal-baseline", "# Goal\nv2", "# Goal\nv1"], ["plan", "# Plan", undefined]]);
  });
});

describe("workSteps: the agent's own steps", () => {
  it("lists the actor's step titles in order, without the bookkeeping start line", () => {
    const steps = workSteps([
      ev({ actor: "Planner", kind: "step", title: "Step started" }),
      ev({ actor: "Planner", kind: "step", title: "Goal Baseline written" }),
      ev({ actor: "Builder", kind: "step", title: "Code pushed" }),
      ev({ actor: "Planner", kind: "step", title: "Plan written (effort high)" }),
    ], "Planner");
    expect(steps).toEqual([{ title: "Goal Baseline written", n: 1 }, { title: "Plan written (effort high)", n: 1 }]);
  });
  it("the same step again and again is one line with its count (run #3: seven default answers)", () => {
    const again = Array.from({ length: 7 }, () => ev({ actor: "Planner", kind: "step", title: "Non-blocking question answered by default" }));
    expect(workSteps([...again, ev({ actor: "Planner", kind: "step", title: "Plan written" })], "Planner"))
      .toEqual([{ title: "Non-blocking question answered by default", n: 7 }, { title: "Plan written", n: 1 }]);
  });
});
