import * as THREE from "three";
import { Mold, bump, clamp, ink, mix, smooth, through, tint, type P3 } from "./mold";

/**
 * A head (PRD §12.12.6) in the friendly clay look the owner chose on 30 Dec 2026: big and round, dots for eyes, thick brows,
 * a small nose, a thin smile and hair in one tidy thick shape. Nothing in it tries to be a real person's skin or features: a
 * nearly real face at this size looked eerie. Its origin is where the bubble above the head measures from; −z is ahead.
 */
export interface Face {
  /** Wider or narrower than most (1), and the same for the jaw, the nose and the brows. */
  wide?: number; jaw?: number; nose?: number; brow?: number;
}
export type Hair = "bun" | "short" | "crop" | "long" | "bangs" | "waves" | "quiff";
/** The middle of the head over its origin, and half its height, width and depth. */
const MID = 0.075, H = 0.212, W = 0.19, D = 0.186;
export const EYE = { x: 0.063, y: MID + 0.004 } as const;
const MOUTH = { y: MID - 0.098, half: 0.034 } as const;
const N = 2.2;

const round = (t: number) => clamp(1 - Math.abs(t) ** N) ** (1 / N);
const across = (y: number, f: Face) => { const t = (y - MID) / H; return W * (f.wide ?? 1) * round(t) * mix(1, 0.96 * (f.jaw ?? 1), smooth(0, -0.8, t)); };
/** The skull at an angle round it (0 is straight ahead, right is positive) and a height. */
export function skull(th: number, y: number, f: Face = {}): P3 {
  const s = Math.sin(th), c = Math.cos(th), k = (Math.abs(s) ** N + Math.abs(c) ** N) ** (-1 / N);
  return [across(y, f) * s * k, y, -D * round((y - MID) / H) * c * k];
}
/** The face's own z over (x, y), its front only. */
export const faceZ = (x: number, y: number, f: Face): number => -D * round((y - MID) / H) * round(x / Math.max(1e-6, across(y, f)));

/** The head itself, its nose and its ears; without `ears` where long hair covers them. */
export function sculpt(m: Mold, skin: THREE.Color, f: Face, ears = true) {
  const blush = skin.clone().multiply(new THREE.Color(1.03, 0.74, 0.7)), c = new THREE.Color();
  m.grid(44, 26, (u, v) => skull((u - 0.5) * Math.PI * 2, MID - H * Math.cos(v * Math.PI), f), {
    wrap: true, flip: true, uv: [9, 9], colour: (_u, _v, [x, y, z]) => c.copy(skin).lerp(blush, z < 0 ? 0.45 * bump(Math.abs(x), 0.1, 0.04) * bump(y, MID - 0.058, 0.036) : 0),
  });
  const n = f.nose ?? 1, ny = MID - 0.036, nz = faceZ(0, ny, f), tip = skin.clone().lerp(blush, 0.4);
  m.grid(18, 12, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI, y = -Math.cos(b), low = 1 - 0.18 * y; return [Math.sin(b) * Math.sin(a) * 0.0185 * n * low, ny + y * 0.0265 * n, nz - 0.004 - Math.sin(b) * Math.cos(a) * 0.0225 * n * low]; }, { wrap: true, flip: true, uv: [1, 1], colour: tip });
  // Ears: round and thick, a soft hollow in the middle.
  if (ears) for (const s of [-1, 1] as const) {
    const base = skull(s * 1.6, MID - 0.012, f), cy = Math.cos(0.35), sy = Math.sin(0.35), inner = skin.clone().lerp(blush, 0.8);
    const rings = [[0, 0.012], [0.35, 0.0125], [0.58, 0.016], [0.74, 0.0235], [0.88, 0.0235], [1, 0.015], [0.99, 0.004], [0.85, -0.006], [0.5, -0.02]] as const;
    m.grid(26, rings.length - 1, (u, _v, _i, j) => {
      const a = u * Math.PI * 2, [r, off] = rings[j]!, up = Math.sin(a) * r * 0.043, w = -Math.cos(a) * r * 0.034 * (1 - 0.12 * Math.max(0, -Math.sin(a)));
      return [base[0] + s * (off * cy + (w + 0.02) * sy), base[1] + up, base[2] + 0.01 + w * cy - off * sy * 0.3];
    }, { wrap: true, flip: s > 0, uv: [1, 1], colour: (_u, v) => (v < 0.3 ? inner : skin) });
  }
}

/** One eye, its middle at the origin: a dark upright bean and the light it catches. Both eyes wear it. */
export function eye(m: Mold) {
  m.grid(20, 12, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI; return [Math.sin(b) * Math.sin(a) * 0.0132, -Math.cos(b) * 0.0192, -Math.sin(b) * Math.cos(a) * 0.0075]; }, { wrap: true, flip: true, colour: ink(0x17110f) });
  m.grid(12, 5, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI; return [0.0042 + Math.sin(b) * Math.sin(a) * 0.0036, 0.0078 - Math.cos(b) * 0.0042, -0.0062 - Math.sin(b) * Math.cos(a) * 0.002]; }, { wrap: true, flip: true, colour: ink(0xffffff) });
}
/** Where an eye sits, on the face. */
export const eyeAt = (s: -1 | 1, f: Face): P3 => [s * EYE.x, EYE.y, faceZ(EYE.x, EYE.y, f) - 0.0005];

/** One brow, lying on the face; its middle is the origin of its mesh, which is put back at `at`. */
export function brow(m: Mold, side: -1 | 1, hair: THREE.Color, f: Face): P3 {
  const thick = 0.0082 * (f.brow ?? 1), at: P3 = [side * 0.064, MID + 0.064, faceZ(0.064, MID + 0.064, f)];
  m.strand((t) => { const x = mix(0.034, 0.097, t), y = MID + 0.062 + 0.0125 * Math.sin((t * 0.86 + 0.14) * Math.PI) - 0.004 * t; return [side * x - at[0], y - at[1], faceZ(x, y, f) - 0.001 - at[2]]; }, 14, 9,
    (t) => { const end = Math.sqrt(clamp(1 - (2 * t - 1) ** 6)); return [thick * end * mix(1.06, 0.8, t), 0.0055 * end]; }, (_t, p) => [p[0] * 1.5, 0.05, -1], hair, [0.4, 1]);
  return at;
}

const smile = (x: number) => MOUTH.y + 0.0105 * (x / MOUTH.half) ** 2;
/** The thin smile, and under it the mouth: `open` from 0 to 1 moves its points. */
export function mouth(m: Mold, inside: Mold, skin: THREE.Color, f: Face): (pos: THREE.BufferAttribute, open: number) => void {
  m.strand((t) => { const x = mix(-MOUTH.half, MOUTH.half, t), y = smile(x); return [x, y, faceZ(x, y, f) - 0.0004]; }, 20, 7, (t) => { const end = Math.sqrt(clamp(1 - (2 * t - 1) ** 8)); return [0.0031 * end, 0.0021 * end]; }, () => [0, 0, -1], skin.clone().multiply(new THREE.Color(0.52, 0.34, 0.32)));
  const NU = 18, rows = [0, 0.3, 0.3, 0.68, 0.68, 1], cols = [0xf7f2ea, 0xf7f2ea, 0x5a211f, 0x5a211f, 0xd9706c, 0xd9706c].map(ink);
  const at = (i: number, j: number, open: number): P3 => { const q = (i / NU) * 2 - 1, x = q * MOUTH.half * 0.9, y = smile(x) - 0.001 - rows[j]! * 0.042 * open * Math.sqrt(clamp(1 - Math.abs(q) ** 2.4)); return [x, y, faceZ(x, y, f) - 0.0014]; };
  inside.grid(NU, rows.length - 1, (_u, _v, i, j) => at(i, j, 1), { flip: false, colour: (_u, v) => cols[Math.round(v * (rows.length - 1))]! });
  return (pos, open) => { for (let j = 0; j < rows.length; j++) for (let i = 0; i <= NU; i++) pos.setXYZ(j * (NU + 1) + i, ...at(i, j, open)); pos.needsUpdate = true; };
}

// Where the hair starts over the head's middle, by the angle round it: the forehead, the temple, the sideburn, over the ear, the nape.
const CUT = through([[0, 0.114], [0.45, 0.112], [0.72, 0.104], [0.9, 0.072], [1.02, 0.018], [1.12, -0.018], [1.24, -0.03], [1.36, -0.024], [1.47, 0.002], [1.57, 0.036], [1.74, 0.036], [1.92, -0.01], [2.12, -0.076], [2.42, -0.126], [2.8, -0.146], [3.15, -0.15]]);
/** Drawn up to a knot: no sideburn, only a soft bend before the ear. */
const DRAWN = through([[0, 0.12], [0.45, 0.116], [0.8, 0.092], [1.08, 0.048], [1.3, 0.018], [1.46, 0.022], [1.6, 0.038], [1.76, 0.034], [1.94, -0.01], [2.14, -0.07], [2.42, -0.116], [2.8, -0.136], [3.15, -0.14]]);
/** Where long hair ends, under the head's middle, and how far round the face it hangs from. */
const HEM = -0.292, SIDE = 1.08;
/** Soft ridges side by side, `n` of them: 1 on a ridge, 0 in the groove between two. */
const comb = (n: number) => (0.5 - 0.5 * Math.cos(n * Math.PI * 2)) ** 0.6;
/**
 * The hair, as a sculptor would model it: one smooth thick shape with a clean rounded edge, and on it, by style, a few thick
 * locks side by side, all combed one way. `over`: worn under a cap, so it stays flat.
 */
export function coif(m: Mold, style: Hair, colour: THREE.Color, f: Face, over = false) {
  const c = new THREE.Color(), groove = tint(colour, 0.62), way = (f.jaw ?? 1) > 1.05 ? -1 : 1, long = style === "long" || style === "bangs";
  const shade = (dip: number) => c.copy(colour).lerp(groove, dip);
  /** Straight out from the head's middle (`d`, any length) to its skin and `h` further. */
  const out = (d: P3, h: number): P3 => {
    let k = 1;
    for (let i = 0; i < 3; i++) k = (Math.abs(d[0] / across(MID, f) / mix(1, 0.96 * (f.jaw ?? 1), smooth(0, -0.8, (d[1] * k) / H))) ** N + Math.abs(d[1] / H) ** N + Math.abs(d[2] / D) ** N) ** (-1 / N);
    k += h / Math.hypot(...d);
    return [d[0] * k, MID + d[1] * k, d[2] * k];
  };
  const line = (th: number): number => {
    const a = Math.abs(th);
    if (!long) return (style === "bun" ? DRAWN : CUT)(Math.min(3.15, a), 1);
    // Over the forehead a straight fringe, or an arch that opens from a parting; from the temples down to the hem.
    const front = style === "bangs" ? 0.1 - 0.012 * (a / SIDE) ** 2 : 0.158 - 0.085 * smooth(0, 0.95, Math.abs(th - 0.24 * way));
    return mix(front, HEM, smooth(SIDE - 0.13, SIDE + 0.07, a));
  };
  // The same line as points, twice round so a place near the seam has both its sides.
  const RIM = 480, rim = Float32Array.from({ length: RIM * 2 }, (_, i) => line((((i + RIM / 2) % RIM) / RIM) * Math.PI * 2 - Math.PI)), step = (Math.PI * 2 * W) / RIM;
  /** How far a place over the edge is from it, measured along the head: the edge is round by this, also where it bends. */
  const far = (th: number, y: number, e: number): number => {
    const at = ((th + Math.PI * 2) / (Math.PI * 2)) * RIM, mid = Math.round(at), reach = Math.ceil(soft / step);
    let near = y - e;
    for (let i = mid - reach; i < mid + reach; i++) {
      const x = (i - at) * step, a = rim[i]!, b = rim[i + 1]!, k = clamp((-x * step + (y - a) * (b - a)) / (step * step + (b - a) ** 2));
      near = Math.min(near, Math.hypot(x + k * step, y - a - k * (b - a)));
    }
    return near;
  };
  const thick = over ? 0.012 : { bun: 0.02, short: 0.015, crop: 0.017, long: 0.024, bangs: 0.024, quiff: 0.014, waves: 0.014 }[style], soft = long ? 0.034 : 0.02;
  /** A place on the outside of the hair, `v` from its edge to the crown; `lie` says how much it stands up there. */
  const cap = (th: number, v: number, lie: (y: number, p: P3) => number, inside = false): P3 => {
    const e = line(th), fall = long ? Math.max(0, -e) : 0, from = Math.asin(clamp((e + fall) / H, -1, 1)), q = v * (fall + (Math.PI / 2 - from) * H);
    const y = q < fall ? e + q : H * Math.sin(from + (q - fall) / H), off = far(th, y, e);
    const p = skull(th, MID + Math.max(y, long ? 0 : -H), f), r = clamp(off / soft), edge = Math.sqrt(clamp(1 - (1 - r) ** 2));
    const h = inside ? -0.006 * r : (thick + (long ? 0.014 * smooth(0.16, 0.01, y) : 0) + lie(y, p)) * (long ? 1 : mix(0.6, 1, smooth(-0.1, 0.09, y))) * edge - (long ? 0 : 0.004 * (1 - r));
    // Long hair hangs straight from the widest place, and turns in a little at its end.
    if (long && y < 0) { const k = (1 + h / Math.hypot(p[0], p[2])) * (1 - 0.09 * smooth(-0.1, HEM, y)); return [p[0] * k, MID + y, p[2] * k]; }
    const n = Math.hypot(p[0], y, p[2]) || 1, k = 1 + h / n;
    return [p[0] * k, MID + y * k, p[2] * k];
  };
  const KNOT = Math.atan2(0.212, 0.112), kc = Math.cos(KNOT), ks = Math.sin(KNOT);
  /** The combed-over top of short hair: 1 on it, 0 on the cropped sides and over the parting. */
  const swept = (y: number, p: P3) => smooth(0.04, 0.14, y) * smooth(-0.092, -0.066, p[0] * way) * smooth(0.19, 0.09, p[0] * way) * smooth(0.17, 0.07, p[2]);
  /** How deep a groove is at a place, 0 to 1. */
  const dip = (th: number, y: number, p: P3): number => {
    if (over) return 0;
    // Every ridge runs to the knot.
    if (style === "bun") { const near = y * kc - p[2] * ks, r = Math.hypot(p[0], near); return (1 - comb((Math.atan2(p[0], near) / (Math.PI * 2)) * 16)) * smooth(0.03, 0.1, r); }
    // From a side parting across the top, every ridge on its way to the other ear.
    if (style === "short") return (1 - comb(Math.atan2(y - 0.01, -p[2] + 0.01) * 2.1 + 0.2)) * swept(y, p) * smooth(0.19, 0.12, p[0] * way) * smooth(0.13, 0.03, p[2]);
    if (!long) return 0;
    const parting = style === "long" ? bump(p[0], 0.045 * way, 0.009) * smooth(0.03, -0.04, p[2]) * smooth(0.1, 0.15, y) : 0;
    return Math.max(parting * 1.6, (1 - comb((th / (Math.PI * 2)) * 18)) * smooth(0.185, 0.1, y));
  };
  // The points stand closer together where long hair turns down beside the face.
  const NU = over ? 60 : long ? 168 : style === "short" ? 160 : 112, NV = long ? 40 : style === "short" ? 52 : 26, turn = (u: number) => { const a = (u - 0.5) * 2; return long ? Math.PI * (a - 0.12 * (Math.sin(Math.PI * 2 * a))) : Math.PI * a; };
  const lift = (y: number, p: P3) => (style === "short" && !over ? swept(y, p) * (0.013 + 0.01 * smooth(-0.02, -0.14, p[2])) : style === "quiff" && !over ? 0.03 * smooth(0.09, 0.16, y) * smooth(0.02, -0.1, p[2]) * smooth(0.17, 0.08, Math.abs(p[0])) : 0);
  const dips = new Float32Array((NU + 1) * (NV + 1));
  m.grid(NU, NV, (u, v, i, j) => { const th = turn(u); return cap(th, v ** 1.5, (y, p) => { const g = dip(th, y, p); dips[j * (NU + 1) + i] = Math.min(1, g); return lift(y, p) - 0.0055 * g; }); },
    { wrap: true, flip: true, uv: [5, 1], colour: (u, v) => shade(0.8 * dips[Math.round(v * NV) * (NU + 1) + Math.round(u * NU)]!) });
  if (long) m.grid(NU, 14, (u, v) => cap(turn(u), v * 0.6, () => 0, true), { wrap: true, uv: [5, 1], colour: groove });
  if (over) return;
  /** Points closer together towards both ends, so those come out round. */
  const ends = (t: number) => mix(t, 0.5 - 0.5 * Math.cos(t * Math.PI), 0.8);
  /** One thick lock lying on the head: through three places seen from its middle, `h` off the skin, `w` wide and `d` deep. */
  const lock = (a: P3, b: P3, e: P3, h: (t: number) => number, w: (t: number) => number, d: number) =>
    m.strand((s) => { const t = ends(s), x = (1 - t) ** 2, y = 2 * t * (1 - t), z = t * t; return out([a[0] * x + b[0] * y + e[0] * z, a[1] * x + b[1] * y + e[1] * z, a[2] * x + b[2] * y + e[2] * z], h(t)); }, 22, 14,
      (s) => { const t = ends(s), end = Math.sqrt(clamp(1 - Math.abs(2 * t - 1) ** 5)); return [w(t) * end, d * end]; }, (_t, p) => [p[0], p[1] - MID, p[2]], (u) => shade(0.75 * Math.abs(Math.cos(u * Math.PI * 2)) ** 4), [0.6, 1]);
  if (style === "bun") {
    // The knot, wound on itself.
    const ball = 0.07, wind = (u: number, v: number) => comb(u * 4 + v * 1.4);
    m.grid(60, 22, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI, r = ball - 0.006 * (1 - wind(u, v)) * Math.sin(b); return [r * 1.08 * Math.sin(b) * Math.sin(a), MID + 0.222 - r * 0.92 * Math.cos(b), 0.105 - r * Math.sin(b) * Math.cos(a)]; }, { wrap: true, flip: true, uv: [2, 1], colour: (u, v) => shade(0.8 * (1 - wind(u, v)) * Math.sin(v * Math.PI)) });
  } else if (style === "quiff") {
    // Up from the forehead and back over the top.
    for (let i = 0; i < 5; i++) {
      const q = i / 2 - 1, x = q * 0.112, high = 1 - 0.5 * q * q;
      lock([x * 0.95, 0.125 - 0.02 * q * q, -0.17], [x * 1.05 + 0.03, 0.24, -0.14], [x * 0.8 + 0.05, 0.16, 0.13], (t) => 0.01 + 0.042 * high * bump(t, 0.24, 0.24) - 0.024 * smooth(0.5, 1, t), (t) => mix(0.036, 0.028, t), 0.017);
    }
  } else if (style === "waves") {
    // From the crown down all round, side by side, each with the same bend.
    const on = (th: number, up: number): P3 => [Math.sin(th) * Math.cos(up), Math.sin(up), -Math.cos(th) * Math.cos(up)];
    for (let i = 0; i < 16; i++) {
      const th = ((i + 0.5) / 16) * Math.PI * 2 - Math.PI, low = Math.asin((line(th) + 0.012) / H);
      lock(on(th - 0.75, 1.42), on(th - 0.5, mix(1.42, low, 0.42)), on(th, low), (t) => 0.012 + 0.012 * Math.sin(t * Math.PI), (t) => mix(0.012, 0.046, smooth(0, 0.55, t)), 0.021);
    }
  }
}
