import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { both, html } from "./render.test-util";
import { HandoffCard, WorkingNowStrip } from "./working-now";

// See the work (PRD 12.11, curation block, less text): the Working now strip and the handoff card.
const items = [
  { runId: "a", number: 3, title: "Export invoices", projectName: "Billing", actor: "Builder" as const },
  { runId: "b", number: 4, title: "Fix the date format", projectName: "Tasks app", actor: "TestAutomation" as const },
  { runId: "c", number: 9, title: "Show the due date", projectName: "Tasks app", actor: "Builder" as const },
];
const noop = () => {};

describe("Working now strip", () => {
  it("one item per request: a solid role avatar with a live dot, the request, the role, then a folder icon and the project", () => {
    const { en } = both(h(WorkingNowStrip, { items, watched: "b", onWatch: noop }));
    expect(en).toMatch(/<nav[^>]*aria-label="Working now"/);
    expect(en).toMatch(/Working now[\s\S]*?>3</);
    expect(en.match(/data-slot="working-item"/g)).toHaveLength(3);
    expect(en.match(/animate-pulse/g)).toHaveLength(3);
    expect(en).toMatch(/aria-current="true"[^>]*>[\s\S]*?Fix the date format/);
    expect(en.match(/aria-current="true"/g)).toHaveLength(1);
    expect(en).toContain("QA Automation Engineer");
    expect(en).toContain("Tasks app");
    expect(en).not.toMatch(/Engineer · /);
    expect(en).toContain("scroll-quiet");
  });
});

describe("Handoff card", () => {
  it("to the next agent: from → to, the sentence, the countdown and Stay on <from>; announced once, politely", () => {
    const { en, id } = both(h(HandoffCard, { h: { kind: "next", from: "Planner", to: "Builder", follow: true }, waitingFor: [], onStay: noop, onFollow: noop }));
    expect(en).toContain("System Analyst finished the plan. Software Engineer starts now.");
    expect(en).toMatch(/aria-live="polite"[^>]*>System Analyst finished the plan. Software Engineer starts now.</);
    expect(en).toMatch(/Following this request in <span aria-hidden="true"[^>]*>3<\/span>/);
    expect(en).toContain("Stay on System Analyst");
    expect(en).toMatch(/→/);
    expect(id).toMatch(/Tetap di \S/);
  });
  it("to an agent whose view is not built yet: the sentence and Stay, no countdown", () => {
    const en = html(h(HandoffCard, { h: { kind: "next", from: "Builder", to: "QA", follow: false }, waitingFor: [], onStay: noop, onFollow: noop }));
    expect(en).toContain("Software Engineer finished the code.");
    expect(en).not.toContain("Following this request");
  });
  it("to a person: who decides, with their avatar; the sheet stays", () => {
    const en = html(h(HandoffCard, { h: { kind: "wait", from: "Planner", gate: "g1" }, waitingFor: ["Owen Halim"], onStay: noop, onFollow: noop }));
    expect(en).toContain("Waiting for Owen Halim to approve the plan.");
    expect(en).toContain(">OH<");
    expect(en).not.toContain("Following this request");
  });
});
