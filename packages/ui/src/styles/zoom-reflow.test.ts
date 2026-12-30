import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.resolve(__dirname, "base.css"), "utf8").replace(/\r\n/g, "\n");

// WCAG 1.4.10 (AGENTS §7: at 400% zoom Home and the Decision card still work). A 1280 px desktop at 400% is 320 × ~250
// CSS px; there the phone top bar wraps to three rows, 141 px, and a sticky bar would cover more than half the view.
// A phone (390 × 844) keeps its sticky bar; only a short viewport lets it scroll away with the page.
describe("the top bar at 400% zoom", () => {
  it("stops sticking on a narrow, short viewport, so the content keeps the screen", () => {
    expect(css).toMatch(/@media \(max-width: 767px\) and \(max-height: 479px\) \{\n {2}\[data-shell-header\] \{ position: static; \}\n\}/);
  });
});
