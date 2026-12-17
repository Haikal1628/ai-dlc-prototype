import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = (f: string) => readFileSync(path.join(import.meta.dirname, f), "utf8");

/**
 * Decision 33 step 3 (mockup audit-run-decisions): the sidebar's current item is filled with the main button's flat
 * colour (`action`: dark fill and white text in light, light fill and dark text in dark; no coloured shadow, no
 * gradient), other items are borderless rows with 20 px icons, group names are plain grey text (no uppercase eyebrow),
 * and a count beside an item is text that turns `action-fg` on the current item.
 */
describe("sidebar (decision 33)", () => {
  const s = src("sidebar.tsx");
  it("the current item is the action fill with action-fg text, never a raised bordered row", () => {
    expect(s).toContain("bg-action text-action-fg");
    expect(s).not.toMatch(/border-line bg-raised/);
    expect(s).not.toMatch(/shadow-\[|bg-linear|bg-gradient/);
  });
  it("items carry 20 px icons and no border", () => {
    expect(s).toMatch(/NavGlyph icon=\{n\.icon\} className="size-5 shrink-0"/);
    expect(s).not.toMatch(/rounded-md border px-2\.5/);
  });
  it("group names are plain grey text, not the uppercase eyebrow", () => {
    expect(s).not.toMatch(/className=\{cn\("eyebrow/);
  });
  it("the item marks itself current for its count (group/nav, data-current)", () => {
    expect(s).toContain("group/nav");
    expect(s).toContain("data-current=");
  });
  it("the decisions count is grey text that turns action-fg on the current item, not a filled pill", () => {
    const bar = src("../../features/aidlc/top-bar.tsx");
    const badge = bar.slice(bar.indexOf("export function DecisionBadge"), bar.indexOf("export function KillBanner"));
    expect(badge).not.toContain("CountBadge");
    expect(badge).toContain("group-data-current/nav:text-action-fg");
    expect(badge).toContain('t("bar.navWaiting"');
  });
});
