import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LimitCounter } from "./limit-counter";

/** A loop limit ("CI rounds this run: 2 of 3"): one meter with the caller's text, a pip per allowed round. */
describe("LimitCounter", () => {
  it("is one meter named by its label, valued by used of max, with the caller's text", () => {
    const out = renderToStaticMarkup(h(LimitCounter, { label: "CI rounds this run", used: 2, max: 3, text: "2 of 3" }));
    expect(out).toMatch(/role="meter" aria-label="CI rounds this run" aria-valuemin="0" aria-valuemax="3" aria-valuenow="2" aria-valuetext="2 of 3"/);
    expect(out).toContain(">2 of 3</span>");
    expect(out.match(/data-pip="used"/g)).toHaveLength(2);
    expect(out.match(/data-pip="free"/g)).toHaveLength(1);
    expect(out).toContain('data-state="ok"');
  });

  it("at the limit it says so by state and tone, never by colour alone (the text is the caller's)", () => {
    const out = renderToStaticMarkup(h(LimitCounter, { label: "Rework", used: 2, max: 2, text: "2 of 2, limit reached" }));
    expect(out).toContain('data-state="reached"');
    expect(out).toContain("bg-down-mark");
    expect(out).toContain("2 of 2, limit reached");
  });

  it("more than 10 allowed rounds show the text only; used past max counts as max", () => {
    expect(renderToStaticMarkup(h(LimitCounter, { label: "x", used: 3, max: 12, text: "3 of 12" }))).not.toContain("data-pip");
    expect(renderToStaticMarkup(h(LimitCounter, { label: "x", used: 5, max: 2, text: "5 of 2" }))).toMatch(/aria-valuenow="2"/);
  });
});
