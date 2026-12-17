import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThemeButton } from "./theme-button";

/** Decision 33 (Alvien, 17 Dec: the theme in the top bar and in the sidebar footer). No flicker: the server doesn't know the theme, so both icons render and CSS shows one. */
describe("ThemeButton", () => {
  it("renders both icons, CSS picks one by the .dark class, and names its action", () => {
    const out = renderToStaticMarkup(h(ThemeButton));
    expect(out).toContain('aria-label="Switch theme"');
    expect(out).toMatch(/data-icon="light"[^>]*class="[^"]*hidden[^"]*dark:inline/);
    expect(out).toMatch(/data-icon="dark"[^>]*class="[^"]*dark:hidden/);
  });
});
