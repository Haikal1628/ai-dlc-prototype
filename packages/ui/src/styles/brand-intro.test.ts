import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.resolve(__dirname, "base.css"), "utf8").replace(/\r\n/g, "\n");

// Logo v2's opening motion (PRD 0.71, decision 33 item 7): the tile fades and grows in (`enter`), then the decision dot
// is cut out (`pop`). Tokens only; reduced motion draws the logo whole (no rule outside no-preference).
describe("the logo's opening motion", () => {
  it("the tile enters, then the dot's hole opens, from tokens, only without reduced motion", () => {
    expect(css).toContain("@keyframes brand-tile-in { from { opacity: 0; transform: scale(0.6); } }");
    expect(css).toContain("@keyframes brand-cut { from { transform: scale(0); } }");
    const block = /@media \(prefers-reduced-motion: no-preference\) \{\n {2}\[data-brand-intro\] \[data-brand-tile\] \{[^}]*\}\n {2}\[data-brand-intro\] \[data-brand-hole\] \{[^}]*\}\n\}/.exec(css)?.[0];
    expect(block).toBeTruthy();
    expect(block).toContain("animation: brand-tile-in var(--dur-enter) var(--ease-out) both;");
    expect(block).toContain("animation: brand-cut var(--dur-pop) var(--ease-out) var(--dur-enter) both;");
    expect(block!.match(/transform-box: fill-box; transform-origin: center;/g)).toHaveLength(2);
  });
});
