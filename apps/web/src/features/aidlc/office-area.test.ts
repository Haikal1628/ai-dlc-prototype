import { describe, expect, it } from "vitest";
import { AREAS, areaAt, areaMiddle, viewShot, type Area } from "./office-area";
import { GATHER, OVERVIEW, type Shot } from "./office-camera";
import { CABINETS, CORNERS, DESKS, GLASS, LIFTS, TABLE, deskSeat, floorOutline, onFloor, tableSeat } from "./office-layout";

/** Whether a point is in the picture, on a window as narrow as 1280 by 800 leaves it. */
const inView = (s: Shot, x: number, y: number, z: number) => {
  const f = s.look.map((v, i) => v - s.pos[i]!), n = Math.hypot(...f), F = f.map((v) => v / n), R = [-F[2]!, 0, F[0]!], rn = Math.hypot(...R), Rn = R.map((v) => v / rn);
  const U = [Rn[1]! * F[2]! - Rn[2]! * F[1]!, Rn[2]! * F[0]! - Rn[0]! * F[2]!, Rn[0]! * F[1]! - Rn[1]! * F[0]!];
  const d = [x - s.pos[0], y - s.pos[1], z - s.pos[2]], dot = (a: number[]) => a.reduce((k, v, i) => k + v * d[i]!, 0), k = Math.tan((s.fov * Math.PI) / 360) * dot(F);
  return Math.abs(dot(U)) < k && Math.abs(dot(Rn)) < k * 1.6;
};
const spots = (c: keyof typeof CORNERS) => [CORNERS[c], ...CORNERS[c].spots];
/** What each area has to show whole. */
const HOLDS: Record<Area, { x: number; z: number }[]> = {
  table: [tableSeat("owner"), tableSeat("qa"), tableSeat("builder"), tableSeat("designer")],
  desks: [DESKS.planner, DESKS.architect, DESKS.builder, DESKS.designer, deskSeat("planner"), deskSeat("builder"), deskSeat("designer")],
  glass: [{ x: GLASS.x0, z: GLASS.z1 }, { x: GLASS.x1, z: GLASS.z1 }, { x: GLASS.x1, z: GLASS.z0 }, DESKS.qa, DESKS.security],
  lounge: [...spots("arcade"), ...spots("foosball")],
  break: [...spots("pingpong"), ...spots("reading")],
  pantry: [...spots("coffee"), ...spots("water"), { x: LIFTS[0], z: -1.8 }, { x: LIFTS[1], z: -1.8 }],
};

describe("where the viewer can send the camera (PRD 12.12.6)", () => {
  it("the whole office is the top view; the round table keeps the shot it has while people gather there", () => {
    expect(viewShot("wide")).toBe(OVERVIEW);
    expect(viewShot("table")).toEqual(GATHER);
  });
  it("each area shows everything it holds, from floor to head, and is nearer than the top view", () => {
    for (const a of AREAS) {
      const s = viewShot(a);
      for (const p of HOLDS[a]) for (const y of [0.1, 1.7]) expect(inView(s, p.x, y, p.z), `${a} ${p.x},${y},${p.z}`).toBe(true);
      expect(Math.hypot(s.pos[0] - s.look[0], s.pos[2] - s.look[2])).toBeLessThan(15);
      expect(s.pos[1]).toBeGreaterThan(4);
    }
  });
  it("the round floor in the top view fits the picture from end to end", () => {
    for (const p of floorOutline()) expect(inView(OVERVIEW, p.x, 0, p.z), `${p.x},${p.z}`).toBe(true);
  });
  it("every spot of the floor belongs to one area, and what stands there to its own", () => {
    for (let x = -12; x <= 21; x += 0.5) for (let z = -6; z <= 9; z += 0.5) if (onFloor({ x, z })) expect(areaAt({ x, z }), `${x},${z}`).not.toBeNull();
    for (const a of AREAS) { expect(areaAt(areaMiddle(a)), a).toBe(a); for (const p of HOLDS[a].filter((q) => a !== "glass" || q.x < GLASS.x1)) expect(areaAt(p), `${a} ${p.x},${p.z}`).toBe(a); }
    expect(areaAt(TABLE)).toBe("table"); expect(areaAt(CABINETS)).toBe("pantry");
    expect(areaAt({ x: 40, z: 30 })).toBeNull(); expect(areaAt({ x: -14, z: 3 })).toBeNull(); expect(areaAt({ x: 0, z: -9 })).toBeNull();
    // The tower's face under the floor's front edge is nobody's; the round end belongs to the game corner up to the table.
    expect(areaAt({ x: 3, z: 8.5 })).toBeNull(); expect(areaAt({ x: 16, z: 4 })).toBeNull(); expect(areaAt({ x: -6.5, z: 3 })).toBe("lounge");
  });
});
