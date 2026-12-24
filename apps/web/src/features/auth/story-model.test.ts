import { describe, expect, it } from "vitest";
import { STORY_STAGES, STORY_STATUS, SETTLED_MAX, SPOTLIGHT_RADIUS, glowable, tileGrid, settle, spotlight, storyBeats } from "./story-model";
import { authWordsOf } from "./words";

describe("sign-in story panel (PRD 12.4 Halaman masuk)", () => {
  it("the stages and the status lines of one sample run, in order", () => {
    const en = authWordsOf("en");
    expect(STORY_STAGES.map((k) => en[k])).toEqual(["Plan", "Build", "Check", "You decide"]);
    expect(STORY_STATUS.map((k) => en[k])).toEqual(["Planning the change", "Writing the code", "Running the checks", "Waiting for your decision", "Approved, added to the app"]);
  });

  it("one loop lights the stages in turn, asks, closes, rests: about 10 s", () => {
    const beats = storyBeats();
    expect(beats.map((b) => b.status)).toEqual([0, 0, 1, 1, 2, 2, 3, 4, null]);
    expect(beats.map((b) => b.lit)).toEqual([1, 1, 2, 2, 3, 3, 3, 3, 0]);
    expect(beats.map((b) => b.links)).toEqual([0, 1, 1, 2, 2, 3, 3, 3, 0]);
    expect(beats.map((b) => b.decide)).toEqual(["idle", "idle", "idle", "idle", "idle", "idle", "ask", "done", "idle"]);
    const total = beats.reduce((s, b) => s + b.ms, 0);
    expect(total).toBeGreaterThanOrEqual(9000);
    expect(total).toBeLessThanOrEqual(11000);
  });

  it("the grid of rounded tiles (logo v2, PRD 0.71) covers the panel in aligned rows and columns; each cell's resting edge dims toward the text in the lower left (flat per cell, no gradient)", () => {
    const cells = tileGrid(600, 800);
    expect(cells.length).toBeGreaterThan(60);
    // Aligned, not the honeycomb's offset rows: every row starts at the same x, every column at the same y.
    const xs = new Set(cells.map((c) => c.x));
    const ys = new Set(cells.map((c) => c.y));
    expect(xs.size * ys.size).toBe(cells.length);
    expect(Math.min(...cells.map((c) => c.x))).toBeLessThanOrEqual(0);
    expect(Math.max(...cells.map((c) => c.x + c.size))).toBeGreaterThanOrEqual(600);
    expect(Math.max(...cells.map((c) => c.y + c.size))).toBeGreaterThanOrEqual(800);
    const top = cells.reduce((a, b) => (b.cy < a.cy ? b : a));
    const text = cells.reduce((a, b) => (Math.hypot(b.cx - 120, b.cy - 720) < Math.hypot(a.cx - 120, a.cy - 720) ? b : a));
    expect(top.rest).toBeGreaterThan(text.rest);
    for (const c of cells) {
      expect(c.rest).toBeGreaterThanOrEqual(0.02);
      expect(c.rest).toBeLessThanOrEqual(0.12);
    }
    expect(new Set(cells.map((c) => c.id)).size).toBe(cells.length);
  });

  it("spotlight: cells within 170 px grow up to about 1.3x and light their edge, strongest at the pointer; none outside", () => {
    const cells = tileGrid(600, 800);
    const at = cells[30]!;
    const lit = spotlight(cells, at.cx, at.cy);
    expect(lit.get(at.id)!.scale).toBeCloseTo(1.3, 1);
    expect(lit.get(at.id)!.edge).toBeCloseTo(at.clear, 5);
    for (const c of cells) {
      const d = Math.hypot(c.cx - at.cx, c.cy - at.cy);
      if (d >= SPOTLIGHT_RADIUS) expect(lit.has(c.id)).toBe(false);
      else if (d > 0) expect(lit.get(c.id)!.edge).toBeLessThan(c.clear);
    }
    expect(spotlight(cells, -999, -999).size).toBe(0);
  });

  it("near the text the grid stays quiet: no ambient glow there, and the spotlight dims, so the headline keeps its contrast", () => {
    const cells = tileGrid(600, 800);
    const near = cells.reduce((a, b) => (Math.hypot(b.cx - 120, b.cy - 720) < Math.hypot(a.cx - 120, a.cy - 720) ? b : a));
    const far = cells.reduce((a, b) => (b.cy + Math.abs(b.cx - 500) < a.cy + Math.abs(a.cx - 500) ? b : a));
    expect(glowable(near)).toBe(false);
    expect(glowable(far)).toBe(true);
    expect(spotlight(cells, near.cx, near.cy).get(near.id)!.edge).toBeLessThan(0.5);
    expect(spotlight(cells, far.cx, far.cy).get(far.id)!.edge).toBeCloseTo(1, 5);
  });

  it("settled cells: at most 10 stay, the oldest goes first", () => {
    let q: number[] = [];
    let dropped: number | undefined;
    for (let i = 0; i < SETTLED_MAX; i++) ({ q, dropped } = settle(q, i));
    expect(q).toHaveLength(10);
    expect(dropped).toBeUndefined();
    ({ q, dropped } = settle(q, 99));
    expect(q).toHaveLength(10);
    expect(dropped).toBe(0);
    expect(q.at(-1)).toBe(99);
  });
});
