import { describe, expect, it } from "vitest";
import { DESKS, TABLE, tableSeat } from "./office-layout";
import { DASH, DESK_ORDER, OVERVIEW, autoShot, boxOver, dashShot, blend, deskShot, easeOf, followShot, stepDesk, tableShot, type Shot } from "./office-camera";
import type { OfficeScene } from "./office-model";

const scene = (chair: OfficeScene["chair"]) => ({ chair } as OfficeScene);
const dist2 = (s: Shot, x: number, z: number) => Math.hypot(s.pos[0] - x, s.pos[2] - z);
/** Where the camera looks, as a unit vector on the floor. */
const dir = (s: Shot) => { const dx = s.look[0] - s.pos[0], dz = s.look[2] - s.pos[2], n = Math.hypot(dx, dz); return [dx / n, dz / n] as const; };

describe("3D office camera (PRD 12.12.6, 12.12.7)", () => {
  it("the top view by default; down to the round table, framing the lit chair, when it is a person's turn", () => {
    expect(autoShot(scene(null))).toEqual(OVERVIEW);
    for (const who of ["owner", "approver"] as const) {
      const s = autoShot(scene(who)), c = tableSeat(who);
      expect(s).toEqual(tableShot(who));
      expect(Math.hypot(s.look[0] - c.x, s.look[2] - c.z)).toBeLessThan(0.01);
      expect(s.pos[1]).toBeLessThan(OVERVIEW.pos[1] / 3);
      // From across the table, so the chair faces the camera, and still inside the room (16 × 10 m).
      expect(dist2(s, c.x, c.z)).toBeGreaterThan(dist2(s, TABLE.x, TABLE.z));
      expect(Math.abs(s.pos[0])).toBeLessThan(8);
      expect(Math.abs(s.pos[2])).toBeLessThan(5);
    }
  });
  it("a desk's POV: behind the sitter's head, looking at the monitor in front of them", () => {
    for (const who of DESK_ORDER) {
      const s = deskShot(who), d = DESKS[who];
      const facing = [-Math.sin(d.ry), -Math.cos(d.ry)];
      const [lx, lz] = dir(s);
      expect(lx * facing[0]! + lz * facing[1]!).toBeGreaterThan(0.9);
      // The monitor is between the camera and the desk's far edge; the camera is behind the chair.
      expect(dist2(s, d.x, d.z)).toBeGreaterThan(1);
      expect(dist2(s, d.x, d.z)).toBeLessThan(1.6);
      expect(s.pos[1]).toBeGreaterThan(1.4);
      expect(s.fov).toBeGreaterThan(OVERVIEW.fov);
    }
  });
  it("following the Owner: behind and a little above, looking the way they walk", () => {
    const s = followShot({ x: -5, z: 3 }, Math.PI / 2); // facing −x
    const [lx] = dir(s);
    expect(lx).toBeLessThan(-0.95);
    expect(s.pos[0]).toBeGreaterThan(-5);
    expect(s.pos[1]).toBeGreaterThan(1.8);
  });
  it("next and previous desk go round every desk once, both ways", () => {
    expect(new Set(DESK_ORDER).size).toBe(Object.keys(DESKS).length);
    let w = stepDesk(null, 1);
    expect(w).toBe(DESK_ORDER[0]);
    const seen = [w];
    for (let i = 1; i < DESK_ORDER.length; i++) seen.push(w = stepDesk(w, 1));
    expect(seen).toEqual(DESK_ORDER);
    expect(stepDesk(w, 1)).toBe(DESK_ORDER[0]);
    expect(stepDesk(DESK_ORDER[0]!, -1)).toBe(DESK_ORDER.at(-1));
    expect(stepDesk(null, -1)).toBe(DESK_ORDER.at(-1));
  });
  it("a move blends from one shot to the next with an ease that starts at 0 and ends at 1", () => {
    const a = OVERVIEW, b = deskShot("builder");
    expect(blend(a, b, 0)).toEqual(a);
    expect(blend(a, b, 1)).toEqual(b);
    const e = easeOf([0.2, 0, 0, 1]);
    expect(e(0)).toBeCloseTo(0, 5);
    expect(e(1)).toBeCloseTo(1, 5);
    let prev = 0;
    for (let i = 1; i <= 20; i++) { const v = e(i / 20); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
    expect(e(0.5)).toBeGreaterThan(0.5);
  });
  it("a box over a head (the bubble) sits centred above it, kept inside the canvas, and hides behind the camera", () => {
    const canvas = { w: 800, h: 480 }, box = { w: 200, h: 60 };
    expect(boxOver({ x: 400, y: 200, behind: false }, box, canvas)).toEqual({ x: 300, y: 140 });
    // Near the right and top edges: pushed in, 8 px from the edge.
    expect(boxOver({ x: 790, y: 20, behind: false }, box, canvas)).toEqual({ x: 592, y: 8 });
    expect(boxOver({ x: 5, y: 470, behind: false }, box, canvas)).toEqual({ x: 8, y: 410 });
    expect(boxOver({ x: 400, y: 200, behind: true }, box, canvas)).toBeNull();
    // A box wider than the canvas starts at its margin.
    expect(boxOver({ x: 400, y: 200, behind: false }, { w: 900, h: 60 }, canvas)?.x).toBe(8);
  });
  it("the wall screen's shot: straight in front of it, the whole screen in view", () => {
    const s = dashShot();
    expect(s.look).toEqual([DASH.x, DASH.y, DASH.z]);
    expect(s.pos[0]).toBe(DASH.x);
    expect(s.pos[1]).toBe(DASH.y);
    const d = s.pos[2] - DASH.z, aspect = 36 / 21.5;
    const wide = 2 * d * Math.tan((s.fov * Math.PI) / 360) * aspect;
    expect(wide).toBeGreaterThan(DASH.w * 1.05);
    expect(wide).toBeLessThan(DASH.w * 1.3);
  });
});
