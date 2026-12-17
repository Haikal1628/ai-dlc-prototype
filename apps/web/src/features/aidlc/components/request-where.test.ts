import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { RequestWhere } from "./request-where";
import { html } from "./render.test-util";

const H = 3_600_000;
const steps = [
  { key: "request", state: "done" }, { key: "plan", state: "done" }, { key: "planApproval", state: "done" }, { key: "build", state: "done" },
  { key: "finalApproval", state: "current" }, { key: "added", state: "todo" },
] as const;

/** Less text (PRD 0.57): a request's place is the stepper with its step word, who it waits on as avatars, and a clock. */
describe("RequestWhere", () => {
  it("shows the stepper, an avatar stack and the age; the plain sentence is for screen readers and the tooltip, never shown", () => {
    const out = html(h(RequestWhere, { sentence: "Waiting for Dimas or Sari to give final approval.", steps, names: ["Dimas", "Sari"], updatedAt: 0, now: 5 * H }));
    expect(out).toContain('<span class="sr-only">Waiting for Dimas or Sari to give final approval.</span>');
    expect(out).toContain('aria-label="Dimas, Sari"');
    expect(out).toMatch(/<span aria-hidden="true"[^>]*>5 h<\/span>/);
    expect(out).toContain('data-slot="plain-stepper"');
  });
  it("on a board card (the column names the step) it has no stepper; nobody waited on, no avatars; before the clock, no age", () => {
    const out = html(h(RequestWhere, { sentence: "Building.", names: [], updatedAt: 0, now: 0 }));
    expect(out).not.toContain('data-slot="plain-stepper"');
    expect(out).not.toContain('data-slot="avatar"');
    expect(out).not.toContain(" h<");
    expect(out).toContain('<span class="sr-only">Building.</span>');
  });
});
