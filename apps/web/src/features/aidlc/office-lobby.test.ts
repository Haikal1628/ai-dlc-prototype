import { describe, expect, it } from "vitest";
import { CABINETS, CORNERS, GUARD, LOBBY, liftSpot, onFloor } from "./office-layout";
import { GREET, SPILL, greeting, guardAt, spillAt } from "./office-lobby";

const times = (to: number, step = 0.05) => Array.from({ length: Math.floor(to / step) }, (_, i) => i * step);
const inBox = (p: { x: number; z: number }, x0: number, x1: number, z0: number, z1: number) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1;

describe("the dispenser tips over and the cleaner comes (PRD §12.12.7, §12.12.7a)", () => {
  const all = times(SPILL.end).map((t) => ({ t, f: spillAt(t)! }));
  const seen = all.filter((x) => x.f.cleaner);

  it("nothing before the click and nothing once the cleaner's lift has closed", () => {
    expect(spillAt(-0.1)).toBeNull();
    expect(spillAt(SPILL.end)).toBeNull();
    expect(all.every((x) => x.f)).toBe(true);
  });

  it("the cleaner comes and goes by the east lift, and only after the water is out", () => {
    const car = liftSpot(1).inside;
    expect(seen[0]!.t).toBeGreaterThan(SPILL.fall);
    expect(seen[0]!.f.cleaner).toMatchObject(car);
    expect(seen.at(-1)!.f.cleaner).toMatchObject({ ...car, act: "ride" });
  });

  it("walks on the floor, through no furniture, without a jump", () => {
    seen.forEach(({ t, f }, i) => {
      const c = f.cleaner!, at = `${t.toFixed(2)} s at ${c.x.toFixed(2)},${c.z.toFixed(2)}`;
      expect(onFloor(c, 0.25), at).toBe(true);
      expect(inBox(c, 12.45, 15.15, -3.1, -1.9), `bar, ${at}`).toBe(false);
      expect(inBox(c, 9.2, 11.6, -0.75, 0.75), `table tennis, ${at}`).toBe(false);
      expect(Math.hypot(c.x - CORNERS.water.x, c.z - CORNERS.water.z), `dispenser, ${at}`).toBeGreaterThan(0.42);
      expect(Math.hypot(c.x - CABINETS.x, c.z - CABINETS.z), `cabinets, ${at}`).toBeGreaterThan(0.7);
      const before = seen[i - 1]?.f.cleaner;
      if (before) expect(Math.hypot(c.x - before.x, c.z - before.z), `jump, ${at}`).toBeLessThan(0.1);
    });
  });

  it("the dispenser is up again before the mopping, little water left, and the floor is dry before the cleaner leaves", () => {
    const mop = all.filter((x) => x.f.cleaner?.act === "mop");
    expect(mop.length).toBeGreaterThan(60);
    expect(mop.every((x) => x.f.tip === 0 && x.f.water < 0.5)).toBe(true);
    expect(all.filter((x) => x.t > mop.at(-1)!.t + 0.05).every((x) => x.f.puddle === 0)).toBe(true);
    expect(Math.max(...all.map((x) => x.f.puddle))).toBe(1);
  });

  it("the wet floor sign stands while the floor is mopped, and goes with the cleaner", () => {
    expect(all.filter((x) => x.f.cleaner?.act === "mop" && x.t > SPILL.mop + 0.3 && x.t < SPILL.dry - 0.3).every((x) => x.f.sign === 1)).toBe(true);
    expect(all.filter((x) => x.t < SPILL.mop - 0.3 || x.t > SPILL.dry + 0.3).every((x) => x.f.sign === 0)).toBe(true);
  });
});

describe("the guard by the lifts (PRD §12.12.7a)", () => {
  it("stands beside the lifts, takes a few steps now and then, always in the lobby and never in front of a lift", () => {
    const at = times(60, 0.1).map(guardAt);
    expect(at[0]).toMatchObject({ x: GUARD.x, z: GUARD.z, walking: false });
    expect(at.some((g) => g.walking)).toBe(true);
    for (const g of at) { expect(onFloor(g, 0.25)).toBe(true); expect(g.x).toBeGreaterThan(liftSpot(1).out.x + 0.9); expect(g.z).toBeGreaterThan(LOBBY.doors); }
  });

  it("a greeting turns to the guest and back, with one nod in between", () => {
    expect(greeting(0).turn).toBe(0);
    expect(greeting(GREET / 2)).toMatchObject({ turn: 1 });
    expect(greeting(GREET / 2).nod).toBeGreaterThan(0.2);
    expect(greeting(GREET)).toEqual({ turn: 0, nod: 0, talk: false });
    expect(greeting(GREET + 5)).toEqual({ turn: 0, nod: 0, talk: false });
  });
});
