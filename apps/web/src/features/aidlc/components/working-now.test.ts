import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { both, html } from "./render.test-util";
import { HandoffCard } from "./working-now";

// See the work (PRD 12.11, curation block, less text): the handoff card.
const noop = () => {};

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
