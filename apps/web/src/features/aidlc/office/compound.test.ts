import { describe, expect, it } from "vitest";
import { FLOOR, frontZ } from "../office-layout";
import { ROAD, houses, streetTrees } from "./city";
import { DRIVE, GARDEN, LOW, PALMS, PARKING, gardenTrees, offFront } from "./garden";
import { LOWBLOCKS, NEIGHBOURS } from "./neighbours";
import { onRoad } from "./road-plan";

const PAVEMENT = ROAD.x0 - 4;
const within = (x: number, z: number, [x0, x1, z0, z1]: readonly [number, number, number, number], m = 0) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;
/** On our tower's own footprint, `m` metres round it included. */
const onTower = (x: number, z: number, m = 0) => (x > FLOOR.cx && x < FLOOR.x1 + m && z > -FLOOR.r - m && z < frontZ(x) + m) || Math.hypot(x - FLOOR.cx, z - FLOOR.cz) < FLOOR.r + m;
const buildings = [...Object.entries(NEIGHBOURS), ...Object.entries(LOW)];

describe("the compound and its garden (PRD 12.12.7a)", () => {
  it("the garden lies between the tower and the road's pavement, and the driveway beside it", () => {
    expect(GARDEN.x0).toBeGreaterThan(FLOOR.x1);
    expect(GARDEN.x1).toBeLessThan(PAVEMENT);
    expect(DRIVE[2]).toBeGreaterThan(GARDEN.z1);
    expect(DRIVE[3]).toBeLessThan(NEIGHBOURS.datacomm.at[2]);
  });

  it("one even row of small round trees stands along the road, taller ones behind it", () => {
    const round = gardenTrees().filter((t) => t.kind === "round"), front = round.filter((t) => t.x > 29.5).sort((a, b) => a.z - b.z), gaps = front.slice(1).map((t, i) => t.z - front[i]!.z), behind = round.filter((t) => t.x <= 29.5);
    expect(front).toHaveLength(17);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.6);
    expect(Math.min(...front.map((t) => t.z))).toBeGreaterThan(GARDEN.z0);
    expect(Math.max(...front.map((t) => t.z))).toBeLessThan(GARDEN.z1);
    expect(Math.min(...behind.map((t) => t.h))).toBeGreaterThan(Math.min(...front.map((t) => t.h)));
  });

  it("no tree stands on the road, in a building, on the tower or where cars drive", () => {
    const trees = [...gardenTrees(), ...streetTrees().filter((t) => !t.y), ...PALMS.map(([x, z]) => ({ x, z }))];
    expect(trees.filter((t) => t.x > PAVEMENT + 1.6 && t.x < ROAD.x1 + 3)).toEqual([]);
    expect(trees.filter((t) => onTower(t.x, t.z, 1))).toEqual([]);
    expect(trees.filter((t) => within(t.x, t.z, DRIVE))).toEqual([]);
    expect(buildings.flatMap(([k, b]) => trees.filter((t) => within(t.x, t.z, b.at)).map((t) => `${k} ${t.x} ${t.z}`))).toEqual([]);
  });

  it("no building, house or tree stands on any road, ramp or deck", () => {
    const edge = ([x0, x1, z0, z1]: readonly [number, number, number, number]) => Array.from({ length: 81 }, (_, i) => [x0 + ((x1 - x0) * (i % 9)) / 8, z0 + ((z1 - z0) * Math.floor(i / 9)) / 8] as const);
    let s = 7;
    const homes = houses(() => (s = (s * 16807) % 2147483647) / 2147483647);
    expect([...buildings.map(([k, b]) => [k, b.at] as const), ...LOWBLOCKS.map(([r], i) => [`block ${i}`, r] as const)].filter(([, r]) => edge(r).some(([x, z]) => onRoad(x, z))).map(([k]) => k)).toEqual([]);
    expect(homes.filter((h) => edge([h.x - h.w / 2, h.x + h.w / 2, h.z - h.d / 2, h.z + h.d / 2]).some(([x, z]) => onRoad(x, z)))).toEqual([]);
    expect([...gardenTrees(), ...streetTrees().filter((t) => !t.y)].filter((t) => onRoad(t.x, t.z, 1))).toEqual([]);
  });

  it("the plants on the unfinished base stand on its top deck", () => {
    const up = streetTrees().filter((t) => t.y);
    expect(up.length).toBeGreaterThan(20);
    for (const t of up) { expect(within(t.x, t.z, NEIGHBOURS.base.at)).toBe(true); expect(t.y).toBe(NEIGHBOURS.base.h); }
  });

  it("no two buildings stand in each other, no house in one of them, and no car is parked in one", () => {
    const hit = buildings.flatMap(([a, p], i) => buildings.slice(i + 1).filter(([, q]) => p.at[0] < q.at[1] && q.at[0] < p.at[1] && p.at[2] < q.at[3] && q.at[2] < p.at[3]).map(([b]) => `${a} ${b}`));
    expect(hit).toEqual([]);
    let s = 7;
    const homes = houses(() => (s = (s * 16807) % 2147483647) / 2147483647);
    expect(buildings.flatMap(([k, b]) => homes.filter((h) => within(h.x, h.z, b.at)).map(() => k))).toEqual([]);
    expect(PARKING.filter(([x, z]) => onTower(x, z, 1) || buildings.some(([, b]) => within(x, z, b.at, 0.8)))).toEqual([]);
  });

  it("the clipped bed follows the tower's curve at the same distance", () => {
    for (const x of [4, 7, 10, 12.5]) { const p = offFront(x, 3), near = Math.min(...Array.from({ length: 400 }, (_, i) => { const u = x - 4 + i * 0.02; return Math.hypot(p.x - u, p.z - frontZ(u)); })); expect(near).toBeCloseTo(3, 1); }
  });
});
