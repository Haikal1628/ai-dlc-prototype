import { OVERVIEW, type Shot, type V3 } from "./office-camera";
import { FLOOR, TOWER, floorOutline, roofY } from "./office-layout";

/**
 * The drone's way in (PRD §12.12.7a, the approved mockup tower7): from high beside the tower, tilted 35° down with the whole
 * building in the free part of the screen, down to the office's top view in one move. The floors above ours are cut off as it
 * passes. Pure, so it is tested without WebGL; office/office-scene.ts flies it, by the time of its frames.
 */
export const INTRO_SECONDS = 4.6;
/** What covers the screen: the two bars at the top, the way out at the bottom, and some air at the sides. */
const SAFE = { top: 90, bottom: 80, side: 0.06 } as const;
/** How much of the free height the tower fills. */
const FILL = 0.72;
const AZIMUTH = (22 * Math.PI) / 180, TILT = (35 * Math.PI) / 180, FOV = 24;

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** From what is looked at towards the camera. */
const towards = (azimuth: number, tilt: number): V3 => [Math.cos(tilt) * Math.sin(azimuth), Math.sin(tilt), Math.cos(tilt) * Math.cos(azimuth)];

/** The tower's outermost points: its plan at the street and at the roof, the column, the helipad and the podium. */
export const EXTENT: readonly V3[] = [
  ...floorOutline().flatMap(({ x, z }): V3[] => [[x, TOWER.street, z], [x, roofY(x) + 0.5, z]]),
  ...[FLOOR.x0, FLOOR.x1 + 0.9].flatMap((x) => [-FLOOR.r, FLOOR.z1 + 0.9].map((z): V3 => [x, TOWER.column + 0.6, z])),
  ...([[FLOOR.cx, FLOOR.cz, FLOOR.r + 1.3, TOWER.roof + 2.5], [5, -9.5, 9.3, TOWER.street], [5, -9.5, 9.3, TOWER.street + 11.4]] as const)
    .flatMap(([x, z, r, y]) => Array.from({ length: 16 }, (_, i): V3 => [x + Math.cos((i * Math.PI) / 8) * r, y, z + Math.sin((i * Math.PI) / 8) * r])),
];

/** Where a point is on a `w` by `h` canvas, in pixels. */
export function project(s: Shot, p: V3, w: number, h: number): { x: number; y: number } {
  const to = add(s.look, s.pos, -1), n = Math.hypot(...to), f: V3 = [to[0] / n, to[1] / n, to[2] / n];
  const flat = Math.hypot(f[0], f[2]), right: V3 = [-f[2] / flat, 0, f[0] / flat], up: V3 = [-f[0] * f[1] / flat, flat, -f[2] * f[1] / flat];
  const d = add(p, s.pos, -1), half = dot(d, f) * Math.tan((s.fov * Math.PI) / 360);
  return { x: (1 + (dot(d, right) / half) * (h / w)) * (w / 2), y: (1 - dot(d, up) / half) * (h / 2) };
}

/** The free part of the screen, in pixels. */
export const safeArea = (w: number, h: number) => ({ x0: w * SAFE.side, x1: w * (1 - SAFE.side), y0: SAFE.top, y1: h - SAFE.bottom });

/** The first picture: as near as it can be with the whole tower free of the bars, in the middle of what is left. */
export function introStart(w: number, h: number): Shot {
  const dir = towards(AZIMUTH, TILT), safe = safeArea(w, h);
  const right: V3 = [Math.cos(AZIMUTH), 0, -Math.sin(AZIMUTH)], up: V3 = [-Math.sin(TILT) * Math.sin(AZIMUTH), Math.cos(TILT), -Math.sin(TILT) * Math.cos(AZIMUTH)];
  let far = 300, look: V3 = [4.5, 8.5, -3];
  for (let i = 0; i < 12; i++) {
    const at = EXTENT.map((p) => project({ pos: add(look, dir, far), look, fov: FOV }, p, w, h)), xs = at.map((p) => p.x), ys = at.map((p) => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    far *= Math.max((y1 - y0) / (FILL * (safe.y1 - safe.y0)), (x1 - x0) / (safe.x1 - safe.x0));
    const metres = (2 * far * Math.tan((FOV * Math.PI) / 360)) / h;
    look = add(add(look, right, ((x0 + x1 - safe.x0 - safe.x1) / 2) * metres), up, -((y0 + y1 - safe.y0 - safe.y1) / 2) * metres);
  }
  return { pos: add(look, dir, far), look, fov: FOV };
}

const part = (p: number, from: number, to: number) => Math.min(1, Math.max(0, (p - from) / (to - from)));
const soft = (u: number) => u * u * (3 - 2 * u);
/** How far along the way it is (0 to 1) after so many seconds of drawn frames. */
export const introAt = (seconds: number): number => soft(part(seconds, 0, INTRO_SECONDS));

/** The camera part way from the first picture to the office's top view: round the tower and nearer, always looking at it. */
export function introShot(from: Shot, p: number): Shot {
  const a = add(from.pos, from.look, -1), b = add(OVERVIEW.pos, OVERVIEW.look, -1), mix = (x: number, y: number) => x + (y - x) * p;
  const da = Math.hypot(...a), db = Math.hypot(...b);
  const look: V3 = [mix(from.look[0], OVERVIEW.look[0]), mix(from.look[1], OVERVIEW.look[1]), mix(from.look[2], OVERVIEW.look[2])];
  const dir = towards(mix(Math.atan2(a[0], a[2]), Math.atan2(b[0], b[2])), mix(Math.asin(a[1] / da), Math.asin(b[1] / db)));
  return { pos: add(look, dir, da * (db / da) ** p), look, fov: mix(from.fov, OVERVIEW.fov) };
}

/** Everything of the tower above this height is cut off, part way in: from over the column down to our ceiling. */
export const cutAt = (p: number): number => TOWER.column + 2 - (TOWER.column + 2 - TOWER.over) * soft(part(p, 0.35, 0.8));
/** How solid our own floor's outside still is: it goes once the floors above are off, and the room is there. */
export const skinAt = (p: number): number => 1 - part(p, 0.76, 0.92);

type Store = Pick<Storage, "getItem" | "setItem">;
const KEY = "aidlc-office-intro";
/** Whether the drone still has to fly this session (once a session). A browser that keeps nothing shows it once per page. */
let flown = false;
export function introDue(store: () => Store): boolean {
  if (flown) return false;
  try { return store().getItem(KEY) === null; } catch { return true; }
}
export function introSeen(store: () => Store): void {
  flown = true;
  try { store().setItem(KEY, "1"); } catch { /* `flown` holds it */ }
}
