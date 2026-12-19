import { DESKS, ROOM, TABLE, TABLE_ANGLE, tableSeat } from "./office-layout";
import type { OfficeScene, OfficeWho } from "./office-model";
import type { Pt } from "./office-walk";

/**
 * Where the 3D office's camera stands (PRD §12.12.6 "Aturan kamera", §12.12.7): pure, so the rules are tested without
 * WebGL; office/office-scene.ts moves the camera between these shots. Metres, as office-layout.ts.
 */
export type V3 = readonly [number, number, number];
export interface Shot { pos: V3; look: V3; fov: number }
type Agent = Exclude<OfficeWho, "owner" | "approver">;

/** The top view of the whole office, slightly tilted (the approved mockup's camera). */
export const OVERVIEW: Shot = { pos: [30, 22, 34], look: [0.3, 0.9, 0.2], fov: 15.5 };

/** The desks in the order "next desk" visits them: the back row left to right, then the side desks front to back. */
export const DESK_ORDER: readonly Agent[] = ["ba", "planner", "architect", "builder", "qa", "security", "testauto", "designer"];

/** Down at the round table, from across it, framing the chair lit for the person whose turn it is. */
export function tableShot(who: "owner" | "approver"): Shot {
  const c = tableSeat(who), a = TABLE_ANGLE[who] + Math.PI;
  return { pos: [TABLE.x + Math.cos(a) * 4, 2.6, TABLE.z + Math.sin(a) * 4], look: [c.x, 1, c.z], fov: 32 };
}

/**
 * A desk's POV (§12.12.7): above and over the sitter's right shoulder, so the head sits low in the view and the monitor
 * fills most of it. Desk groups face −z in their own frame (ry turns them): the chair at +0.68, the monitors at −0.22 and
 * 1.35 m up; local x is the sitter's right.
 */
export function deskShot(who: Agent): Shot {
  const d = DESKS[who], s = Math.sin(d.ry), c = Math.cos(d.ry);
  const at = (z: number, y: number, x = 0): V3 => [d.x + x * c + s * z, y, d.z - x * s + c * z];
  return { pos: at(1.1, 2.2, 0.5), look: at(-0.22, 1.25), fov: 38 };
}

/** The wall screen with today's summary (PRD §12.12.7a): on the back wall, left of the release lamp (v2 mockup). */
export const DASH = { x: -4.4, y: 2.75, z: -ROOM.d / 2 + 0.075, w: 3.18, h: 1.54 } as const;
/** Straight in front of the wall screen, close enough to read it whole (§12.12.7a: "klik membawa kamera ke depan layar"). */
export const dashShot = (): Shot => ({ pos: [DASH.x, DASH.y, DASH.z + 3.2], look: [DASH.x, DASH.y, DASH.z], fov: 38 });

/** The arrival cinematic: behind and a little above someone walking, looking the way they go (rig heading, −z ahead). */
export function followShot(p: Pt, heading: number): Shot {
  const fx = -Math.sin(heading), fz = -Math.cos(heading);
  return { pos: [p.x - fx * 2.4, 2.1, p.z - fz * 2.4], look: [p.x + fx * 2, 1, p.z + fz * 2], fov: 40 };
}

/** The camera the scene asks for when the viewer has chosen nothing: the table on a person's turn, else the top view. */
export const autoShot = (scene: Pick<OfficeScene, "chair">): Shot => (scene.chair ? tableShot(scene.chair) : OVERVIEW);

/** The next (1) or previous (−1) desk to inspect, round the office; from none, the first or the last. */
export function stepDesk(at: Agent | null, by: 1 | -1): Agent {
  const n = DESK_ORDER.length, i = at ? DESK_ORDER.indexOf(at) : by === 1 ? -1 : 0;
  return DESK_ORDER[(i + by + n) % n]!;
}

const mix = (a: V3, b: V3, p: number): V3 => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];
/** Part way (0 to 1) from one shot to another. */
export const blend = (a: Shot, b: Shot, p: number): Shot =>
  p <= 0 ? a : p >= 1 ? b : { pos: mix(a.pos, b.pos, p), look: mix(a.look, b.look, p), fov: a.fov + (b.fov - a.fov) * p };

/** A motion token's cubic bezier (EASE in @starterkit/ui/motion) as a function of progress, as CSS solves it. */
export function easeOf([x1, y1, x2, y2]: readonly [number, number, number, number]): (t: number) => number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const x = (u: number) => ((ax * u + bx) * u + cx) * u, dx = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let u = t;
    for (let i = 0; i < 8; i++) { const d = dx(u); if (Math.abs(d) < 1e-6) break; u -= (x(u) - t) / d; }
    u = Math.min(1, Math.max(0, u));
    return ((ay * u + by) * u + cy) * u;
  };
}

/** The gap a box over a head keeps from the canvas's edges, in pixels. */
const EDGE = 8;
/**
 * Where a box (the speech bubble) goes over a point on the canvas: centred above it, pushed back inside the canvas when the
 * head is near an edge (the close table shot), none when the head is behind the camera. Top-left corner, in pixels.
 */
export function boxOver(p: { x: number; y: number; behind: boolean }, box: { w: number; h: number }, canvas: { w: number; h: number }): { x: number; y: number } | null {
  if (p.behind) return null;
  const fit = (v: number, size: number, room: number) => Math.max(EDGE, Math.min(v, room - size - EDGE));
  return { x: fit(p.x - box.w / 2, box.w, canvas.w), y: fit(p.y - box.h, box.h, canvas.h) };
}
