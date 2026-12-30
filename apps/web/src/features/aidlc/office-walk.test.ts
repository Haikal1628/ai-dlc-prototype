import { describe, expect, it } from "vitest";
import { CABINETS, CORNERS, DESKS, GLASS, LIFTS, RACK, READING_LAMP, STROLL, TABLE, WAIT_SHELF, deskSeat, floorOutline, frontZ, onFloor, tableSeat, type Corner } from "./office-layout";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "./office-model";
import { along, bubbleOf, facing, pathLength, reroute, route, spotOf, type Pt, type Spot } from "./office-walk";

/** Walking between places (PRD §12.12.3, 12.12.4): a pure route over the floor, never through a desk, the table or glass. */
const AGENTS = OFFICE_WHO.filter((w) => w !== "owner" && w !== "approver") as Exclude<OfficeWho, "owner" | "approver">[];
const SPOTS: Spot[] = [
  ...AGENTS.map((who) => ({ kind: "desk", who }) as const),
  ...OFFICE_WHO.map((who) => ({ kind: "table", who }) as const),
  { kind: "console" }, { kind: "lift" }, { kind: "shelf" }, { kind: "cabinet" }, ...AGENTS.map((who) => ({ kind: "beside", who }) as const),
  ...(Object.keys(CORNERS) as Corner[]).flatMap((at) => CORNERS[at].spots.map((_, n) => ({ kind: "corner", at, n }) as const)), { kind: "stroll", n: 0 }, { kind: "stroll", n: 1 },
];
const near = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z) < 1e-6;
/** The closest a segment comes to a point. */
function segDist(a: Pt, b: Pt, p: Pt): number {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
  const u = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
  return Math.hypot(a.x + u * dx - p.x, a.z + u * dz - p.z);
}
/** Whether a segment crosses the glass room's walls: the front from the gap's edge to the right wall, and the left side. */
function crossesGlass(a: Pt, b: Pt): boolean {
  const front = (z: number) => (a.z - z) * (b.z - z) < 0;
  if (front(GLASS.z1)) { const u = (GLASS.z1 - a.z) / (b.z - a.z), x = a.x + u * (b.x - a.x); if (x > GLASS.x0 + 0.9 && x < GLASS.x1) return true; }
  if ((a.x - GLASS.x0) * (b.x - GLASS.x0) < 0) { const u = (GLASS.x0 - a.x) / (b.x - a.x), z = a.z + u * (b.z - a.z); if (z > GLASS.z0 && z < GLASS.z1) return true; }
  return false;
}
const seatOf = (s: Spot): Pt | null => s.kind === "table" ? tableSeat(s.who) : null;

/** The piece of furniture a point is in, if any. */
const BOXES: [string, { x: number; z: number; ry: number }, number, number][] = [
  ...Object.entries(DESKS).map(([w, d]) => [w, d, 0.95, 0.43] as [string, typeof d, number, number]),
  ["rack", { ...RACK, ry: 0 }, 0.4, 0.4], ["shelf", WAIT_SHELF, 0.8, 0.25], ["archive", { ...CABINETS, ry: 0 }, 0.65, 0.3],
  // The corners' furniture as it is built (office/corners.ts, cooler.ts).
  ["arcade", CORNERS.arcade, 0.45, 0.6], ["foosball", CORNERS.foosball, 0.72, 0.62], ["table tennis", CORNERS.pingpong, 1.1, 0.65],
  ["pantry", { x: 13.65, z: -4.66, ry: 0 }, 1.4, 0.35], ["bar", { x: 13.8, z: -2.75, ry: 0 }, 1.2, 0.2], ["dispenser", CORNERS.water, 0.22, 0.25],
  ["bookshelf", CORNERS.reading, 0.65, 0.16], ["lamp", { ...READING_LAMP, ry: 0 }, 0.2, 0.2],
];
const furniture = (p: Pt): string | undefined => BOXES.find(([, c, hw, hd]) => {
  const dx = p.x - c.x, dz = p.z - c.z, k = Math.cos(c.ry), n = Math.sin(c.ry);
  return Math.abs(dx * k - dz * n) < hw && Math.abs(dx * n + dz * k) < hd;
})?.[0];

describe("office routes (PRD §12.12.4)", () => {
  it("start where the walker is and end where they go, for every pair of places", () => {
    for (const a of SPOTS) for (const b of SPOTS) {
      const p = route(a, b);
      expect(near(p[0]!, spotOf(a))).toBe(true);
      expect(near(p.at(-1)!, spotOf(b))).toBe(true);
    }
  });

  it("go around the round table: only the legs to or from a chair come near it", () => {
    for (const a of SPOTS) for (const b of SPOTS) {
      const p = route(a, b), sa = seatOf(a), sb = seatOf(b);
      for (let i = 1; i < p.length; i++) {
        const touchesSeat = (sa && (near(p[i - 1]!, sa) || near(p[i]!, sa))) || (sb && (near(p[i - 1]!, sb) || near(p[i]!, sb)));
        if (touchesSeat) continue;
        expect(segDist(p[i - 1]!, p[i]!, TABLE), `${JSON.stringify(a)} -> ${JSON.stringify(b)} leg ${i}`).toBeGreaterThanOrEqual(2.0);
      }
    }
  });

  it("never walk through the QA glass room's walls: in and out by its gap", () => {
    for (const a of SPOTS) for (const b of SPOTS) {
      const p = route(a, b);
      for (let i = 1; i < p.length; i++) expect(crossesGlass(p[i - 1]!, p[i]!), `${JSON.stringify(a)} -> ${JSON.stringify(b)}`).toBe(false);
    }
  });

  it("sent elsewhere on the way: by the way they are on, never across the furniture or the glass, and not much longer than starting there", () => {
    const bad = new Set<string>();
    for (const a of SPOTS) for (const b of SPOTS) {
      const path = route(a, b), l = pathLength(path);
      if (l < 1) continue;
      for (const part of [0.15, 0.5, 0.85]) for (const c of [SPOTS[1]!, SPOTS[4]!, SPOTS[9]!, a]) {
        const p = reroute({ from: a, to: b, path, d: l * part }, c), here = along(path, l * part), end = spotOf(c), all = pathLength(p);
        const id = `${JSON.stringify(a)} -> ${JSON.stringify(b)} at ${part} to ${JSON.stringify(c)}`;
        if (Math.hypot(p[0]!.x - here.x, p[0]!.z - here.z) > 1e-6 || Math.hypot(p.at(-1)!.x - end.x, p.at(-1)!.z - end.z) > 1e-6) bad.add(`${id}: wrong ends`);
        if (all > Math.min(l * part + pathLength(route(a, c)), l * (1 - part) + pathLength(route(b, c))) + 1e-6) bad.add(`${id}: a detour`);
        for (let i = 1; i < p.length; i++) if (crossesGlass(p[i - 1]!, p[i]!)) bad.add(`${id}: through the glass`);
        for (let d = 0; d <= all; d += 0.2) { const q = along(p, d); if (furniture(q)) bad.add(`${id}: through ${furniture(q)}`); }
      }
    }
    expect([...bad]).toEqual([]);
  });

  it("never walk through a desk, the rack, the waiting shelf or the archive", () => {
    const hits = new Set<string>();
    for (const a of SPOTS) for (const b of SPOTS) {
      const p = route(a, b), l = pathLength(p);
      for (let d = 0; d <= l; d += 0.1) { const name = furniture(along(p, d)); if (name) hits.add(`${JSON.stringify(a)} -> ${JSON.stringify(b)} through ${name}`); }
    }
    expect([...hits]).toEqual([]);
  });

  it("someone handing a folder over stands beside the sitter, clear of their chair, turned to them", () => {
    for (const who of AGENTS) {
      const at = spotOf({ kind: "beside", who }), seat = deskSeat(who), ry = facing({ kind: "beside", who });
      const d = Math.hypot(at.x - seat.x, at.z - seat.z);
      expect(d).toBeGreaterThan(0.6);
      expect(d).toBeLessThan(1);
      expect(at.x - Math.sin(ry) * d).toBeCloseTo(seat.x);
      expect(at.z - Math.cos(ry) * d).toBeCloseTo(seat.z);
      expect(onFloor(at, 0.3)).toBe(true);
    }
  });

  it("the lift is the only way in: out of the car, along the corridor in front of the glass room, then into the room", () => {
    const lift = spotOf({ kind: "lift" });
    expect(lift.x).toBe(LIFTS[0]);
    const p = route({ kind: "lift" }, { kind: "table", who: "owner" });
    // Straight out of the car first, then west along the corridor.
    expect(p[1]!.x).toBeCloseTo(lift.x);
    expect(p[1]!.z).toBeGreaterThan(lift.z);
    expect(p[2]!.x).toBeLessThan(p[1]!.x);
    const back = route({ kind: "table", who: "owner" }, { kind: "lift" });
    const r6 = (q: Pt) => [+q.x.toFixed(6), +q.z.toFixed(6)];
    expect(back.map(r6)).toEqual(p.slice().reverse().map(r6));
  });

  it("from the lift to a back-row desk west of the glass room, a walker goes past the glass room's front corner", () => {
    const p = route({ kind: "lift" }, { kind: "desk", who: "planner" });
    expect(p.some((q) => near(q, { x: 2.6, z: -0.7 }))).toBe(true);
  });

  it("every leg stays on the floor of level 14", () => {
    for (const a of SPOTS) for (const b of SPOTS) for (const q of route(a, b)) expect(onFloor(q, 0.3), `${JSON.stringify(a)} -> ${JSON.stringify(b)} at ${q.x},${q.z}`).toBe(true);
  });

  it("from a desk a walker first steps back from it, and reaches a desk from the front", () => {
    const p = route({ kind: "desk", who: "builder" }, { kind: "desk", who: "planner" });
    const from = deskSeat("builder"), to = deskSeat("planner");
    expect(p[1]!.x).toBeCloseTo(from.x);
    expect(p[1]!.z).toBeGreaterThan(from.z);
    expect(p.at(-2)!.x).toBeCloseTo(to.x);
  });

  it("to a corner: past the arcade to the foosball, along the hall to the pantry, by the shelf to the armchair; between two of one corner straight there", () => {
    const via = (from: Spot, to: Spot, p: Pt) => route(from, to).some((q) => near(q, p));
    const foos = { kind: "corner", at: "foosball", n: 1 } as const, sip = { kind: "corner", at: "coffee", n: 1 } as const, chair = { kind: "corner", at: "reading", n: 0 } as const;
    const take = { kind: "corner", at: "reading", n: 1 } as const, brew = { kind: "corner", at: "coffee", n: 0 } as const, water = { kind: "corner", at: "water", n: 0 } as const;
    expect(via({ kind: "desk", who: "planner" }, foos, { x: -7.55, z: -2.2 })).toBe(true);
    expect(via({ kind: "desk", who: "qa" }, sip, { x: 12.1, z: -3.6 })).toBe(true);
    expect(via({ kind: "desk", who: "qa" }, chair, spotOf(take))).toBe(true);
    expect(route(brew, sip)).toHaveLength(2);
    expect(route(water, brew)).toHaveLength(3); // round the hall's corner, not back to the room
    // Whoever plays stands turned to their opponent, the reader before the shelf to it.
    for (const at of ["foosball", "pingpong"] as const) {
      const [a, b] = [spotOf({ kind: "corner", at, n: 0 }), spotOf({ kind: "corner", at, n: 1 })], ry = facing({ kind: "corner", at, n: 0 });
      expect(-Math.sin(ry) * (b.x - a.x)).toBeGreaterThan(0.5);
      expect(-Math.sin(facing({ kind: "corner", at, n: 1 })) * (a.x - b.x)).toBeGreaterThan(0.5);
    }
  });

  it("the stroll goes between the desks and past the table, and back to the desk it started from", () => {
    const [a, b] = STROLL.map((_, n) => ({ kind: "stroll", n }) as const), desk = { kind: "desk", who: "planner" } as const;
    const all = [route(desk, a!), route(a!, b!), route(b!, desk)];
    expect(all.reduce((n, p) => n + pathLength(p), 0)).toBeGreaterThan(15);
  });

  it("the same place is no walk", () => {
    expect(route({ kind: "desk", who: "qa" }, { kind: "desk", who: "qa" })).toHaveLength(1);
  });
});

describe("floor 14 (PRD §12.12.7a, mockup tower7)", () => {
  it("a half-circle at the west end, a front that bulges past the table, a straight lobby front at the east end", () => {
    expect(frontZ(-6)).toBeCloseTo(5.4);
    expect(frontZ(-11.4)).toBeCloseTo(0);
    expect(frontZ(4)).toBeGreaterThan(6);
    expect(frontZ(14)).toBeCloseTo(1.5);
    expect(frontZ(20)).toBe(1.5);
    const o = floorOutline();
    expect(o[0]).toMatchObject({ x: expect.closeTo(-6, 5), z: expect.closeTo(5.4, 5) });
    expect(o.at(-1)).toMatchObject({ x: expect.closeTo(-6, 5), z: expect.closeTo(5.4, 5) });
  });

  it("every desk, chair, corner, the rack, the waiting shelf and the lifts stand on the floor", () => {
    const things = [
      ...Object.values(DESKS), ...SPOTS.filter((s) => s.kind !== "lift").map(spotOf), RACK, WAIT_SHELF, TABLE,
      ...Object.values(CORNERS).flatMap((c) => [c, ...c.spots]), ...LIFTS.map((x) => ({ x, z: -1.5 })),
    ];
    for (const t of things) expect(onFloor(t, 0.25), `${t.x},${t.z}`).toBe(true);
  });

  it("no corner's furniture sits on a desk, the round table or another corner", () => {
    const corners = Object.entries(CORNERS);
    for (const [k, c] of corners) {
      for (const d of Object.values(DESKS)) expect(Math.hypot(c.x - d.x, c.z - d.z), k).toBeGreaterThan(1.6);
      expect(Math.hypot(c.x - TABLE.x, c.z - TABLE.z), k).toBeGreaterThan(TABLE.r + 2);
      for (const [k2, c2] of corners) if (k2 !== k) expect(Math.hypot(c.x - c2.x, c.z - c2.z), `${k}/${k2}`).toBeGreaterThan(1.8);
    }
  });

  it("the System Analyst and Solution Architect desks moved west with the arcade beside them (mockup gr −5.4, Qy −3.3)", () => {
    expect(DESKS.planner.x).toBe(-5.4);
    expect(DESKS.architect.x).toBe(-3.3);
    expect(CORNERS.arcade.x).toBeLessThan(DESKS.planner.x - 1.5);
  });
});

describe("walking along a route", () => {
  const p: Pt[] = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 4 }];
  it("measures the route and places the walker by distance, facing where they go", () => {
    expect(pathLength(p)).toBe(7);
    expect(along(p, 0)).toMatchObject({ x: 0, z: 0, done: false });
    expect(along(p, 1.5)).toMatchObject({ x: 1.5, z: 0 });
    const turn = along(p, 5);
    expect(turn.x).toBeCloseTo(3);
    expect(turn.z).toBeCloseTo(2);
    // Facing +z: a body faces −z at heading 0 (the desks' ry), so moving +z is π.
    expect(Math.abs(turn.heading)).toBeCloseTo(Math.PI);
    expect(along(p, 1).heading).toBeCloseTo(-Math.PI / 2);
    expect(along(p, 99)).toMatchObject({ x: 3, z: 4, done: true });
  });
});

describe("the speech bubble (PRD §12.12.3, 12.12.7)", () => {
  const base = (o: Partial<Record<OfficeWho, OfficeScene["who"][OfficeWho]>> = {}): OfficeScene => ({
    stage: "g1", light: false, turn: "owner", chair: "owner", shelved: false, table: "turn", ci: "off", release: "off",
    who: Object.fromEntries(OFFICE_WHO.map((w) => [w, o[w] ?? { place: "out", doing: "idle" }])) as OfficeScene["who"],
  });
  it("one bubble: the newest line of the log said by someone at the round table or the checks' console", () => {
    const scene = base({ owner: { place: "table", doing: "wait" }, planner: { place: "table", doing: "wait" }, builder: { place: "desk", doing: "work" } });
    const b = bubbleOf(scene, {
      planner: { recent: [{ text: "Goal baseline ready: 4 goals", at: 200 }] },
      builder: { recent: [{ text: "Wrote the date filter", at: 300 }] },
      owner: { recent: [{ text: "Asked for a date filter", at: 100 }] },
    });
    expect(b).toEqual({ who: "planner", text: "Goal baseline ready: 4 goals", key: "planner:200:Goal baseline ready: 4 goals" });
  });
  it("nobody at the table or the console, or nothing in the log: no bubble (never made-up talk)", () => {
    expect(bubbleOf(base({ builder: { place: "desk", doing: "work" } }), { builder: { recent: [{ text: "x", at: 1 }] } })).toBeNull();
    expect(bubbleOf(base({ planner: { place: "table", doing: "wait" } }), {})).toBeNull();
    expect(bubbleOf(base({ planner: { place: "table", doing: "wait" } }), { planner: { recent: [] } })).toBeNull();
  });
  it("the Software Engineer at the console speaks the checks' line", () => {
    const b = bubbleOf(base({ builder: { place: "console", doing: "work" } }), { builder: { recent: [{ text: "All checks passed.", at: 5 }] } });
    expect(b?.who).toBe("builder");
  });
});
