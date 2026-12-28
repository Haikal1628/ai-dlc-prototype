import { DESKS, DESK_SCREENS, FLOOR, TABLE, TABLE_ANGLE, WAIT_SHELF, tableSeat } from "./office-layout";
import type { OfficeWho } from "./office-model";
import type { Pt } from "./office-walk";

/**
 * Where the 3D office's camera stands (PRD §12.12.6 "Aturan kamera", §12.12.7): pure, so the rules are tested without
 * WebGL; office/office-scene.ts moves the camera between these shots. Metres, as office-layout.ts.
 */
export type V3 = readonly [number, number, number];
export interface Shot { pos: V3; look: V3; fov: number }
type Agent = Exclude<OfficeWho, "owner" | "approver">;

/** The top view of the whole office, slightly tilted (the approved mockup's camera). */
export const OVERVIEW: Shot = { pos: [54.61, 37.27, 54.21], look: [6.8, 3.3, -0.2], fov: 15.5 };

/**
 * Down at the round table, from across it, framing the chair lit for the person whose turn it is. Turned a little (radians)
 * from straight across, so nobody's head at the table is in front of theirs.
 */
const TURN = { owner: -0.3, approver: 0.05 } as const;
export function tableShot(who: "owner" | "approver"): Shot {
  const c = tableSeat(who), a = TABLE_ANGLE[who] + Math.PI + TURN[who];
  return { pos: [TABLE.x + Math.cos(a) * 4.2, 2.9, TABLE.z + Math.sin(a) * 4.2], look: [c.x, 1, c.z], fov: 32 };
}

/**
 * A desk's POV (§12.12.7): where the sitter's head is, so the monitors fill most of the view with the desk's edge and the
 * typing hands under them. The scene leaves out a head this close (HEAD_CLEAR). Desk groups face −z in their own frame
 * (ry turns them): the chair at +0.68, the monitors at −0.22 and 1.35 m up; local x is the sitter's right.
 */
export function deskShot(who: Agent): Shot {
  const d = DESKS[who], s = Math.sin(d.ry), c = Math.cos(d.ry);
  const at = (z: number, y: number, x = 0): V3 => [d.x + x * c + s * z, y, d.z - x * s + c * z];
  // Two screens side by side are read whole from edge to edge: seen from the middle, through a wider lens.
  return DESK_SCREENS[who] === 2 ? { pos: at(1, 1.78), look: at(-0.22, 1.31), fov: 49 } : { pos: at(0.98, 1.78, 0.1), look: at(-0.22, 1.2), fov: 40 };
}
/** A head nearer to the camera than this, in metres, is not drawn: it would fill the picture. */
export const HEAD_CLEAR = 0.85;

/** The wall screen with today's summary (PRD §12.12.7a): on the back wall, left of the release lamp (v2 mockup). */
export const DASH = { x: -4.4, y: 2.75, z: FLOOR.back + 0.095, w: 3.18, h: 1.54 } as const;
/** Straight in front of the wall screen, close enough to read it whole (§12.12.7a: "klik membawa kamera ke depan layar"). */
export const dashShot = (): Shot => ({ pos: [DASH.x, DASH.y, DASH.z + 3.2], look: [DASH.x, DASH.y, DASH.z], fov: 38 });

/** The arrival cinematic: behind and a little above someone walking, looking the way they go (rig heading, −z ahead). */
export function followShot(p: Pt, heading: number): Shot {
  const fx = -Math.sin(heading), fz = -Math.cos(heading);
  return { pos: [p.x - fx * 2.4, 2.1, p.z - fz * 2.4], look: [p.x + fx * 2, 1, p.z + fz * 2], fov: 40 };
}

/** The whole round table and everyone at it (§12.12.4, steps 2, 3 and 9), from the top view's side, so the way down is short; the replay of a request
 * keeps the same shot over its paper, wherever that goes (§12.12.9). */
export const paperShot = (p: Pt): Shot => ({ pos: [p.x + 4.6, 5.2, p.z + 4.7], look: [p.x, 0.9, p.z], fov: 34 });
export const GATHER: Shot = paperShot(TABLE);
/** The waiting shelf with the run whose decision ran out of time, from inside the room. */
export const SHELF: Shot = { pos: [WAIT_SHELF.x + 2.2, 2.4, WAIT_SHELF.z - 3.4], look: [WAIT_SHELF.x, 1.05, WAIT_SHELF.z], fov: 34 };

/**
 * The camera the scene asks for when the viewer has chosen nothing (§12.12.4, §12.12.6): the lit chair once its person sits
 * in it, the table while people gather there, the waiting shelf, else the top view.
 */
export const autoShot = (s: { chair: "owner" | "approver" | null; gathered?: boolean; shelved?: boolean }): Shot =>
  s.shelved ? SHELF : s.chair ? tableShot(s.chair) : s.gathered ? GATHER : OVERVIEW;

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
export interface Label { x: number; y: number; w: number; h: number }
/** Moves a label off the ones already placed: above the one it would cover, or under it where there is no room above. */
export function clearOf(box: Label, placed: readonly Label[], room: number): Label {
  let at = box;
  for (const p of [...placed].sort((a, b) => b.y - a.y)) {
    if (at.x >= p.x + p.w || at.x + at.w <= p.x || at.y >= p.y + p.h || at.y + at.h <= p.y) continue;
    const up = p.y - at.h;
    at = { ...at, y: up >= EDGE ? up : Math.min(p.y + p.h, room - at.h - EDGE) };
  }
  return at;
}
