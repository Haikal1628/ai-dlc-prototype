import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NavGlyph } from "./nav-icon";

const html = (icon: Parameters<typeof NavGlyph>[0]["icon"]) => renderToStaticMarkup(h(NavGlyph, { icon, className: "size-5" }));
const css = readFileSync(new URL("../../../../../packages/ui/src/styles/base.css", import.meta.url), "utf8");

// PRD 0.77 (mockup sidebar-ikon/sidebar-v2.html): the five AI-DLC menu icons are drawn two-tone, thin 1.6 rounded lines (PRD 1.14)
// over a thin fill, and each moves the way its page works.
describe("NavGlyph: the AI-DLC two-tone menu icons", () => {
  it.each(["home", "decisions", "requests", "projects", "help"] as const)("%s is drawn two-tone, named for its motion", (icon) => {
    const out = html(icon);
    expect(out).toContain(`nav-glyph nav-${icon}`);
    expect(out).toContain("nav-f");
    expect(out).toContain('stroke-width="1.6"');
  });
  it("Decisions carries the logo's decision dot, shown only while something waits", () => {
    expect(html("decisions")).toContain("nav-dot");
    expect(css).toMatch(/:has\(\[data-slot="nav-badge"\]:not\(:empty\)\) \.nav-dot/);
  });
  it("a starter icon stays the stock glyph", () => {
    expect(html("users")).not.toContain("nav-glyph");
  });
  it("reduced motion stops every nav icon motion", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[^}]*\{[^}]*\.nav-glyph \*[^}]*animation: none/);
  });
});
