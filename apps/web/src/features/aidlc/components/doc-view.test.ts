import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Question } from "@starterkit/shared/aidlc/run";
import { both, html } from "./render.test-util";
import { WorkBody } from "./work-view";

// See the work, the document view (PRD 12.11, 0.61): System Analyst, Business Analyst, Solution Architect, UI/UX Designer.
const T = Date.UTC(2026, 11, 18, 8, 0, 0);
let seq = 0;
const ev = (e: Partial<RunEvent> & Pick<RunEvent, "actor" | "kind">): RunEvent =>
  ({ v: 4, run: 4, seq: ++seq, at: T + seq * 1000, source: "agent", basis: "evidence", title: "", text: "", policyVersion: "p", ...e }) as RunEvent;
const limits = { ci: { used: 0, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } };
const steps = [{ key: "request", state: "done" }, { key: "plan", state: "current" }, { key: "planApproval", state: "todo" }, { key: "build", state: "todo" }, { key: "finalApproval", state: "todo" }, { key: "added", state: "todo" }] as const;
const reading = (question: Question | null = null) => ({ title: "Export invoices as CSV", requester: "Owen Halim", question, waitingFor: ["Owen Halim"] });
const body = (events: RunEvent[], o: { live?: boolean; question?: Question | null; actor?: RunEvent["actor"] } = {}) =>
  h(WorkBody, { actor: (o.actor ?? "Planner") as "Planner", events, steps, limits, practice: false, live: o.live ?? true, now: T + 60_000, summary: false, onSummary: () => {}, reading: reading(o.question ?? null) });

const V1 = "# Goal Baseline\n\nExport the invoice list.\n\n## Acceptance\n\n- A CSV file downloads\n\n## Out of scope\n";
const V2 = "# Goal Baseline\n\nExport the invoice list.\n\n## Acceptance\n\n- A CSV file downloads\n- Dates use DD MMM YYYY <b>bold</b>\n\n## Out of scope\n";

describe("the document view (PRD 0.61)", () => {
  const events = () => {
    seq = 0;
    return [
      ev({ actor: "Planner", kind: "step", title: "Step started" }),
      ev({ actor: "Planner", kind: "step", title: "Goal Baseline drafted (effort high)", cost: 0.04, ms: 90_000 }),
      ev({ actor: "Planner", kind: "edit", file: ".aidlc/runs/4/goal-baseline.md", doc: V1 }),
      ev({ actor: "Planner", kind: "edit", file: ".aidlc/runs/4/plan.md", doc: "# Plan\n\n1. Read the list" }),
      ev({ actor: "Planner", kind: "edit", file: ".aidlc/runs/4/goal-baseline.md", doc: V2 }),
    ];
  };
  it("three columns: steps and documents, the open document as text, what it is reading and the questions", () => {
    const { en, id } = both(body(events()));
    // Documents by their plain names from the glossary (PRD 12.6: "Goal and done-when", "Steps the AI followed").
    expect(en).toMatch(/Steps[\s\S]*Goal Baseline drafted[\s\S]*Documents[\s\S]*Goal and done-when[\s\S]*Steps the AI followed/);
    expect(en).not.toContain("(effort high)");
    // The latest version of the newest document is open; the section that changed is highlighted, the cursor sits in it.
    expect(en).toMatch(/data-slot="doc-section" data-active="true"[\s\S]*?Dates use DD MMM YYYY[\s\S]*?data-slot="doc-cursor"/);
    expect(en.match(/data-active="true"/g)).toHaveLength(1);
    // Markdown is words, never markup.
    expect(en).toContain("&lt;b&gt;bold&lt;/b&gt;");
    expect(en).not.toContain("<b>bold</b>");
    // A heading with nothing under it is not written yet.
    expect(en).toMatch(/Out of scope[\s\S]*?Not written yet\./);
    expect(en).toMatch(/Reading[\s\S]*Owen Halim&#x27;s request/);
    expect(id).toContain("Request dari Owen Halim");
    expect(en).toContain("No questions to the requester.");
    expect(id).toContain("Belum ditulis.");
  });
  it("the status bar shows only time and cost: no fix attempts, no Replay; no files, editor or terminal", () => {
    const en = html(body(events()));
    expect(en).toMatch(/data-slot="work-dock"[\s\S]*Time spent[\s\S]*Cost so far/);
    expect(en).not.toContain("Fix attempts");
    expect(en).not.toContain("Replay");
    expect(en).not.toContain("Terminal");
    expect(en).not.toContain('data-slot="work-tab"');
  });
  it("not live: no cursor; the question to the requester shows who answers it", () => {
    const en = html(body(events(), { live: false, question: { text: "Should paid invoices count?", options: [], blocking: true } }));
    expect(en).not.toContain('data-slot="doc-cursor"');
    // Who answers it, with their avatar as in the run header.
    expect(en).toMatch(/Asked the requester[\s\S]*Should paid invoices count\?[\s\S]*>OH<[\s\S]*Waiting for Owen Halim/);
    const answered = html(body(events(), { question: { text: "Should paid invoices count?", options: [], blocking: true, answer: "Yes" } }));
    expect(answered).toContain("Answer: Yes");
  });
  it("before any document: says where they appear, by the role's display name", () => {
    seq = 0;
    const en = html(body([ev({ actor: "BusinessAnalyst", kind: "step", title: "Step started" })], { actor: "BusinessAnalyst" }));
    expect(en).toContain("No document yet. Documents show here as the Business Analyst writes them.");
  });
});

describe("Reading without a requester name (an account that is gone)", () => {
  it("says the request plainly", () => {
    seq = 0;
    const en = html(h(WorkBody, { actor: "Planner", events: [], steps, limits, practice: false, live: false, now: T, summary: false, onSummary: () => {}, reading: { title: "x", requester: null, question: null, waitingFor: [] } }));
    expect(en).toContain("The request");
  });
});

describe("the UI/UX Designer's sketch (pesanan C4 a, PRD 12.11)", () => {
  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="none" stroke="#000"/></svg>';
  const of = (sketch: string) => {
    seq = 0;
    return [
      ev({ actor: "Designer", kind: "step", title: "Screen spec ready" }),
      ev({ actor: "Designer", kind: "edit", file: ".aidlc/runs/4/design.md", doc: "# Design\n\nThe export button." }),
      ev({ actor: "Designer", kind: "edit", file: ".aidlc/runs/4/sketch.svg", doc: sketch }),
    ];
  };
  it("is a document named Sketch, shown as a picture with the note that the final look follows the design system", () => {
    const { en, id } = both(body(of(SVG), { actor: "Designer", live: false }));
    expect(en).toMatch(/Screen spec[\s\S]*Sketch/);
    expect(en).toMatch(/data-slot="sketch"[\s\S]*?<img src="data:image\/svg\+xml;charset=utf-8,%3Csvg[^"]*" alt="Rough sketch of the screens this request changes"/);
    expect(en).toContain("Rough sketch by the AI. The final look follows the app&#x27;s design system.");
    // Only as a picture: the sketch's own markup is never in the page.
    expect(en).not.toContain("<rect");
    expect(id).toContain("Sketsa kasar dari AI.");
  });
  it("one that fails its check here as well is never drawn", () => {
    const en = html(body(of(SVG.replace("</svg>", "<script>x()</script></svg>")), { actor: "Designer", live: false }));
    expect(en).not.toContain('data-slot="sketch"');
    expect(en).not.toContain("script");
  });
});
