import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { AgentCounts } from "./agent-counts";
import { ProjectCard } from "./cards";
import { Count, enterIn, panelCount } from "./count";
import { HomeTiles } from "./home-tiles";
import { html } from "./render.test-util";

// PRD 0.70 §12.8: data that first shows moves. Numbers count up after hydration; the server HTML holds the real value.
const COUNTING = /<span class="inline-grid[^"]*"><span aria-hidden="true" class="invisible col-start-1 row-start-1">/;

describe("data that first shows moves (PRD 12.8)", () => {
  it("a count holds the real, formatted value in the server HTML and counts up after hydration", () => {
    const out = html(h(Count, { value: 1284 }));
    expect(out).toMatch(COUNTING);
    expect(out).toContain('<span class="sr-only">1,284</span>');
    expect(html(h(Count, { value: 1.5, format: (v: number) => `$${v.toFixed(2)}` }))).toContain('<span class="sr-only">$1.50</span>');
  });
  it("Home's tiles, a project card's counts and the agent counts count up", () => {
    const tiles = html(h(HomeTiles, { waitingForYou: 3, working: 2, spentTodayUsd: 1.4 }));
    expect(tiles.match(new RegExp(COUNTING, "g"))).toHaveLength(3);
    expect(tiles).toContain('<span class="sr-only">$1.40</span>');
    expect(html(h(ProjectCard, { href: "/x", name: "Tasks app", waiting: 2, working: 1, killed: false }))).toMatch(COUNTING);
    expect(html(h(AgentCounts, { running: 1, waiting: 2 }))).toMatch(COUNTING);
  });
  it("a list panel's count counts up too, with + when capped, and is empty before the first page", () => {
    expect(html(h("span", null, panelCount(1200, true)))).toContain('<span class="sr-only">1,200+</span>');
    expect(panelCount(undefined)).toBeUndefined();
  });
  it("cards enter in turn, but never a list of more than 20", () => {
    expect(enterIn(3)).toBe("stagger-children");
    expect(enterIn(20)).toBe("stagger-children");
    expect(enterIn(21)).toBe("");
  });
});
