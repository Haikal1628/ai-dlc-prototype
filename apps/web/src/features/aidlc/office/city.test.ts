import { describe, expect, it } from "vitest";
import { FLOOR } from "../office-layout";
import { houses, NEIGHBOURS, ROAD, STREET } from "./city";

const seeded = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const all = Object.entries(NEIGHBOURS);

describe("the tower's neighbourhood (PRD §12.12.7a)", () => {
  it("only the north side, across the road, rises above our floor", () => {
    const tall = all.filter(([, n]) => STREET + n.h > 0).map(([k]) => k);
    expect(tall.sort()).toEqual(["ayala", "gayanti", "gayantiOffice", "mercure"]);
    for (const k of tall) expect(NEIGHBOURS[k as keyof typeof NEIGHBOURS].at[0]).toBeGreaterThan(ROAD.x1);
  });

  it("the Trans building stands south of the tower, the two offices east of it, none of them in the road", () => {
    expect(NEIGHBOURS.trans.at[1]).toBeLessThan(FLOOR.cx - FLOOR.r);
    for (const n of [NEIGHBOURS.datacomm, NEIGHBOURS.orange]) { expect(n.at[2]).toBeGreaterThan(FLOOR.r); expect(n.at[1]).toBeLessThan(ROAD.x0); }
  });

  it("houses are low, the same every time, and keep out of the road and the other buildings", () => {
    const h = houses(seeded());
    expect(h).toEqual(houses(seeded()));
    expect(h.length).toBeGreaterThan(1000);
    expect(Math.max(...h.map((x) => x.h))).toBeLessThan(10);
    expect(h.filter((x) => x.x + x.w / 2 > ROAD.x0 && x.x - x.w / 2 < ROAD.x1)).toEqual([]);
    expect(all.flatMap(([k, n]) => h.filter((x) => x.x > n.at[0] && x.x < n.at[1] && x.z > n.at[2] && x.z < n.at[3]).map(() => k))).toEqual([]);
  });
});
