import { EASTBOUND, FLYOVER, JOINED, LINK, Path, WESTBOUND, type P3 } from "./road-plan";

/**
 * Who drives where on Jl. Kapten Tendean (road.ts draws it). Each vehicle follows the one ahead of it in its lane, keeps a gap
 * that grows with its speed, and brakes for it (the intelligent driver model), so nobody drives through anybody; where two ways
 * share a lane, both look at each other. Pure: the same start gives the same traffic, and a test drives it for minutes.
 */
export type Kind = "mpv" | "hatch" | "sedan" | "suv" | "truck" | "taxi" | "bike" | "bus";
export const SIZE: Record<Kind, { l: number; w: number }> = {
  mpv: { l: 4.55, w: 1.78 }, hatch: { l: 3.85, w: 1.7 }, sedan: { l: 4.55, w: 1.76 }, suv: { l: 4.7, w: 1.84 }, truck: { l: 5.9, w: 1.9 }, taxi: { l: 4.55, w: 1.76 }, bike: { l: 1.9, w: 0.72 }, bus: { l: 11.8, w: 2.5 },
};
/** The part of the road that has traffic: past what the drone sees to the west, behind it to the east. */
const WEST = -560, EAST = 300;
const deck = (p: Path, side: number, from = 0, to = p.len): P3[] => p.points(side).filter((_, i, all) => { const s = (i / (all.length - 1)) * p.len; return s >= from && s <= to; });
const far = JOINED.toZ(WEST);
const straight = (x: number, z0: number, z1: number): P3[] => Array.from({ length: 9 }, (_, i): P3 => [x, 0, z0 + ((z1 - z0) * i) / 8]);

export const ROUTES = {
  /** Westbound: the kerb lane, motorbikes between the lanes, the fast lane. */
  sl: new Path(straight(36.55, EAST, WEST)), sm: new Path(straight(37.97, EAST, WEST)), sr: new Path(straight(39.4, EAST, WEST)),
  /** Buses: in the fast lane from the east, along the station, up the ramp. */
  west: new Path([[40, 0, EAST], [40, 0, 220], [40, 0, 132], [40.4, 0, 120], [41.9, 0, 104], [41.97, 0, 90], [41.97, 0, 48], [42.5, 0, 38], [44.3, 0, 20], ...deck(WESTBOUND, 0), ...deck(JOINED, 2.5, 12, far)]),
  /** Eastbound: the fast lane and the kerb lane go up the flyover, motorbikes between them. */
  nr: new Path([...straight(49.9, WEST, 46), ...deck(FLYOVER, -1.7)]), nm: new Path([...straight(51.3, WEST, 46), ...deck(FLYOVER, -0.3)]), nl: new Path([...straight(52.95, WEST, 46), ...deck(FLYOVER, 1.35)]),
  /** Buses: down the ramp, into the kerb lane, up the flyover, as they queue on the satellite picture of 2025. */
  east: new Path([...deck(JOINED, -2.5, 12, far).map(([x, h, z]): P3 => [x, h, z]).reverse(), ...deck(EASTBOUND, 0), [57, 0, -19], [55.4, 0, -7], [53.9, 0, 4], [53.3, 0, 15], [53.3, 0, 30], [53.3, 0, 46], ...deck(FLYOVER, 1.7)]),
  /** From the kerb lane onto the road to Gatot Subroto. */
  link: new Path([...straight(52.95, WEST, -12), [53.1, 0, -2], [54.6, 0, 11], ...deck(LINK, 0, 12)]),
} as const;
export type Route = keyof typeof ROUTES;

/** Where two ways share a lane: from this z to that one, lined up at a third. */
const SHARED: readonly [Route, Route, from: number, to: number, same: number][] = [["sr", "west", EAST, 104, 150], ["nl", "east", -75, Infinity, 20], ["nl", "link", WEST, 27, -30], ["east", "link", -75, 27, 11]];
interface Zone { from: number; to: number; shift: number }
const ZONES: Partial<Record<Route, Partial<Record<Route, Zone>>>> = {};
for (const [a, b, from, to, same] of SHARED) for (const [me, you] of [[a, b], [b, a]] as const) {
  const p = ROUTES[me];
  (ZONES[me] ??= {})[you] = { from: from === EAST || from === WEST ? -Infinity : p.toZ(from), to: to === Infinity ? to : p.toZ(to), shift: p.toZ(same) - ROUTES[you].toZ(same) };
}

export interface Mover { kind: Kind; route: Route; /** Its middle, metres along its route. */ s: number; v: number; /** Metres to the left of the lane's middle. */ side: number; want: number; /** Seconds left at the station; below zero: been there. */ stay: number; out: boolean }
/** The speed each lane likes, in metres a second. */
const SPEED: Record<Route, number> = { sl: 8.4, sm: 10.6, sr: 10.2, west: 8.6, nr: 10, nm: 10.8, nl: 8.8, east: 7.6, link: 8.4 };
/** Where the first westbound bus stops at the station, and how long. */
const BERTH = ROUTES.west.toZ(57), DWELL = 9;
const ACC = 1.5, BRAKE = 2.6, HEADWAY = 1.05, REST = 1.7;

const CARS: readonly Kind[] = ["mpv", "suv", "mpv", "hatch", "mpv", "sedan", "taxi", "hatch", "mpv", "suv", "truck", "mpv", "hatch", "suv", "mpv", "taxi"];
/** Everybody, and by route: a vehicle only ever looks at its own way and the ones that share a lane with it. */
export interface Traffic { all: Mover[]; on: Record<Route, Mover[]> }
export function startTraffic(rnd: () => number): Traffic {
  const all: Mover[] = [];
  let n = 0;
  const add = (route: Route, kind: Kind, s: number, side = 0, eager = 0.92 + rnd() * 0.16) => { all.push({ kind, route, s, v: SPEED[route] * 0.8, side, want: SPEED[route] * eager, stay: route === "west" && s < BERTH ? DWELL : -1, out: false }); };
  // Cars in loose groups, now and then a motorbike among them.
  const fill = (route: Route, count: number, from = 0, to = Math.min(ROUTES[route].len, 900)) => {
    const pitch = (to - from) / count;
    for (let i = 0; i < count; i++) { const bike = i % 6 === 4, s = from + (i + 0.5 + (rnd() - 0.5) * 0.62) * pitch; add(route, bike ? "bike" : CARS[(n++ * 5) % CARS.length]!, s, bike ? (rnd() - 0.5) * 0.7 : (rnd() - 0.5) * 0.12); }
  };
  fill("sl", 21); fill("sr", 21); fill("nr", 21); fill("nl", 9, 0, 480); fill("nl", 6, 660, 960); fill("link", 5, 24, 460);
  for (const r of ["sm", "nm"] as const) for (let i = 0; i < 19; i++) add(r, "bike", (i + 0.5 + (rnd() - 0.5) * 0.8) * (880 / 19), 0, 0.9 + rnd() * 0.22);
  // Buses where the satellite saw them: two at the station, a line down the ramp and past it.
  for (const z of [57.5, 71, -60, -190, -420]) add("west", "bus", ROUTES.west.toZ(z));
  for (const z of [-400, -230, -118, -74, -56, 16, 33, 49, 112, 200]) add("east", "bus", ROUTES.east.toZ(z));
  // Who would start on top of another one waits outside for a gap.
  all.forEach((m, i) => {
    m.out = all.some((b, j) => j !== i && !b.out && (j < i || b.kind === "bus") && Math.abs((ahead(m, b, ZONES[m.route]?.[b.route]) ?? Infinity) - m.s) < (SIZE[m.kind].l + SIZE[b.kind].l) / 2 + 2.5);
  });
  return { all, on: Object.fromEntries((Object.keys(ROUTES) as Route[]).map((r) => [r, all.filter((m) => m.route === r)])) as Record<Route, Mover[]> };
}

/** Where `b` is on `a`'s way, or nothing when they do not share it there. */
function ahead(a: Mover, b: Mover, z: Zone | undefined): number | undefined {
  if (a.route === b.route) return b.s;
  if (!z) return undefined;
  const s = b.s + z.shift;
  return a.s > z.from && s > z.from && a.s - SIZE[a.kind].l / 2 < z.to && s - SIZE[b.kind].l / 2 < z.to ? s : undefined;
}
const WAYS = Object.fromEntries((Object.keys(ROUTES) as Route[]).map((r) => [r, [r, ...Object.keys(ZONES[r] ?? {})]])) as Record<Route, Route[]>;

/** How hard this one speeds up or brakes for whoever is ahead. */
function push(m: Mover, on: Traffic["on"]): number {
  if (m.out) return 0;
  let gap = Infinity, lead = 0;
  for (const r of WAYS[m.route]) {
    const z = ZONES[m.route]?.[r];
    for (const b of on[r]) {
      if (b === m || b.out) continue;
      const s = ahead(m, b, z);
      // Side by side where two ways meet: the lower route's name goes first.
      if (s === undefined || s < m.s || (s === m.s && b.route >= m.route)) continue;
      const g = s - m.s - (SIZE[m.kind].l + SIZE[b.kind].l) / 2;
      if (g < gap) { gap = g; lead = b.v; }
    }
  }
  if (m.stay > 0) { const g = BERTH + REST - m.s; if (g < gap) { gap = g; lead = 0; } }
  const free = 1 - (m.v / m.want) ** 4;
  if (gap === Infinity) return ACC * free;
  const wish = REST + Math.max(0, m.v * HEADWAY + (m.v * (m.v - lead)) / (2 * Math.sqrt(ACC * BRAKE)));
  return Math.max(-7, ACC * (free - (wish / Math.max(0.2, gap)) ** 2));
}

/** One small step of everybody (`dt` at most 0.05 s, or the gaps get coarse). */
export function drive({ all, on }: Traffic, dt: number): void {
  const acc = all.map((m) => push(m, on));
  all.forEach((m, i) => {
    if (m.out) {
      // Back in at the start once there is room for it.
      const at = { ...m, s: 0.01 };
      if (WAYS[m.route].every((r) => on[r].every((b) => b.out || (ahead(at, b, ZONES[m.route]?.[r]) ?? Infinity) > 14 + SIZE[b.kind].l))) { m.out = false; m.s = 0; m.v = SPEED[m.route] * 0.8; m.stay = m.route === "west" ? DWELL : -1; }
      return;
    }
    m.v = Math.max(0, m.v + acc[i]! * dt);
    m.s += m.v * dt;
    if (m.stay > 0 && m.v < 0.25 && m.s > BERTH - 1.2) m.stay -= dt;
    if (m.s > ROUTES[m.route].len) m.out = true;
  });
}
