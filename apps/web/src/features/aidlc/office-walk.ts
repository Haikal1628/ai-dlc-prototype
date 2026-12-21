import { CONSOLE, DESKS, DOOR, GLASS, TABLE, TABLE_ANGLE, deskSeat, tableSeat } from "./office-layout";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "./office-model";

/**
 * Walking in the 3D office (PRD §12.12.3, 12.12.4): where a place is on the floor and the way between two places, as pure
 * functions the scene follows and the tests check (never through a desk, the round table or the QA room's glass). A route
 * leaves a place by its own way out (back from the desk, out of the chair, through the glass room's gap or the door), crosses
 * the floor, going round the table when the straight line would pass it, and comes in by the other place's way in.
 */
export interface Pt { x: number; z: number }
type Agent = Exclude<OfficeWho, "owner" | "approver">;
export type Spot = { kind: "desk"; who: Agent } | { kind: "table"; who: OfficeWho } | { kind: "console" } | { kind: "door" };

/** The aisle in front of the back row of desks, the front of the left column, the ring walked round the table. */
const AISLE_Z = -2.2, LEFT_X = -4.9, RING = 2.4, CLEAR = 2.15;
/** The glass room's gap (its front wall starts 0.9 m right of its left side), walked through on its middle. */
const GAP_X = GLASS.x0 + 0.45;
const DOOR_Z = (DOOR.z0 + DOOR.z1) / 2;

export function spotOf(s: Spot): Pt {
  if (s.kind === "desk") return deskSeat(s.who);
  if (s.kind === "table") return tableSeat(s.who);
  if (s.kind === "console") return { x: CONSOLE.x, z: CONSOLE.z };
  return { x: -8.9, z: DOOR_Z };
}

/** From a place outward to the open floor: the way out of it, the reverse of the way in. */
function wayOut(s: Spot): Pt[] {
  const at = spotOf(s);
  if (s.kind === "door") return [at, { x: -7.2, z: DOOR_Z }];
  if (s.kind === "console") return [at, { x: CONSOLE.x, z: AISLE_Z }];
  if (s.kind === "table") {
    const a = TABLE_ANGLE[s.who];
    return [at, { x: TABLE.x + Math.cos(a) * RING, z: TABLE.z + Math.sin(a) * RING }];
  }
  if (DESKS[s.who].ry !== 0) return [at, { x: LEFT_X, z: at.z }];
  const out = [at, { x: at.x, z: AISLE_Z }];
  // Inside the QA glass room: along its back to the gap, then out through it.
  if (at.x > GLASS.x0 && at.z < GLASS.z1) out.push({ x: GAP_X, z: AISLE_Z }, { x: GAP_X, z: GLASS.z1 + 0.6 });
  return out;
}

function segDist(a: Pt, b: Pt, p: Pt): number {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
  const u = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
  return Math.hypot(a.x + u * dx - p.x, a.z + u * dz - p.z);
}
const angleOf = (p: Pt) => Math.atan2(p.z - TABLE.z, p.x - TABLE.x);
const onRing = (a: number): Pt => ({ x: TABLE.x + Math.cos(a) * RING, z: TABLE.z + Math.sin(a) * RING });

/** Across the floor from a to b: straight, or round the table the shorter way when the line would pass it. */
function across(a: Pt, b: Pt): Pt[] {
  if (segDist(a, b, TABLE) >= CLEAR) return [];
  const a0 = angleOf(a), d = Math.atan2(Math.sin(angleOf(b) - a0), Math.cos(angleOf(b) - a0));
  const n = Math.max(1, Math.ceil(Math.abs(d) / 0.5));
  return Array.from({ length: n + 1 }, (_, i) => onRing(a0 + (d * i) / n));
}

const same = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z) < 1e-6;

export function route(from: Spot, to: Spot): Pt[] {
  const start = spotOf(from), end = spotOf(to);
  if (same(start, end)) return [start];
  const out = wayOut(from), into = wayOut(to).reverse();
  const pts = [...out, ...across(out.at(-1)!, into[0]!), ...into];
  return pts.filter((p, i) => i === 0 || !same(p, pts[i - 1]!));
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
