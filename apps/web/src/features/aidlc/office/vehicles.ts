import * as THREE from "three";
import { Solid, tint, type V } from "./solid";
import type { Kind } from "./traffic";

/**
 * What drives on Jl. Kapten Tendean (road.ts), in the soft clay look of the office's people: short, plump and round, on wheels a
 * little too big, in flat colours, with plain dark windows and round lamps. The kinds are the ones the photos of the street show;
 * none is a real make. A model points to z+ and stands on y 0; its right side, where a bus opens to the station, is x-. `paint`
 * takes the vehicle's own colour, `coat` and `helmet` the rider's; everything else is one shape, so a kind of car is a few draws.
 */
export type Part = "paint" | "clay" | "lamp" | "coat" | "helmet" | "shade" | "beam";
export type Model = Record<Part, Solid>;

const RUBBER = tint(0x33343f), HUB = tint(0xf0ece4), GLASS = tint(0x35405a), WHITE = tint(0xfbf8f2), BLUE = tint(0x2f6fd6), SKIN = tint(0xc98a5e), JEANS = tint(0x3b5488), SEAT = tint(0x3a3b48);
const HEAD = tint(0xfff0c2), TAIL = tint(0xf0433a), YELLOW = tint(0xffc93c), CABIN = tint(0xf2c878);

/** An empty model. At night the lamps shine by themselves; by day they are clay like the rest. */
const blank = (dark: boolean): Model => { const clay = new Solid(); return { paint: new Solid(), clay, lamp: dark ? new Solid() : clay, coat: new Solid(), helmet: new Solid(), shade: new Solid(), beam: new Solid() }; };
/** Its shade on the ground, and at night the light its lamps throw ahead of it. */
function ground(m: Model, l: number, w: number, reach: number): void {
  m.shade.spot(0, 0.03, 0, w * 0.62, l * 0.56, tint(0x1c2036, 0.3), 22);
  m.beam.light(0, 0.05, l / 2 + reach / 2 - 0.1, w * 0.75, reach * 0.55, tint(0xffd890, 0.5));
}
/** A fat round tyre with a pale cap. `side`: the way its cap looks. */
function wheel(out: Solid, x: number, z: number, r: number, w: number, side: 1 | -1, around = 11): void {
  const turn = (pts: readonly (readonly [number, number])[]) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), around).rotateZ(-side * Math.PI / 2);
  out.add(turn([[r * 0.94, -w / 2], [r, w * 0.16], [r * 0.84, w / 2], [r * 0.5, w / 2]]), [x, r, z], RUBBER).add(turn([[r * 0.56, w * 0.46], [0, w * 0.64]]), [x, r, z], HUB);
}

interface Body { /** Its length, width, how high the body's shoulder and the roof are, the wheels. */ l: number; w: number; belt: number; top: number; r: number; /** The windows: from here back to there. */ from: number; to: number; posts: readonly number[]; skirt?: boolean; sign?: boolean }
const BODIES: Record<Exclude<Kind, "bike" | "bus" | "truck">, Body> = {
  mpv: { l: 3.6, w: 1.72, belt: 1.02, top: 1.78, r: 0.37, from: 0.86, to: -1.68, posts: [-0.12, -0.92] },
  hatch: { l: 2.9, w: 1.66, belt: 0.98, top: 1.64, r: 0.36, from: 0.64, to: -1.26, posts: [-0.26] },
  sedan: { l: 3.7, w: 1.7, belt: 0.96, top: 1.56, r: 0.36, from: 0.7, to: -1.14, posts: [-0.18] },
  taxi: { l: 3.7, w: 1.7, belt: 0.96, top: 1.56, r: 0.36, from: 0.7, to: -1.14, posts: [-0.18], sign: true },
  suv: { l: 3.6, w: 1.78, belt: 1.16, top: 1.94, r: 0.44, from: 0.76, to: -1.68, posts: [-0.2, -0.98], skirt: true },
};
function car(b: Body, dark: boolean): Model {
  const m = blank(dark), { paint, clay, lamp } = m, low = b.r * 0.72, h = b.belt - low, zc = (b.from + b.to) / 2, len = b.from - b.to;
  paint.puff(b.w, h, b.l, Math.min(0.36, h * 0.46), [0, low + h / 2, 0], WHITE, 2, [0.03, 0.02]);
  if (b.skirt) clay.puff(b.w + 0.04, 0.3, b.l + 0.06, 0.15, [0, low + 0.13, 0], SEAT, 1);
  // The windows are one dark cushion, the roof a coloured one on top of it, and a post holds it up.
  const rise = b.top - b.belt + 0.22;
  clay.puff(b.w - 0.1, rise, len, 0.24, [0, b.top - 0.08 - rise / 2, zc], GLASS, 1, [0.16, 0.2]);
  paint.puff(b.w * 0.85, 0.32, len * 0.85, 0.16, [0, b.top - 0.12, zc], WHITE, 1, [0.08, 0.06]);
  for (const z of b.posts) paint.puff(b.w - 0.07, rise, 0.13, 0, [0, b.top - 0.1 - rise / 2, z], WHITE, 0, [0.16, 0]);
  if (b.sign) lamp.puff(0.62, 0.2, 0.26, 0.1, [0, b.top + 0.08, zc], YELLOW, 1);
  const y = low + h * 0.56, z = b.l / 2;
  for (const sd of [1, -1] as const) {
    for (const a of [z - 0.78, -z + 0.76]) wheel(clay, sd * (b.w / 2 - 0.1), a, b.r, 0.26, sd);
    lamp.ball(0.17, 0.17, 0.09, [sd * b.w * 0.31, y, z - 0.02], HEAD, 8).ball(0.13, 0.13, 0.07, [sd * b.w * 0.33, y + 0.04, -z + 0.01], TAIL, 6);
    paint.ball(0.1, 0.11, 0.09, [sd * (b.w / 2 + 0.02), b.belt + 0.08, b.from - 0.26], WHITE, 5);
  }
  // A soft bumper at both ends.
  for (const at of [z - 0.03, -z + 0.03]) clay.roll([-b.w * 0.34, low + 0.13, at], [b.w * 0.34, low + 0.13, at], 0.09, b.skirt ? SEAT : WHITE, 6);
  ground(m, b.l, b.w, 6);
  return m;
}

/** Somebody astride a scooter, with a round head under an open helmet. */
function rider(m: Model, z: number, drives: boolean): void {
  const { coat, helmet, clay } = m, y = drives ? 0 : 0.1;
  coat.puff(0.48, 0.62, 0.36, 0.17, [0, 1.2 + y, z], WHITE, 1, [0.12, 0.1]);
  clay.ball(0.25, 0.26, 0.25, [0, 1.71 + y, z + 0.06], SKIN, 8);
  helmet.add(new THREE.SphereGeometry(0.325, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.56), new THREE.Matrix4().makeRotationX(-0.42).setPosition(0, 1.76 + y, z + 0.01), WHITE);
  for (const sd of [1, -1]) {
    const hand: V = drives ? [sd * 0.3, 1.1, z + 0.62] : [sd * 0.2, 1.14, z + 0.36], knee: V = [sd * 0.2, 0.92 + y, z + 0.4];
    coat.roll([sd * 0.23, 1.38 + y, z + 0.02], [hand[0], hand[1] + 0.02, hand[2] - 0.08], 0.082, WHITE, 5);
    clay.ball(0.08, 0.08, 0.08, hand, SKIN, 5).roll([sd * 0.12, 0.96 + y, z], knee, 0.11, JEANS, 5).roll(knee, [sd * 0.19, 0.52, z + 0.44], 0.09, JEANS, 5).ball(0.09, 0.08, 0.16, [sd * 0.19, 0.44, z + 0.5], WHITE, 5);
  }
}
/** The automatic scooter everybody rides here. `two`: with a passenger. */
function scooter(two: boolean, dark: boolean): Model {
  const m = blank(dark), { paint, clay, lamp } = m;
  for (const z of [0.66, -0.62]) for (const sd of [1, -1] as const) wheel(clay, sd * 0.04, z, 0.3, 0.12, sd, 10);
  paint.puff(0.38, 0.42, 0.96, 0.19, [0, 0.62, -0.48], WHITE, 1).puff(0.36, 0.14, 0.6, 0, [0, 0.4, 0.14], WHITE, 0).puff(0.5, 0.78, 0.2, 0.1, new THREE.Matrix4().makeRotationX(-0.24).setPosition(0, 0.74, 0.46), WHITE, 1).puff(0.22, 0.14, 0.52, 0.07, [0, 0.64, 0.7], WHITE, 1);
  clay.puff(0.34, 0.15, 0.9, 0.075, [0, 0.86, -0.46], SEAT, 1).roll([-0.3, 1.1, 0.36], [0.3, 1.1, 0.36], 0.045, SEAT, 5);
  lamp.ball(0.12, 0.12, 0.08, [0, 1, 0.55], HEAD, 7).ball(0.1, 0.07, 0.05, [0, 0.7, -0.95], TAIL, 5);
  rider(m, -0.28, true);
  if (two) rider(m, -0.68, false);
  ground(m, 1.9, 0.6, 4);
  return m;
}

/** The small box truck: a round cab before a white box. */
function truck(dark: boolean): Model {
  const m = blank(dark), { paint, clay, lamp } = m, nose = 2.6;
  paint.puff(1.8, 1.5, 1.5, 0.36, [0, 1.12, nose - 0.75], WHITE, 2, [0.08, 0.08]);
  clay.puff(1.72, 0.62, 1.3, 0.2, [0, 1.42, nose - 0.62], GLASS, 1, [0.05, 0.02]).puff(1.9, 1.95, 3.5, 0.26, [0, 1.72, -0.86], WHITE, 2).puff(1.4, 0.3, 4.7, 0, [0, 0.56, -0.1], SEAT, 0).puff(1.5, 0.2, 0.22, 0.1, [0, 0.52, nose], WHITE, 1);
  for (const sd of [1, -1] as const) {
    for (const z of [nose - 0.8, -1.5]) wheel(clay, sd * 0.82, z, 0.44, 0.3, sd);
    lamp.ball(0.17, 0.17, 0.09, [sd * 0.55, 0.86, nose - 0.03], HEAD, 8).ball(0.12, 0.12, 0.07, [sd * 0.66, 0.62, -2.5], TAIL, 6);
  }
  ground(m, 5.2, 1.9, 7);
  return m;
}

/** A corridor 13 bus: a long loaf with one dark band of windows all round, two doors to the platform, its number in front. */
function bus(dark: boolean): Model {
  const m = blank(dark), { paint, clay, lamp } = m, l = 9.4, nose = l / 2, y = 2.02;
  paint.puff(2.42, 2.66, l, 0.55, [0, 1.76, 0], WHITE, 2);
  clay.puff(2.47, 0.62, l + 0.05, 0.3, [0, 0.78, 0], BLUE, 1).puff(1.7, 0.34, 3.8, 0.17, [0, 3.14, -0.4], WHITE, 1);
  // At night the cabin's light fills the windows.
  lamp.puff(2.48, 0.98, l - 0.9, 0.14, [0, y, -0.2], dark ? CABIN : GLASS, 1); clay.puff(2.1, 1.24, 0.5, 0.25, [0, y - 0.04, nose - 0.21], GLASS, 1);
  for (const z of [1.1, -1.2]) for (const d of [-0.42, 0.42]) lamp.puff(0.1, 1.86, 0.78, 0, [-1.21, 1.62, z + d], dark ? CABIN : GLASS, 0);
  for (const z of [1.1, -1.2]) for (const d of [-0.88, 0, 0.88]) clay.puff(0.13, 1.96, 0.1, 0, [-1.21, 1.62, z + d], WHITE, 0);
  // "13", in thick strokes on the brow: from the front, x+ is on the right.
  const front = nose + 0.01, bar = (x: number, dy: number, w: number, h: number) => lamp.puff(w, h, 0.08, 0, [x, 2.86 + dy, front - 0.1], YELLOW, 0);
  clay.puff(1.2, 0.46, 0.2, 0.1, [0, 2.86, front - 0.18], SEAT, 1);
  bar(-0.22, 0, 0.08, 0.32); for (const dy of [-0.125, 0, 0.125]) bar(0.07, dy, 0.24, 0.07); bar(0.18, 0, 0.08, 0.32);
  for (const sd of [1, -1] as const) {
    for (const z of [2.95, -2.75]) wheel(clay, sd * 1.09, z, 0.56, 0.36, sd, 14);
    lamp.ball(0.2, 0.2, 0.1, [sd * 0.78, 0.96, nose], HEAD, 8).ball(0.15, 0.15, 0.08, [sd * 0.82, 1.02, -nose], TAIL, 8);
    clay.roll([sd * 1.3, 2.05, nose - 0.2], [sd * 1.3, 2.35, nose - 0.2], 0.08, SEAT, 6);
  }
  ground(m, l, 2.4, 8);
  return m;
}

export type Look = Exclude<Kind, "bike"> | "solo" | "duo";
export const buildModels = (dark: boolean): Record<Look, Model> => ({
  mpv: car(BODIES.mpv, dark), hatch: car(BODIES.hatch, dark), sedan: car(BODIES.sedan, dark), taxi: car(BODIES.taxi, dark), suv: car(BODIES.suv, dark), truck: truck(dark), bus: bus(dark), solo: scooter(false, dark), duo: scooter(true, dark),
});
