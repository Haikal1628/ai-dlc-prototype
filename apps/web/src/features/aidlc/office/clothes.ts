import * as THREE from "three";
import { Mold, bump, clamp, flesh, ink, mix, noise, smooth, through, tint, type P3, type Stuff } from "./mold";
import type { Look } from "./rig";

/**
 * What the office's people wear on their trunk and feet (PRD §12.12.6, smart casual), in the body's own frame: its origin
 * 0.98 over the floor when standing, −z ahead. Everything lies on one trunk: the shirt with its folds is that surface, and
 * a pocket, a placket, a lapel or a belt rides a little above it. Arms and legs are limbs.ts.
 */
export type Molds = Record<Stuff, Mold>;
/** A place on a garment: the angle round it (0 straight ahead, right positive), the height, and how far it stands off. */
type Surface = (th: number, y: number, off?: number) => P3;

// Half the width, the front and the back, by height: a man's trunk and a slighter one.
const BROAD = through([
  [-0.05, 0.12, 0.085, 0.1], [0, 0.192, 0.122, 0.142], [0.06, 0.209, 0.133, 0.16], [0.13, 0.208, 0.138, 0.162], [0.22, 0.194, 0.142, 0.143], [0.3, 0.184, 0.142, 0.13], [0.4, 0.184, 0.143, 0.13],
  [0.5, 0.195, 0.148, 0.143], [0.6, 0.21, 0.153, 0.156], [0.68, 0.22, 0.147, 0.16], [0.76, 0.224, 0.126, 0.152], [0.8, 0.22, 0.109, 0.14], [0.838, 0.186, 0.092, 0.124], [0.872, 0.126, 0.08, 0.107], [0.892, 0.094, 0.075, 0.093], [0.92, 0.081, 0.072, 0.084],
]);
const SLIGHT = through([
  [-0.05, 0.12, 0.082, 0.1], [0, 0.196, 0.115, 0.145], [0.06, 0.214, 0.125, 0.162], [0.13, 0.209, 0.129, 0.16], [0.22, 0.183, 0.128, 0.134], [0.3, 0.165, 0.124, 0.115], [0.4, 0.162, 0.125, 0.113],
  [0.5, 0.172, 0.134, 0.124], [0.6, 0.186, 0.146, 0.136], [0.68, 0.196, 0.136, 0.141], [0.76, 0.2, 0.113, 0.135], [0.8, 0.194, 0.098, 0.125], [0.838, 0.163, 0.083, 0.111], [0.872, 0.111, 0.074, 0.098], [0.892, 0.084, 0.07, 0.086], [0.92, 0.073, 0.067, 0.078],
]);
/** Well filled out, as a clay figure is: how much wider and deeper than those tables, the middle most, the neck not at all. */
const FULL = through([[-0.05, 1.18, 1.14], [0.1, 1.22, 1.18], [0.28, 1.33, 1.32], [0.45, 1.36, 1.4], [0.62, 1.27, 1.26], [0.76, 1.17, 1.14], [0.84, 1.1, 1.06], [0.89, 1, 1]]);
/** The middle of a leg, to the side. */
export const HIP_X = 0.124;
export const slight = (o: Look) => o.style === "bun" || o.style === "long";
const HEM = 0.27, COLLAR = 0.914, /** Where the trouser legs end, under the belt. */ WAIST = 0.277;

function trunk(o: Look): Surface {
  const T = slight(o) ? SLIGHT : BROAD, bust = slight(o) ? 0.017 : 0.005;
  return (th, y, off = 0) => {
    const s = Math.sin(th), c = Math.cos(th), n = 2.35, k = (Math.abs(s) ** n + Math.abs(c) ** n) ** (-1 / n), full = FULL(y, 1), deep = FULL(y, 2), w = T(y, 1) * full + off, f = T(y, 2) * deep + off, b = T(y, 3) * mix(1, deep, 0.6) + off;
    let z = c > 0 ? -f * c * k : -b * c * k;
    const x = w * s * k;
    if (c > 0) z -= bust * bump(Math.abs(x), 0.078, 0.052) * bump(y, 0.605, 0.07);
    // The hollow of the spine, the shoulder blades.
    else z += -0.007 * bump(x, 0, 0.03) * smooth(0.25, 0.4, y) * smooth(0.85, 0.7, y) + 0.005 * bump(Math.abs(x), 0.09, 0.05) * bump(y, 0.68, 0.08);
    return [x, y, z];
  };
}
/** Cloth over a trunk: hanging folds, pulls from the armpits, and at the waist the slack of a tucked shirt. */
function draped(base: Surface, amount: number, tucked: boolean, seed: number): Surface {
  return (th, y, off = 0) => {
    const x = Math.sin(th), z = Math.cos(th), a = Math.abs(x);
    const hang = noise(x * 5.2 + seed, y * 2.1, z * 5.2) + 0.5 * noise(x * 11, y * 4.4 + seed, z * 11);
    const pull = 1 - Math.abs(noise(y * 9 - a * 7 * Math.sign(z || 1), a * 2.2 + seed, z * 1.5)) * 2.4;
    const low = smooth(0.62, 0.32, y), high = smooth(0.8, 0.88, y);
    let d = amount * (1 - high) * (0.0042 * hang * (0.6 + low) + 0.0035 * pull * (0.35 + 0.65 * smooth(0.2, 0.9, a)));
    if (tucked) d += amount * smooth(HEM, HEM + 0.045, y) * low * (0.009 + 0.0055 * noise(x * 6.5, seed + y * 3, z * 6.5)) - 0.013 * smooth(0.312, 0.296, y);
    return base(th, y, off + d);
  };
}
/** The angle at which a garment is `x` to the side, on its front or its back. */
const toward = (S: Surface, x: number, y: number, back = false) => { let t = Math.asin(clamp(x / S(Math.PI / 2, y)[0], -1, 1)); for (let i = 0; i < 4; i++) t += (x - S(t, y)[0]) / 0.2; t = clamp(t, -1.55, 1.55); return back ? Math.PI - t : t; };

/** Something sewn on: `x` and `y` across and along it (0 to 1), standing `lift` off the garment, its edge turned down and stitched. */
function sewn(m: Mold, S: Surface, nu: number, nv: number, x: (u: number, v: number) => number, y: (u: number, v: number) => number, lift: number | ((u: number, v: number) => number), colour: THREE.Color, o: { back?: boolean; edge?: number; uv?: [number, number] } = {}) {
  const c = new THREE.Color(), NU = nu + 2, NV = nv + 2;
  m.grid(NU, NV, (_u, _v, i, j) => {
    const u = clamp((i - 1) / nu), v = clamp((j - 1) / nv), yy = y(u, v), rim = i === 0 || j === 0 || i === NU || j === NV;
    return S(toward(S, x(u, v), yy, o.back), yy, rim ? -0.002 : typeof lift === "number" ? lift : lift(u, v));
  }, { flip: !o.back === x(1, 0.5) > x(0, 0.5), uv: o.uv ?? [3, 3], colour: (u, v) => { const i = Math.round(u * NU), j = Math.round(v * NV); return c.copy(colour).multiplyScalar(i < 1 || j < 1 || i > nu + 1 || j > nv + 1 ? o.edge ?? 0.62 : 1); } });
}
const button = (m: Mold, S: Surface, x: number, y: number, r: number, colour: THREE.Color, off = 0.006) => {
  const p = S(toward(S, x, y), y, off), dark = tint(colour, 0.55);
  m.grid(10, 3, (u, v) => { const a = u * Math.PI * 2, q = [0, 0.7, 1, 1.05][Math.round(v * 3)]!; return [p[0] + Math.sin(a) * r * q, p[1] + Math.cos(a) * r * q, p[2] - [0.0008, 0.0018, 0.0008, -0.003][Math.round(v * 3)]!]; }, { wrap: true, flip: true, colour: (_u, v) => (v < 0.2 ? dark : colour) });
};

/** Where a trouser leg starts on the hips: high in front and at the side, under the seat behind, between the legs. */
export function legSeat(o: Look): (side: -1 | 1, a: number, high: number) => P3 {
  const B = trunk(o);
  return (side, a, high) => {
    const out = Math.sin(a), ahead = Math.cos(a), up = smooth(-1, -0.62, out), leaves = mix(-0.05, ahead > 0 ? 0.185 : mix(0.185, 0.13, -ahead), up), y = mix(leaves, WAIST, high);
    // The same share of the trunk's width all the way up.
    const x = B(Math.PI / 2, y)[0] / B(Math.PI / 2, leaves)[0] * (HIP_X + (out > 0 ? 0.13 * out : -HIP_X * Math.sin(Math.min(1, -out / 0.72) * Math.PI / 2)));
    const wide = B(Math.PI / 2, y, 0.004)[0], lift = 0.006 + 0.002 * high, p = x >= wide * 0.995 ? B(Math.PI / 2, y, lift) : B(toward(B, x, y, ahead < 0), y, lift);
    return [side * Math.min(x, wide), y, p[2] * (out < 0 ? Math.min(1, Math.abs(ahead) * 2.2) : 1)];
  };
}

/** What a jacket leaves for the legs under it: how far ahead they may come at (x, y) of the trunk's frame, so a step stays under the hem. */
export function under(o: Look): ((x: number, y: number) => number) | undefined {
  if (!o.jacket) return undefined;
  const B = trunk(o), hem = o.knitJ ? 0.07 : 0.005, rows = through(Array.from({ length: 12 }, (_, i) => { const y = hem - 0.02 + i * 0.03; return [y, B(Math.PI / 2, y, 0.012)[0], -B(0, y, 0.012)[2]]; }));
  return (x, y) => { const at = Math.max(hem, y), w = rows(at, 1), low = Math.max(0, hem - y); return -rows(at, 2) * clamp(1 - Math.abs(x / w) ** 2.35) ** (1 / 2.35) - 1.1 * low; };
}

function trousers(o: Look, M: Molds, B: Surface) {
  // The waistband, under the belt: from there down the legs themselves are the trousers.
  const c = ink(o.pants);
  M.twill.grid(48, 3, (u, v) => B((u - 0.5) * Math.PI * 2, mix(0.235, 0.302, v), 0.004), { wrap: true, flip: true, uv: [16, 1.2], colour: c });
  if (!o.knit) sewn(M.twill, B, 2, 6, (u, v) => mix(-0.006, 0.02 * smooth(0, 0.25, v), u), (_u, v) => mix(0.1, 0.262, v), 0.0095, c);
  if (!o.belt) return;
  // The slanted front pockets, and the two behind; under a hem they would show through it.
  for (const s of [-1, 1]) {
    sewn(M.twill, B, 2, 6, (u, v) => s * (mix(0.166, 0.118, v) + (u - 0.5) * 0.011), (_u, v) => mix(0.14, 0.262, v), 0.0095, tint(c, 0.86), { edge: 0.45 });
    sewn(M.twill, B, 5, 1, (u) => s * mix(0.055, 0.135, u), (_u, v) => mix(0.176, 0.188, v), 0.0095, tint(c, 0.8), { back: true, edge: 0.45 });
  }
  const leather = ink(o.belt), wide = 0.0185, at = 0.284;
  M.leather.grid(48, 4, (u, v) => B((u - 0.5) * Math.PI * 2, at + wide * [-1, -0.9, 0, 0.9, 1][Math.round(v * 4)]!, [0.004, 0.0125, 0.0135, 0.0125, 0.004][Math.round(v * 4)]!), { wrap: true, flip: true, uv: [14, 0.5], colour: leather });
  for (const th of [0.62, -0.62, 1.75, -1.75, Math.PI]) {
    const back = Math.cos(th) < 0, x = B(th, at)[0];
    if (Math.abs(x) < 0.17) sewn(M.twill, B, 1, 3, (u) => x + (u - 0.5) * 0.013, (_u, v) => mix(at - 0.026, at + 0.026, v), 0.017, c, { back });
  }
  const b = B(0, at, 0.017), brass = ink(0xc9bfa6), gold = tint(brass, 0.75);
  for (const s of [-1, 1]) { M.plain.add(BAR, brass, b[0] + s * 0.024, b[1], b[2], 0, 0, 0, [0.006, 0.044, 0.006]); M.plain.add(BAR, brass, b[0], b[1] + s * 0.02, b[2], 0, 0, 0, [0.054, 0.006, 0.006]); }
  M.plain.add(BAR, gold, b[0] + 0.004, b[1], b[2] - 0.002, 0, 0, 0, [0.036, 0.0045, 0.005]);
}
const BAR = new THREE.BoxGeometry(1, 1, 1);

/** The shirt's fold-down collar on its stand: the points lie on the chest, open at the throat. */
function collar(m: Mold, S: Surface, c: THREE.Color, o: { spread: number; ribbed?: boolean; slim: boolean }) {
  const r = o.slim ? 0.9 : 1, shadeC = new THREE.Color();
  for (const [inner, flip] of [[false, true], [true, false]] as const) m.grid(30, 3, (u, v) => {
    const th = mix(0.3, Math.PI * 2 - 0.3, u), front = Math.abs(2 * u - 1) ** 5, y = mix(COLLAR - 0.026 - 0.024 * front, COLLAR + 0.022 - 0.03 * front, v), rr = (inner ? 0.079 : 0.084) * r;
    return [Math.sin(th) * rr, y, -Math.cos(th) * rr * 0.98 + 0.006];
  }, { flip, uv: [9, 1], colour: tint(c, inner ? 0.8 : 0.9) });
  // Seen from both sides: past the chin one looks into it.
  for (const flip of [false, true]) m.grid(44, 6, (u, v) => {
    const e = Math.abs(2 * u - 1), front = smooth(0.62, 1, e), th = mix(0.3, Math.PI * 2 - 0.3, u), side = Math.sin(th), q = v;
    const yTop = COLLAR + 0.024 - 0.034 * e ** 5, yEnd = COLLAR - 0.026 - 0.062 * front ** 1.4 * o.spread, y = mix(yTop, yEnd, q);
    const over = Math.sin(Math.min(1, q * 2.6) * Math.PI / 2), R = r * mix(0.083, 0.108 + 0.004 * front, over * (0.55 + 0.45 * q));
    let x = side * R + Math.sign(side) * front * q * 0.034 * o.spread, z = -Math.cos(th) * R * 0.98 + 0.006;
    // Down on the chest it lies on the shirt.
    if (z < 0) { const p = S(toward(S, x, y), y, 0.0085); z = Math.min(z, p[2]); }
    else { const p = S(toward(S, x, y, true), y, 0.0085); if (y < COLLAR - 0.004) z = Math.max(z, p[2]); }
    if (v === 1) { x *= 0.985; }
    return [x, y - (q > 0 ? 0 : 0.002), z];
  }, { flip, uv: [10, 1.4], colour: (u, v) => shadeC.copy(c).multiplyScalar(v > 0.93 || u < 0.012 || u > 0.988 ? 0.76 : o.ribbed && v > 0.7 ? 0.92 : 1) });
}
/** A band of ribs: round the neck of a knit, its hem. */
const ribs = (m: Mold, at: (u: number, v: number) => P3, colour: THREE.Color, n: number, nu: number, flip = true) => {
  const c = new THREE.Color();
  m.grid(nu, 4, at, { wrap: true, flip, uv: [n / 4, 0.4], colour: (u) => c.copy(colour).multiplyScalar(0.86 + 0.14 * Math.cos(u * Math.PI * 2 * n)) });
};

function top(o: Look, M: Molds, B: Surface, seed: number): Surface {
  const under = !!o.jacket, S = draped(B, o.knit ? 0.75 : under ? 0.4 : 1, !o.knit, seed), c = ink(o.shirt), slim = slight(o), worn = new THREE.Color();
  const cloth = o.knit ? M.knit : o.collar === "polo" ? M.pique : M.cotton, from = o.knit ? 0.2 : HEM - 0.012;
  const neck = (th: number) => (o.collar === "crew" ? COLLAR - 0.02 * smooth(1.6, 0, Math.abs(th)) : COLLAR - 0.046 * smooth(0.75, 0.1, Math.abs(th)));
  cloth.grid(under ? 44 : 56, 34, (u, v) => { const th = (u - 0.5) * Math.PI * 2; const y = mix(from, neck(th), v); return S(th, y, o.knit ? 0.011 + 0.01 * smooth(0.3, 0.2, y) : 0.007); }, {
    wrap: true, flip: true, uv: o.knit ? [36, 19] : [19, 11], colour: (u, v) => worn.copy(c).multiplyScalar(1 + 0.035 * noise(u * 22, v * 14, seed)),
  });
  if (o.knit) {
    // The hem's ribs draw in over the belt line.
    const rib = tint(c, 0.92);
    ribs(cloth, (u, v) => { const th = (u - 0.5) * Math.PI * 2, y = mix(0.148, 0.208, v); return S(th, y, 0.0225 - 0.004 * bump(v, 0, 0.3) + 0.0015 * Math.cos(u * Math.PI * 2 * 72)); }, rib, 72, 108);
  }
  if (o.collar === "crew") ribs(o.knit ? M.knit : M.cotton, (u, v) => {
    const th = (u - 0.5) * Math.PI * 2, y = neck(th) + 0.001, a = mix(-0.6, 2.7, v), p = S(th, y, 0.002), k = 0.0095;
    return [p[0] + Math.sin(th) * k * Math.cos(a), y + k * Math.sin(a) * 1.25, p[2] - Math.cos(th) * k * Math.cos(a)];
  }, tint(c, o.knit ? 0.88 : 0.94), 60, 90);
  if (o.collar !== "crew") {
    collar(cloth, S, c, { spread: o.collar === "polo" ? 0.85 : 1, slim, ribbed: o.collar === "polo" });
    const low = o.collar === "polo" ? 0.7 : HEM + 0.012, white = ink(0xf4f1ea);
    sewn(cloth, S, 3, 20, (u) => mix(-0.0165, 0.0165, u), (_u, v) => mix(low, COLLAR - 0.05, v), 0.0098, c, { edge: 0.68, uv: [0.6, 8] });
    for (let i = 0; i < (o.collar === "polo" ? 2 : 6); i++) button(M.plain, S, 0, COLLAR - 0.075 - i * (o.collar === "polo" ? 0.05 : 0.088), 0.0062, white, 0.011);
    if (o.collar === "shirt" && !under) {
      // A chest pocket on their left, the yoke's seam across the back.
      sewn(cloth, S, 5, 6, (u) => mix(-0.128, -0.056, u), (u, v) => mix(0.545 - 0.01 * (1 - Math.abs(2 * u - 1)), 0.628, v), 0.0098, c, { edge: 0.68 });
      sewn(cloth, S, 5, 1, (u) => mix(-0.128, -0.056, u), (_u, v) => mix(0.614, 0.628, v), 0.0108, c, { edge: 0.74 });
      sewn(cloth, S, 24, 1, (u) => mix(-0.185, 0.185, u), (u, v) => 0.735 + 0.012 * (1 - (2 * u - 1) ** 2) + v * 0.004, 0.0085, tint(c, 0.8), { back: true });
    }
  }
  return S;
}

/** A blazer with notched lapels, or a cardigan: open in front, the shirt to be seen between. */
function jacket(o: Look, M: Molds, B: Surface, seed: number): Surface {
  const knit = !!o.knitJ, S0 = draped(B, knit ? 0.9 : 0.55, false, seed + 4), c = ink(o.jacket!), m = knit ? M.knit : M.wool, worn = new THREE.Color();
  const low = knit ? 0.1 : 0.005, close = knit ? 0.46 : 0.39, thick = 0.021;
  const S: Surface = (th, y, off = 0) => S0(th, y, off + thick + 0.034 * smooth(0.28, 0.06, y) + 0.01 * smooth(0.5, 0.36, y) * smooth(0.2, 0.36, y));
  const slit = (y: number) => (y < close ? 0.017 + (knit ? 0.05 : 0.2) * (close - y) ** 1.35 : 0.017 + (knit ? 0.17 : 0.18) * (y - close));
  const at = (u: number, y: number): P3 => { const a = toward(S, slit(y), y); return S(mix(a, Math.PI * 2 - a, clamp(u)), y, 0); };
  m.grid(60, 32, (_u, v, i) => {
    const y = mix(low, COLLAR - 0.006, v), p = at((i - 1) / 58, y);
    // The edge turns in, so the cloth has a thickness.
    return i === 0 || i === 60 ? [p[0] * 0.96, p[1], p[2] + 0.014] : p;
  }, { flip: true, uv: knit ? [36, 20] : [12, 6], colour: (u, v) => worn.copy(c).multiplyScalar(1 + 0.04 * noise(u * 24, v * 12, seed) - (v < 0.02 ? 0.25 : 0)) });
  if (knit) {
    const rib = tint(c, 0.9), rc = new THREE.Color();
    for (const s of [-1, 1]) m.grid(8, 46, (u, v) => {
      const y = mix(low, COLLAR - 0.012, v), x = slit(y) - 0.003 + u * 0.03;
      return S(s * toward(S, x, y), y, u === 0 || u === 1 ? -0.003 : 0.0065);
    }, { flip: s > 0, uv: [1.6, 22], colour: (_u, v) => rc.copy(rib).multiplyScalar(0.88 + 0.12 * Math.cos(v * Math.PI * 2 * 46)) });
    m.grid(150, 4, (u, v) => { const y = mix(low - 0.03, low + 0.028, v), p = at(u, Math.max(low, y)), k = 1 + 0.012 * Math.cos(u * Math.PI * 150) + 0.02 * (v > 0 && v < 1 ? 1 : 0); return [p[0] * k, y, p[2] * k]; }, { flip: true, uv: [36, 1], colour: (u) => rc.copy(rib).multiplyScalar(0.88 + 0.12 * Math.cos(u * Math.PI * 150)) });
    for (let i = 0; i < 5; i++) { const y = close - 0.01 - i * 0.075; button(M.plain, S, slit(y) + 0.012, y, 0.0088, ink(0xf6efe6), 0.0085); }
    for (const s of [-1, 1]) sewn(m, S, 6, 6, (u) => s * mix(0.075, 0.165, u), (_u, v) => mix(0.145, 0.25, v), 0.005, c, { edge: 0.7 });
    return S;
  }
  // Lapels fold back from the button up; above the notch the collar goes on round the neck.
  for (const s of [-1, 1]) m.grid(7, 18, (u, v) => {
    const y0 = mix(close - 0.005, 0.752, v), wide = 0.082 * smooth(0, 0.85, v) ** 0.8, y = y0 + 0.028 * u * smooth(0.6, 1, v), x = slit(y0) - 0.004 + u * wide;
    return S(s * toward(S, x, y), y, u === 1 || v === 1 ? 0.001 : 0.0075 + 0.005 * Math.sin(u * Math.PI * 0.8));
  }, { flip: s > 0, uv: [1, 5], colour: (u, v) => worn.copy(c).multiplyScalar(u > 0.93 || v > 0.97 ? 0.66 : u < 0.05 ? 0.9 : 1.05) });
  // The collar: a soft band folded down round the shirt's own, its ends running out along the lapels.
  const R = slight(o) ? 0.94 : 1.04;
  for (const flip of [false, true]) m.grid(48, 6, (u, v) => {
    const q = 2 * u - 1, e = Math.abs(q), down = smooth(0.5, 1, e), th = Math.PI - q * 2.36, fold = Math.sin(v * Math.PI), y = mix(0.914, 0.822, down ** 1.3) - v * mix(0.036, 0.03, down);
    const r = (mix(0.104, 0.128, v) + 0.012 * fold) * R, x = Math.sin(th) * r * (1 + 0.1 * down), z = -Math.cos(th) * r + 0.008, on = S(toward(S, x, y, z > 0), Math.min(y, COLLAR), v === 1 ? 0.002 : 0.009 + 0.006 * fold);
    // Over the shoulder it goes from the back to the front on its own.
    return [x, y, mix(z, z < 0 ? Math.min(z, on[2]) : Math.max(z, on[2]), smooth(0.005, 0.05, Math.abs(z)))];
  }, { flip, uv: [9, 1], colour: (_u, v) => worn.copy(c).multiplyScalar(v > 0.9 ? 0.7 : 1.04) });
  for (const s of [-1, 1]) sewn(m, S, 7, 2, (u) => s * mix(0.072, 0.168, u), (u, v) => mix(0.14, 0.182, v) + 0.006 * u, 0.007, c, { edge: 0.6 });
  sewn(m, S, 6, 1, (u) => -mix(0.1, 0.165, u), (u, v) => mix(0.6, 0.617, v) + 0.012 * u, 0.006, tint(c, 0.92), { edge: 0.6 });
  sewn(m, S, 1, 24, (u) => (u - 0.5) * 0.004, (_u, v) => mix(0.02, 0.86, v), 0.002, tint(c, 0.72), { back: true });
  for (const y of [close - 0.012, close - 0.1]) button(M.plain, S, slit(y) + 0.02, y, 0.0105, ink(0x3a3230), 0.006);
  return S;
}

function badge(M: Molds, S: Surface) {
  const cord = ink(0x2b2d38), x = -0.07, y = 0.55, edge = (yy: number) => S(toward(S, x + 0.041, yy), yy, 0.018)[2], lean = (edge(y - 0.02) - edge(y - 0.133)) / 0.113, tip: P3 = [x, y, edge(y - 0.02) + 0.02 * lean];
  // Round the back of the neck, then down the chest.
  M.plain.strand((t) => S(mix(0.95, Math.PI * 2 - 0.95, t), COLLAR - 0.016, 0.009), 20, 5, () => [0.0048, 0.0014], () => [0, 1, 0], cord);
  for (const s of [-1, 1]) {
    const root = S(s * 0.95, COLLAR - 0.016, 0.009);
    M.plain.strand((t) => { const xx = mix(root[0], x, t), yy = mix(root[1], y, t), p = S(toward(S, xx, yy), yy, 0.0145 + 0.003 * Math.sin(t * Math.PI)); return t === 1 ? tip : [xx, yy, Math.min(p[2], mix(root[2], tip[2], t))]; }, 16, 5, () => [0.0048, 0.0014], () => [0, 0, -1], cord);
  }
  const put = (w: number, h: number, d: number, c: number, dx: number, dy: number, dz: number) => M.plain.add(BAR, ink(c), x + dx, y + dy, tip[2] - 0.004 + dz + dy * lean, lean, 0, 0, [w, h, d]);
  put(0.012, 0.022, 0.006, 0xb9bcc4, 0, -0.008, 0);
  put(0.082, 0.114, 0.0055, 0xffffff, 0, -0.076, 0);
  put(0.082, 0.026, 0.0062, 0x5b4cf0, 0, -0.034, 0);
  put(0.03, 0.034, 0.0062, 0xc3cad8, -0.019, -0.074, 0);
  for (const [w, dx, dy] of [[0.028, 0.017, -0.064], [0.02, 0.013, -0.076], [0.062, 0, -0.106], [0.044, -0.009, -0.117]] as const) put(w, 0.005, 0.0062, 0x8b92a3, dx, dy, 0);
}

/** The throat and the neck, down into the open collar. */
function neckline(m: Mold, skin: THREE.Color, slim: boolean) {
  const N = through([[0.78, 0.13, 0.088, 0.09], [0.84, 0.098, 0.073, 0.088], [0.875, 0.073, 0.063, 0.082], [0.92, 0.063, 0.058, 0.073], [0.97, 0.0615, 0.058, 0.07], [1.03, 0.064, 0.06, 0.07]]), k = slim ? 0.88 : 1.02, c = new THREE.Color();
  m.grid(32, 14, (u, v) => {
    const th = (u - 0.5) * Math.PI * 2, y = mix(0.78, 1.03, v), s = Math.sin(th), co = Math.cos(th);
    // The two cords from the ears to the breastbone, and the hollow between them.
    const a = Math.abs(th), cord = 0.0045 * bump(a, mix(0.25, 1.5, smooth(0.84, 1.03, y)), 0.2) * smooth(0.84, 0.88, y) - 0.005 * bump(th, 0, 0.2) * bump(y, 0.862, 0.014) + (slim ? 0.001 : 0.0045) * bump(th, 0, 0.16) * bump(y, 0.952, 0.012);
    return [s * (N(y, 1) * k + cord), y, -co * ((co > 0 ? N(y, 2) : N(y, 3)) * k + cord) + 0.004 - 0.018 * smooth(0.86, 1.02, y)];
  }, { wrap: true, flip: true, uv: [6, 4], colour: (u, v) => c.copy(skin).multiplyScalar(0.95 + 0.04 * noise(u * 20, v * 12, 2)) });
}

/** The trunk of one person: skin at the throat, shirt, trousers, belt, jacket and badge. The arms' sleeves follow in limbs.ts. */
export function dress(o: Look, M: Molds, neck: Mold) {
  const B = trunk(o), seed = (o.shirt % 97) / 7, skin = flesh(o.skin);
  neckline(neck, skin, slight(o));
  trousers(o, M, B);
  const shirt = top(o, M, B, seed), outer = o.jacket ? jacket(o, M, B, seed) : shirt;
  if (o.badge) badge(M, outer);
}

/** A shoe with its sock, for the right foot (the left is its mirror image); the ankle is the origin, 0.1 over the floor. */
export function shoe(o: Look, m: Mold, side: -1 | 1) {
  const sneaker = o.kind === "sneaker", c = ink(o.shoes), sole = ink(sneaker ? 0xf2f1ec : 0x2c1f17), worn = new THREE.Color();
  // By how far ahead of the heel: the inside and the outside edge, and how high the upper is.
  const LAST = through([[0, 0, 0, 0.06], [0.004, 0.018, 0.018, 0.07], [0.012, 0.03, 0.03, 0.08], [0.03, 0.04, 0.04, 0.094], [0.09, 0.044, 0.045, 0.098], [0.16, 0.044, 0.049, 0.09], [0.22, 0.05, 0.058, 0.07], [0.27, 0.05, 0.058, 0.055], [0.31, 0.041, 0.048, 0.045], [0.337, 0.024, 0.028, 0.034], [0.346, 0.013, 0.015, 0.027], [0.35, 0, 0, 0.02]]);
  const L = 0.35, HEEL = 0.082, floor = -0.1, under = sneaker ? 0.03 : 0.018, edge = sneaker ? 0.006 : 0.004;
  const z = (d: number) => HEEL - d, x = (v: number) => side * v;
  const steps = [0, 0.004, 0.012, 0.03, 0.06, 0.09, 0.12, 0.145, 0.17, 0.195, 0.22, 0.245, 0.27, 0.29, 0.31, 0.325, 0.338, 0.346, 0.35], nv = steps.length - 1;
  m.grid(20, nv, (u, _v, _i, j) => {
    const d = steps[j]!, a = u * Math.PI, inn = LAST(d, 1), out = LAST(d, 2), h = LAST(d, 3), co = Math.cos(a), si = Math.sin(a), crease = 0.0022 * bump(d, 0.232, 0.006) * si - 0.0018 * bump(d, 0.243, 0.005) * si;
    const X = (co > 0 ? out : -inn) * Math.abs(co) ** 0.62, Y = floor + under + (h - under * 0.4) * si ** 0.72 * (1 - 0.1 * co) + crease;
    return [x(X), Y, z(d) + (j === 0 ? 0.004 * si : 0)];
  }, { flip: side > 0, uv: [2.4, 4], colour: (u, v) => { const d = steps[Math.round(v * nv)]!, si = Math.sin(u * Math.PI); return worn.copy(c).multiplyScalar((sneaker && d > 0.285 ? 0.93 : 1) * (0.9 + 0.12 * si) * (Math.abs(d - (sneaker ? 0.28 : 0.27)) < 0.008 && si > 0.35 ? 0.8 : 1)); } });
  const heel = (d: number) => (sneaker ? 0 : 0.006 * smooth(0.11, 0.15, d) * smooth(0.3, 0.2, d)) + 0.012 * smooth(0.28, 0.35, d);
  // The sole: its side all round, then its underside.
  const RING = 36, edgeAt = (u: number): [number, number] => {
    const t = u * 2, inner = t < 1, k = inner ? t : 2 - t, d = L * (0.5 - 0.5 * Math.cos(k * Math.PI)), w = LAST(clamp(d, 0, L), inner ? 1 : 2) + edge * Math.sin(k * Math.PI) ** 0.4;
    return [(inner ? -1 : 1) * w, z(d) + (k < 0.5 ? edge : -edge) * (1 - Math.sin(k * Math.PI) ** 0.5)];
  };
  m.grid(RING, 4, (u, _v, _i, j) => { const [X, Z] = edgeAt(u), y = [0, 0, 0.6, 1, 1.05][j]!, k = [0.86, 1, 1.01, 1, 0.9][j]!, d = HEEL - Z; return [x(X * k), floor + (y ? under * y : heel(d)), mix(HEEL - L / 2, Z, mix(1, k, 0.35))]; },
    { wrap: true, flip: side > 0, uv: [6, 0.3], colour: (_u, v) => worn.copy(sole).multiplyScalar(v < 0.3 ? 0.7 : v > 0.6 && sneaker ? 0.94 : 1) });
  m.grid(RING, 1, (u, v) => { const [X, Z] = edgeAt(u); return [x(X * 0.86 * v), floor + heel(HEEL - mix(HEEL - L / 2, Z, v)), mix(HEEL - L / 2, Z, v * 0.95)]; }, { wrap: true, flip: side > 0, colour: tint(sole, 0.6) });
  // The opening with the sock in it.
  const sock = sneaker ? ink(0xe8e6e0) : tint(ink(o.pants), 0.55);
  m.grid(20, 6, (u, v) => { const a = u * Math.PI * 2, y = mix(-0.03, 0.055, v), r = mix(0.041, 0.031, v); return [Math.sin(a) * r, y, -Math.cos(a) * r * 1.18 + 0.006]; }, { wrap: true, flip: true, uv: [4, 3], colour: (_u, v) => worn.copy(sock).multiplyScalar(0.9 + 0.1 * Math.cos(v * 40)) });
  m.grid(24, 5, (u, v) => { const a = u * Math.PI * 2, t = v * Math.PI * 1.2 - 0.5, fw = -Math.cos(a), k = 0.0075; return [Math.sin(a) * (0.0455 + k * Math.cos(t)), -0.006 + 0.012 * fw * (fw > 0 ? 1 : -0.4) + k * Math.sin(t) - (fw < -0.5 ? 0.012 * (-fw - 0.5) : 0), 0.004 + fw * (0.057 + k * Math.cos(t))]; }, { wrap: true, flip: true, uv: [4, 0.4], colour: tint(c, 0.86) });
  const vamp = (d: number, a: number, off: number): P3 => { const co = Math.cos(a), si = Math.sin(a), h = LAST(d, 3); return [x((co > 0 ? LAST(d, 2) : -LAST(d, 1)) * Math.abs(co) ** 0.62 * (1 + off * 8)), floor + under + (h - under * 0.4) * si ** 0.72 * (1 - 0.1 * co) + off, z(d)]; };
  if (sneaker) for (let i = 0; i < 5; i++) { const d = 0.165 + i * 0.02; m.strand((t) => vamp(d + 0.004 * Math.sin(t * Math.PI), mix(1.05, 2.1, t), 0.004), 8, 5, () => [0.0042, 0.0024], () => [0, 1, -0.3], ink(0xffffff)); }
  else {
    // A penny loafer: the strap over the vamp, the raised seam round the toe.
    m.grid(16, 3, (u, v) => vamp(mix(0.172, 0.203, v) + 0.004 * Math.cos(u * Math.PI * 2), mix(0.12, Math.PI - 0.12, u), v === 0 || v === 1 ? 0 : 0.0042), { flip: side > 0, uv: [2, 0.4], colour: tint(c, 0.8) });
    m.strand((t) => { const q = 2 * t - 1; return vamp(mix(0.312, 0.21, Math.abs(q) ** 2.2), Math.PI / 2 - q * 0.86, 0.001); }, 22, 5, () => [0.0032, 0.0028], () => [0, 1, 0], tint(c, 0.7));
  }
}
