import { beforeEach, describe, expect, it, vi } from "vitest";
import { OVERVIEW } from "./office-camera";
import { EXTENT, INTRO_SECONDS, cutAt, introAt, introShot, introStart, project, safeArea, skinAt } from "./office-intro";
import { FLOOR, TOWER } from "./office-layout";

const steps = Array.from({ length: 101 }, (_, i) => i / 100);

describe("the drone's way in (PRD 12.12.7a)", () => {
  it("starts with the whole tower free of the bars, on any window, tilted 35 degrees down", () => {
    for (const [w, h] of [[1280, 720], [1280, 800], [1440, 900], [1920, 1080], [2560, 1080]] as const) {
      const s = introStart(w, h), safe = safeArea(w, h), at = EXTENT.map((p) => project(s, p, w, h));
      for (const { x, y } of at) {
        expect(x, `${w} by ${h}`).toBeGreaterThanOrEqual(safe.x0 - 0.5); expect(x, `${w} by ${h}`).toBeLessThanOrEqual(safe.x1 + 0.5);
        expect(y, `${w} by ${h}`).toBeGreaterThanOrEqual(safe.y0 - 0.5); expect(y, `${w} by ${h}`).toBeLessThanOrEqual(safe.y1 + 0.5);
      }
      const d = s.pos.map((v, i) => v - s.look[i]!), long = Math.hypot(...d);
      expect((Math.asin(d[1]! / long) * 180) / Math.PI).toBeCloseTo(35, 5);
      // Large enough to be the picture: most of the free height, or as wide as it may be.
      const ys = at.map((p) => p.y);
      expect((Math.max(...ys) - Math.min(...ys)) / (safe.y1 - safe.y0)).toBeGreaterThan(0.7);
    }
  });
  it("goes in one move, nearer all the way, always looking at the building, to the office's approved top view", () => {
    const from = introStart(1440, 900), way = steps.map((p) => introShot(from, p));
    const far = way.map((s) => Math.hypot(...s.pos.map((v, i) => v - s.look[i]!)));
    for (let i = 1; i < far.length; i++) expect(far[i]).toBeLessThan(far[i - 1]!);
    for (const s of way) { expect(s.look[0]).toBeGreaterThan(FLOOR.cx - FLOOR.r); expect(s.look[0]).toBeLessThan(FLOOR.x1); expect(Math.abs(s.look[2])).toBeLessThan(10); }
    for (const [a, b] of [[way[0]!, from], [way.at(-1)!, OVERVIEW]] as const) {
      expect(a.fov).toBeCloseTo(b.fov, 6);
      for (const i of [0, 1, 2]) { expect(a.pos[i]).toBeCloseTo(b.pos[i]!, 6); expect(a.look[i]).toBeCloseTo(b.look[i]!, 6); }
    }
  });
  it("cuts the floors above ours off, top first, before the drone is there; our own outside goes last", () => {
    expect(cutAt(0)).toBeGreaterThan(TOWER.column);
    const cut = steps.map(cutAt), skin = steps.map(skinAt);
    for (let i = 1; i < cut.length; i++) { expect(cut[i]).toBeLessThanOrEqual(cut[i - 1]!); expect(skin[i]).toBeLessThanOrEqual(skin[i - 1]!); }
    expect(cutAt(0.8)).toBeCloseTo(TOWER.over, 6);
    expect(cutAt(1)).toBeCloseTo(TOWER.over, 6);
    // The room is never seen through its outside while floors still stand on it.
    for (const p of steps) if (cutAt(p) > TOWER.over + TOWER.floor) expect(skinAt(p)).toBe(1);
    expect(skinAt(1)).toBe(0);
  });
  it("is timed by the frames drawn: from standing still to standing still", () => {
    expect([introAt(0), introAt(INTRO_SECONDS), introAt(60)]).toEqual([0, 1, 1]);
    expect(introAt(INTRO_SECONDS / 2)).toBeCloseTo(0.5, 6);
    expect(introAt(0.1)).toBeLessThan(0.01);
  });
});

describe("once a session", () => {
  beforeEach(() => vi.resetModules());
  const kept = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
  it("due until it has flown, also after the page loads again", async () => {
    const store = kept(), one = await import("./office-intro");
    expect(one.introDue(() => store)).toBe(true);
    one.introSeen(() => store);
    expect(one.introDue(() => store)).toBe(false);
    vi.resetModules();
    const two = await import("./office-intro");
    expect(two.introDue(() => store)).toBe(false);
    expect(two.introDue(kept)).toBe(true);
  });
  it("where the browser keeps nothing: once on this page", async () => {
    const m = await import("./office-intro"), none = () => { throw new Error("blocked"); };
    expect(m.introDue(none)).toBe(true);
    m.introSeen(none);
    expect(m.introDue(none)).toBe(false);
  });
});
