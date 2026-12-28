import { DUR } from "@starterkit/ui/motion";
import { CORNERS, GUARD, liftSpot } from "./office-layout";
import { PACE, along, pathLength, type Pt } from "./office-walk";

/**
 * Who is in the 3D office without being on the run (PRD §12.12.7, §12.12.7a), as pure functions of time: the guard beside
 * the lifts, and the cleaner who comes when someone tips the water dispenser over. Neither is an agent: no card, no name,
 * and nothing they do says anything about a request.
 */
const smooth = (u: number) => { const c = Math.max(0, Math.min(1, u)); return c * c * (3 - 2 * c); };

/** The guard takes a few steps to the glass and back, once a round; `ry` is where they look while standing. */
const ROUND = 26, SET_OFF = 7, STAY = 3, STROLL: readonly Pt[] = [GUARD, { x: GUARD.x, z: 0.55 }], STROLL_PACE = PACE * 0.75;
export function guardAt(t: number): Pt & { ry: number; walking: boolean } {
  const u = t % ROUND, leg = pathLength(STROLL) / STROLL_PACE, back = SET_OFF + leg + STAY;
  const there = u >= SET_OFF && u < SET_OFF + leg, home = u >= back && u < back + leg;
  if (there || home) {
    const p = along(there ? STROLL : [...STROLL].reverse(), (u - (there ? SET_OFF : back)) * STROLL_PACE);
    return { x: p.x, z: p.z, ry: p.heading, walking: true };
  }
  const at = u >= SET_OFF + leg && u < back ? STROLL[1]! : STROLL[0]!;
  return { x: at.x, z: at.z, ry: GUARD.ry, walking: false };
}

/** How long the guard looks at someone who steps out of a lift: turns to them, nods with a word, turns back. */
export const GREET = 2.2;
export function greeting(since: number): { turn: number; nod: number; talk: boolean } {
  const u = since / GREET;
  if (u <= 0 || u >= 1) return { turn: 0, nod: 0, talk: false };
  const mid = u > 0.3 && u < 0.65;
  return { turn: smooth(Math.min(u, 1 - u) * 4), nod: mid ? 0.3 * Math.sin(((u - 0.3) / 0.35) * Math.PI) : 0, talk: mid };
}

// The cleaner's ways: from the east lift past the bar to the dispenser, over to the puddle, and back.
const CAR = liftSpot(1), W = CORNERS.water, HALL: readonly Pt[] = [{ x: 15.6, z: -1.4 }, { x: 12.1, z: -1.4 }, { x: 12.1, z: -3.6 }];
const LIFTING: Pt = { x: W.x + 0.7, z: W.z + 0.45 }, MOPPING: Pt = { x: W.x - 2, z: W.z + 0.65 };
const COME: readonly Pt[] = [CAR.inside, CAR.out, ...HALL, LIFTING];
const OVER: readonly Pt[] = [LIFTING, { x: W.x - 1.1, z: W.z + 0.55 }, MOPPING];
const LEAVE: readonly Pt[] = [MOPPING, ...[...HALL].reverse(), CAR.out, CAR.inside];
/** The puddle's middle, and the sign beside it, turned to the room (and the top view) so it can be read. */
export const PUDDLE: Pt = { x: W.x - 2.1, z: W.z + 0.3 };
export const WET_SIGN = { x: W.x - 3.05, z: W.z + 0.75, ry: 0.75 } as const;

const fall = 0.85, enter = 3.2, reach = enter + pathLength(COME) / PACE, up = reach + 1.6, mop = up + pathLength(OVER) / PACE;
const dry = mop + 6.5, home = dry + pathLength(LEAVE) / PACE;
/** When each part begins, in seconds after the click: it lies on the floor, the cleaner steps out, the dispenser stands
 * again, the mopping, the floor is dry, the cleaner is back in the car, its doors are closed. */
export const SPILL = { fall, enter, up, mop, dry, home, end: home + DUR.tween } as const;

export interface SpillFrame {
  /** How far the dispenser leans over (radians), the water left in the bottle and the puddle's size (0 to 1). */
  tip: number; water: number; puddle: number; sign: number;
  /** `ride`: standing in the car, the doors closing. */
  cleaner: (Pt & { ry: number; act: "wait" | "walk" | "lift" | "mop" | "ride" }) | null;
}

function cleanerAt(t: number): SpillFrame["cleaner"] {
  if (t < enter - DUR.tween) return null;
  const on = (p: readonly Pt[], d: number) => { const a = along(p, d * PACE); return { x: a.x, z: a.z, ry: a.heading, act: "walk" as const }; };
  if (t < enter) return { ...CAR.inside, ry: Math.PI, act: "wait" };
  if (t < reach) return on(COME, t - enter);
  if (t < up) return { ...LIFTING, ry: Math.atan2(LIFTING.x - (W.x - 0.6), LIFTING.z - W.z), act: "lift" };
  if (t < mop) return on(OVER, t - up);
  if (t < dry) return { ...MOPPING, ry: 0.12 * Math.sin((t - mop) * 4.2), act: "mop" };
  if (t < home) return on(LEAVE, t - dry);
  return { ...CAR.inside, ry: Math.PI, act: "ride" };
}

/** Everything about the spill `t` seconds after the click; null before it and once it is over. */
export function spillAt(t: number): SpillFrame | null {
  if (t < 0 || t >= SPILL.end) return null;
  const lying = 1.5, falling = Math.min(1, t / fall), bounce = 0.06 * Math.sin(Math.min(1, Math.max(0, (t - fall) / 0.35)) * Math.PI);
  const tip = t < up - 1.2 ? lying * falling * falling - bounce : t < up ? lying * (1 - smooth((t - up + 1.2) / 1.2)) : 0;
  const spread = Math.max(0, Math.min(1, (t - fall * 0.8) / 2.4));
  return {
    tip,
    water: t < fall ? 1 : Math.max(0.35, 1 - ((t - fall) / 1.2) * 0.65),
    puddle: t < mop ? spread : Math.max(0, 1 - (t - mop) / (dry - mop - 0.4)),
    sign: smooth(Math.min(t - mop + 0.2, dry + 0.2 - t) / 0.25),
    cleaner: cleanerAt(t),
  };
}
