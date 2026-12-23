import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WarningIcon } from "../ui/icons";
import { StateArt, type StateArtKind } from "./state-art";
import { EmptyState, ErrorState } from "./states";

const KINDS: StateArtKind[] = ["projects", "waits", "request", "members", "search", "error", "missing"];
const css = readFileSync(path.resolve(import.meta.dirname, "../styles/base.css"), "utf8").replace(/\r\n/g, "\n");

describe("the pictures of empty and failed states (PRD 12.7)", () => {
  it("each is decoration without words, and moves by a class base.css knows", () => {
    for (const kind of KINDS) {
      const out = html(h(StateArt, { kind }));
      expect(out, kind).toContain('aria-hidden="true"');
      expect(out, kind).not.toContain("<text");
      const moves = [...out.matchAll(/class="(art-[a-z]+)"/g)].map((m) => m[1]!);
      expect(moves.length, kind).toBeGreaterThan(0);
      for (const m of moves) expect(css, m).toContain(`.${m} {`);
    }
  });
  it("nothing moves outside the no-preference block", () => {
    const start = css.indexOf("@media (prefers-reduced-motion: no-preference) {\n  .art-land"), end = css.indexOf("\n}\n", start);
    expect(start).toBeGreaterThan(0);
    expect(css.slice(0, start) + css.slice(end)).not.toMatch(/animation: art-/);
  });
  it("takes the icon's place; without one the icon stays", () => {
    const art = h(StateArt, { kind: "error" });
    expect(html(h(EmptyState, { icon: WarningIcon, title: "t", description: "d", art }))).not.toContain("size-10");
    expect(html(h(ErrorState, { title: "t", cause: "c", art }))).not.toContain("size-10");
    expect(html(h(EmptyState, { icon: WarningIcon, title: "t", description: "d" }))).toContain("size-10");
  });
});
