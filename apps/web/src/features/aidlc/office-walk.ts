import {
  CABINET_STAND, CONSOLE, CORNERS, CORRIDOR, DESKS, GLASS, SHELF_STAND, STROLL, TABLE, TABLE_ANGLE, WAIT_SHELF, besideDesk, deskSeat, liftSpot, tableSeat, type Corner,
} from "./office-layout";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "./office-model";

/**
 * Walking in the 3D office (PRD §12.12.3, 12.12.4): where a place is on the floor and the way between two places, as pure
 * functions the scene follows and the tests check (never through a desk, the round table or the QA room's glass). A route
 * leaves a place by its own way out (back from the desk, out of the chair, through the glass room's gap, or out of the lift
 * and along the corridor), crosses the floor, going round the table when the straight line would pass it and past the glass
 * room's front corner when it would cut through the glass, and comes in by the other place's way in.
 */
export interface Pt { x: number; z: number }
type Agent = Exclude<OfficeWho, "owner" | "approver">;
/** `lift`: in the car of the west lift, the only way in and out of floor 14 (§12.12.7a). `beside`: standing at a colleague's
 * desk to hand something over; `shelf` and `cabinet`: before the waiting shelf and the archive (§12.12.4). `corner` and
 * `stroll`: where idle agents go (§12.12.7), the nth spot of a corner or of the stroll. */
export type Spot =
  | { kind: "desk" | "beside"; who: Agent } | { kind: "table"; who: OfficeWho } | { kind: "console" | "shelf" | "cabinet" | "lift" }
  | { kind: "corner"; at: Corner; n: number } | { kind: "stroll"; n: number };

/** Walking pace, metres per second. */
export const PACE = 1.3;
/** The aisle in front of the back row of desks, the front of the left column, the ring walked round the table. */
const AISLE_Z = -2.2, LEFT_X = -4.9, RING = 2.4, CLEAR = 2.15;
/** The glass room's gap (its front wall starts 0.9 m right of its left side), walked through on its middle. */
const GAP_X = GLASS.x0 + 0.45;
/** In front of the glass room's front-left corner (the mockup's h1): a walk that would cut the glass goes by here. */
const CORNER: Pt = { x: 2.6, z: -0.7 };
/** From the waiting shelf back into the room, past the round table's chairs. */
const SHELF_WAY: Pt = { x: 3.05, z: 2.4 };
const LIFT = liftSpot(0);
/** The ways to the corners (the approved mockup's walks): the west end's in front of the arcade and round the designer's desk,
 * the hall to the pantry, and past the table tennis to the reading nook. Each list goes outward from its corner. */
const WEST: Pt = { x: -5.9, z: AISLE_Z }, ARCADE_FRONT: Pt = { x: -7.55, z: AISLE_Z }, FOOS: Pt = { x: -7.7, z: 0.9 };
const EAST = CORRIDOR.at(-1)!, HALL: readonly Pt[] = [{ x: 12.1, z: -1.4 }, CORRIDOR[1]!, EAST], PANTRY: Pt = { x: 12.1, z: -3.6 };
const spotAt = (at: Corner, n: number): Pt & { ry: number } => { const l: readonly (Pt & { ry: number })[] = CORNERS[at].spots; return l[n] ?? l[0]!; };
const cornerWay = (at: Corner, n: number): Pt[] => {
  const { x, z } = spotAt(at, n), here = { x, z };
  const first = () => { const p = spotAt(at, 0); return { x: p.x, z: p.z }; };
  switch (at) {
    case "arcade": return [here, ARCADE_FRONT, WEST];
    case "foosball": return [here, ...(n ? [{ x, z: 0.5 }, { x: -8.3, z: 0.45 }] : []), FOOS, ARCADE_FRONT, WEST];
    case "pingpong": return n ? [here, ...HALL] : [here, EAST];
    case "water": return [here, PANTRY, ...HALL];
    case "coffee": return [here, ...(n ? [first()] : []), PANTRY, ...HALL];
    case "reading": { const take = spotAt(at, 1); return [here, ...(n ? [] : [{ x: 9.62, z: 2.78 }, { x: take.x, z: take.z }]), { x: 10, z: 1.6 }, { x: 7.9, z: 1.4 }]; }
  }
};

export function spotOf(s: Spot): Pt {
  if (s.kind === "desk") return deskSeat(s.who);
  if (s.kind === "table") return tableSeat(s.who);
  if (s.kind === "beside") return besideDesk(s.who);
  if (s.kind === "console") return { x: CONSOLE.x, z: CONSOLE.z };
  if (s.kind === "shelf") return { ...SHELF_STAND };
  if (s.kind === "cabinet") return { ...CABINET_STAND };
  if (s.kind === "corner") return cornerWay(s.at, s.n)[0]!;
  if (s.kind === "stroll") return { ...STROLL[s.n ? 1 : 0] };
  return LIFT.inside;
}
/** The places with a chair: whoever is there sits. */
export const seated = (s: Spot | null): boolean => s?.kind === "desk" || s?.kind === "table" || (s?.kind === "corner" && s.at === "reading" && s.n === 0);
/** Where idle agents go for a while, away from their desk. */
export const isAway = (s: Spot | null): boolean => s?.kind === "corner" || s?.kind === "stroll";
const toward = (a: Pt, b: Pt) => Math.atan2(a.x - b.x, a.z - b.z);
/** Which way someone at a place faces: their desk, the table's middle, the console, the colleague they hand something to. */
export function facing(s: Spot): number {
  const at = spotOf(s);
  if (s.kind === "desk") return DESKS[s.who].ry;
  if (s.kind === "table") return toward(at, TABLE);
  if (s.kind === "beside") return toward(at, deskSeat(s.who));
  if (s.kind === "shelf") return toward(at, WAIT_SHELF);
  if (s.kind === "corner") return spotAt(s.at, s.n).ry;
  // On to the next leg, never turned to anyone's monitor (§12.12.7).
  if (s.kind === "stroll") return toward(at, s.n ? { x: LEFT_X, z: AISLE_Z } : STROLL[1]);
  return s.kind === "lift" ? Math.PI : 0;
}

/** From a place outward to the open floor: the way out of it, the reverse of the way in. */
function wayOut(s: Spot): Pt[] {
  const at = spotOf(s);
  if (s.kind === "lift") return [at, LIFT.out, ...CORRIDOR];
  if (s.kind === "console") return [at, { x: CONSOLE.x, z: AISLE_Z }];
  if (s.kind === "shelf") return [at, SHELF_WAY];
  if (s.kind === "cabinet") return [at, { x: 8.25, z: GLASS.z1 }, CORRIDOR.at(-1)!];
  if (s.kind === "corner") return cornerWay(s.at, s.n);
  if (s.kind === "table") {
    const a = TABLE_ANGLE[s.who];
    return [at, { x: TABLE.x + Math.cos(a) * RING, z: TABLE.z + Math.sin(a) * RING }];
  }
  if (s.kind !== "desk" && s.kind !== "beside") return [at];
  if (DESKS[s.who].ry !== 0) return [at, { x: LEFT_X, z: at.z }];
  const out = [at, { x: at.x, z: AISLE_Z }];
  // Inside the QA glass room: along its back to the gap, then out through it.
  if (at.x > GLASS.x0 && at.z < GLASS.z1) out.push({ x: GAP_X, z: AISLE_Z }, { x: GAP_X, z: GLASS.z1 + 0.6 });
  return out;
}

const same = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z) < 1e-6;

function segDist(a: Pt, b: Pt, p: Pt): number {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
  const u = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
  return Math.hypot(a.x + u * dx - p.x, a.z + u * dz - p.z);
}
const angleOf = (p: Pt) => Math.atan2(p.z - TABLE.z, p.x - TABLE.x);
const onRing = (a: number): Pt => ({ x: TABLE.x + Math.cos(a) * RING, z: TABLE.z + Math.sin(a) * RING });

/** Whether a straight walk would pass through the glass room's front (right of its gap) or its left side. */
export function crossesGlass(a: Pt, b: Pt): boolean {
  if ((a.z - GLASS.z1) * (b.z - GLASS.z1) < 0) {
    const x = a.x + ((GLASS.z1 - a.z) / (b.z - a.z)) * (b.x - a.x);
    if (x > GLASS.x0 + 0.9 && x < GLASS.x1) return true;
  }
  if ((a.x - GLASS.x0) * (b.x - GLASS.x0) < 0) {
    const z = a.z + ((GLASS.x0 - a.x) / (b.x - a.x)) * (b.z - a.z);
    if (z > GLASS.z0 && z < GLASS.z1) return true;
  }
  return false;
}

/**
 * Across the floor from a to b: straight; past the glass room's front corner when the line would cut its glass; round the
 * table the shorter way when the line would pass it.
 */
function across(a: Pt, b: Pt): Pt[] {
  if (crossesGlass(a, b) && !same(a, CORNER) && !same(b, CORNER)) return [...across(a, CORNER), CORNER, ...across(CORNER, b)];
  if (segDist(a, b, TABLE) >= CLEAR) return [];
  const a0 = angleOf(a), d = Math.atan2(Math.sin(angleOf(b) - a0), Math.cos(angleOf(b) - a0));
  const n = Math.max(1, Math.ceil(Math.abs(d) / 0.5));
  return Array.from({ length: n + 1 }, (_, i) => onRing(a0 + (d * i) / n));
}

export function route(from: Spot, to: Spot): Pt[] {
  const start = spotOf(from), end = spotOf(to);
  if (same(start, end)) return [start];
  const out = wayOut(from), into = wayOut(to).reverse();
  // Two places on the same way: only as far out as where their ways meet.
  const i = out.findIndex((p) => into.some((q) => same(p, q)));
  const pts = i >= 0 ? [...out.slice(0, i), ...into.slice(into.findIndex((q) => same(q, out[i]!)))] : [...out, ...across(out.at(-1)!, into[0]!), ...into];
  return pts.filter((p, i) => i === 0 || !same(p, pts[i - 1]!));
}

/**
 * Sent somewhere else while still on the way: on along the same route, or back along it (`from`, unless they were turned
 * round before), until the new way is met; the shorter of the two. Never a straight line across whatever stands between.
 */
export function reroute(w: { from?: Spot; to: Spot; path: readonly Pt[]; d: number }, next: Spot): Pt[] {
  const at = along(w.path, w.d), here = { x: at.x, z: at.z };
  let i = 1;
  for (let left = w.d; i < w.path.length - 1; i++) { const l = Math.hypot(w.path[i]!.x - w.path[i - 1]!.x, w.path[i]!.z - w.path[i - 1]!.z); if (left <= l) break; left -= l; }
  const on = (a: Pt, b: Pt, p: Pt) => segDist(a, b, p) < 1e-3;
  /** Along `lead` until it meets `way`, then on by that. */
  const join = (lead: readonly Pt[], way: readonly Pt[]): Pt[] => {
    for (let k = 0; k < lead.length; k++) {
      for (let j = way.length - 1; j > 0; j--) if (on(way[j - 1]!, way[j]!, lead[k]!)) return [...lead.slice(0, k + 1), ...way.slice(j)];
      const b = lead[k + 1];
      if (b) for (let j = way.length - 1; j >= 0; j--) if (on(lead[k]!, b, way[j]!)) return [...lead.slice(0, k + 1), ...way.slice(j)];
    }
    return [...lead, ...way];
  };
  const ways = [join([here, ...w.path.slice(i)], route(w.to, next)), ...(w.from ? [join([here, ...w.path.slice(0, i).reverse()], route(w.from, next))] : [])];
  return ways.sort((a, b) => pathLength(a) - pathLength(b))[0]!.filter((p, k, all) => k === 0 || !same(p, all[k - 1]!));
}

export function pathLength(p: readonly Pt[]): number {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += Math.hypot(p[i]!.x - p[i - 1]!.x, p[i]!.z - p[i - 1]!.z);
  return l;
}

/** Where a walker is `d` metres along the route, and the heading their body turns to (0 faces −z, like a desk's ry). */
export function along(p: readonly Pt[], d: number): Pt & { heading: number; done: boolean } {
  let left = Math.max(0, d);
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!, b = p[i]!, l = Math.hypot(b.x - a.x, b.z - a.z);
    const heading = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    if (left <= l || i === p.length - 1) {
      const u = l ? Math.min(1, left / l) : 1;
      return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, heading, done: left >= l && i === p.length - 1 };
    }
    left -= l;
  }
  return { ...p[0]!, heading: 0, done: true };
}

/** A desk's latest lines of the log, newest first, in the viewer's words (the network's DeskDetail.recent). */
export type Said = Readonly<Partial<Record<string, { recent?: readonly { text: string; at: number }[] }>>>;
export interface Bubble { who: OfficeWho; text: string; key: string }

/**
 * The one speech bubble (§12.12.3): the newest line of the run's log said by someone gathered at the round table, or by the
 * Software Engineer at the checks' console. Only the log's own lines, never made-up talk; nothing to say, no bubble. The key
 * changes only with the line, so the same bubble is not typed again (§12.12.7).
 */
export function bubbleOf(scene: OfficeScene, said: Said): Bubble | null {
  let best: { who: OfficeWho; text: string; at: number } | null = null;
  for (const who of OFFICE_WHO) {
    const place = scene.who[who].place;
    if (place !== "table" && place !== "console") continue;
    const line = said[who]?.recent?.[0];
    if (line && (!best || line.at > best.at)) best = { who, text: line.text, at: line.at };
  }
  return best ? { who: best.who, text: best.text, key: `${best.who}:${best.at}:${best.text}` } : null;
}
