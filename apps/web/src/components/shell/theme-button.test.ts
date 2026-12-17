// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ThemeButton, ThemeGlyph } from "./theme-button";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const css = readFileSync(path.resolve(__dirname, "../../../../../packages/ui/src/styles/base.css"), "utf8").replace(/\r\n/g, "\n");

/** Decision 33 (Alvien, 17 Dec: the theme in the top bar and in the sidebar footer). No flicker: the server doesn't know the theme, so both drawings render and CSS shows one. */
describe("ThemeButton", () => {
  it("draws the sun and the moon, CSS picks one by the .dark class, and names its action", () => {
    const out = renderToStaticMarkup(h(ThemeButton));
    expect(out).toContain('aria-label="Switch theme"');
    expect(out).toMatch(/data-slot="theme-glyph"[^>]*aria-hidden="true"/);
    expect(out).toContain('class="theme-sun"');
    expect(out).toContain('class="theme-moon"');
    expect(out.match(/class="theme-ray"/g)).toHaveLength(8);
    expect(out.match(/class="theme-star"/g)).toHaveLength(3);
  });
  it("animates only after a press (PRD 0.48): no data-enter on first paint, data-enter after a click", async () => {
    expect(renderToStaticMarkup(h(ThemeGlyph))).not.toContain("data-enter");
    const el = document.createElement("div");
    document.body.append(el);
    const root = createRoot(el);
    await act(async () => root.render(h(ThemeButton)));
    expect(el.querySelector("[data-enter]")).toBeNull();
    await act(async () => el.querySelector("button")!.click());
    expect(el.querySelector('[data-slot="theme-glyph"][data-enter]')).not.toBeNull();
    await act(async () => root.unmount());
  });
  it("the motion uses tokens only and reduced motion keeps a fade", () => {
    const block = css.slice(css.indexOf("/* theme glyph"), css.indexOf("/* end theme glyph */"));
    expect(block).toContain("var(--ease-spring)");
    expect(block).toContain("var(--dur-draw)");
    expect(block).toMatch(/prefers-reduced-motion: reduce\) \{[^}]*\[data-slot="theme-glyph"\][^{]*\{ animation: none !important/);
    expect(block).toContain("var(--sun)");
    expect(block).toContain("var(--moon-star)");
    // the glow is a flat circle that fades (opacity and scale), never a gradient (no gradients, Alvien)
    expect(block).not.toMatch(/gradient/i);
    // reduced motion stops every animation in the glyph, the hover twinkle and ray turn included
    const reduced = block.slice(block.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toContain('[data-slot="theme-glyph"] * { animation: none !important; }');
    expect(block.indexOf("theme-twinkle var(")).toBeLessThan(block.indexOf("@media (prefers-reduced-motion: reduce)"));
  });
});
