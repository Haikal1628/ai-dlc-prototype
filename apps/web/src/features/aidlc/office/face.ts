import * as THREE from "three";
import { Mold, bump, clamp, ink, mix, noise, smooth, through, tint, type P3 } from "./mold";

/**
 * A head (PRD §12.12.6) in the friendly clay look the owner chose on 30 Dec 2026: big and round, dots for eyes, thick brows,
 * a small nose, a thin smile and hair in soft thick clumps. Nothing in it tries to be a real person's skin or features: a
 * nearly real face at this size looked eerie. Its origin is where the bubble above the head measures from; −z is ahead.
 */
export interface Face {
  /** Wider or narrower than most (1), and the same for the jaw, the nose and the brows. */
  wide?: number; jaw?: number; nose?: number; brow?: number;
}
export type Hair = "bun" | "short" | "long" | "curly" | "quiff";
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

/** The head itself, its nose and its ears. */
export function sculpt(m: Mold, skin: THREE.Color, f: Face) {
  const blush = skin.clone().multiply(new THREE.Color(1.03, 0.74, 0.7)), c = new THREE.Color();
  m.grid(44, 26, (u, v) => skull((u - 0.5) * Math.PI * 2, MID - H * Math.cos(v * Math.PI), f), {
    wrap: true, flip: true, uv: [9, 9], colour: (_u, _v, [x, y, z]) => c.copy(skin).lerp(blush, z < 0 ? 0.45 * bump(Math.abs(x), 0.1, 0.04) * bump(y, MID - 0.058, 0.036) : 0),
  });
  const n = f.nose ?? 1, ny = MID - 0.036, nz = faceZ(0, ny, f), tip = skin.clone().lerp(blush, 0.4);
  m.grid(18, 12, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI, y = -Math.cos(b), low = 1 - 0.18 * y; return [Math.sin(b) * Math.sin(a) * 0.0185 * n * low, ny + y * 0.0265 * n, nz - 0.004 - Math.sin(b) * Math.cos(a) * 0.0225 * n * low]; }, { wrap: true, flip: true, uv: [1, 1], colour: tip });
  // Ears: round and thick, a soft hollow in the middle.
  for (const s of [-1, 1] as const) {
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

// Where the hair starts over the head's middle, by the angle round it: the forehead, the sideburn, over the ear, the nape.
const LINE = through([[0, 0.112], [0.5, 0.108], [0.85, 0.084], [1.12, 0.036], [1.3, -0.026], [1.44, -0.03], [1.56, 0.034], [1.78, 0.04], [1.98, -0.02], [2.3, -0.105], [2.75, -0.142], [3.15, -0.148]]);
/** The hair: a thick soft cap with a round edge, and clumps of clay laid over it by style. `over`: worn under a cap, so it stays flat. */
export function coif(m: Mold, style: Hair, colour: THREE.Color, f: Face, over = false) {
  const c = new THREE.Color(), pale = colour.clone().lerp(ink(0xffd9a8), 0.05), low = tint(colour, 0.78), seed = { bun: 3, short: 11, long: 23, curly: 37, quiff: 51 }[style] + (f.wide ?? 1) * 40;
  const shade = (k: number) => { const n = noise(k * 1.7, 4, seed); return (n > 0 ? colour.clone().lerp(pale, n) : colour.clone().lerp(low, -n)); };
  const thick = over ? 0.012 : { bun: 0.02, short: 0.022, long: 0.024, curly: 0.03, quiff: 0.024 }[style];
  /** On the outside of the cap: `v` from the hairline to the crown, `h` off it. */
  const cap = (th: number, v: number, h = 0): P3 => {
    const y0 = MID + LINE(Math.min(3.15, Math.abs(Math.atan2(Math.sin(th), Math.cos(th)))), 1), y = v < 0 ? y0 + v * 0.3 : mix(y0, MID + H, v), p = skull(th, y, f), up = p[1] - MID, n = Math.hypot(p[0], up, p[2]) || 1;
    const e = 1 + (thick * Math.sqrt(smooth(-0.02, 0.16, v)) - 0.004 * (1 - smooth(0, 0.03, v)) + h) / n;
    return [p[0] * e, MID + up * e, p[2] * e];
  };
  m.grid(48, 16, (u, v) => cap((u - 0.5) * Math.PI * 2, v ** 1.5), { wrap: true, flip: true, uv: [5, 1], colour: (u, v) => c.copy(low).lerp(colour, 0.6 + 0.2 * Math.sin(u * 40) * smooth(0.95, 0.6, v)) });
  if (over) return;
  const out = (_t: number, p: P3): P3 => [p[0], p[1] - MID, p[2]];
  /** More rings near both ends, which are round. */
  const ends = (t: number) => 0.5 - 0.5 * Math.cos(t * Math.PI);
  /** A clump, round and blunt, along `path`. */
  const clump = (path: (t: number) => P3, wide: number, deep: number, k: number, along = 10, tip = 0.35) => m.strand((t) => path(ends(t)), along, 8, (q) => {
    const t = ends(q), end = Math.sqrt(clamp(1 - (2 * t - 1) ** 8)) * mix(1, tip, smooth(0.45, 1, t));
    return [wide * end, deep * end];
  }, out, shade(k), [0.6, 1]);
  /** A clump combed over the head from one place on it to another, standing off it by up to `high`. */
  const comb = (a: [number, number], b: [number, number], high: number, wide: number, deep: number, k: number, tip = 0.35) => clump((t) => cap(mix(a[0], b[0], t), mix(a[1], b[1], t), high * Math.sin(Math.min(1, t * 0.95 + 0.05) * Math.PI)), wide, deep, k, 10, tip);
  if (style === "short") {
    // Back and sides lie flat; the top is swept over to one side.
    const way = seed % 2 > 1 ? -1 : 1;
    for (let i = 0; i < 11; i++) { const u = i / 10, th = mix(2.5, 3.9, u); comb([th * way, 0.97], [(th + (u - 0.5) * 1.6) * way, 0.5 + 0.06 * noise(i, 3, seed)], 0.006, 0.027, 0.013, i); }
    for (let i = 0; i < 9; i++) { const u = i / 8; comb([mix(-1.5, 0.7, u) * way, 0.92 - 0.12 * u], [mix(-0.75, 1.2, u) * way, 0.3 + 0.05 * noise(i, 9, seed)], 0.014, 0.027, 0.017, i + 20); }
    for (let i = 0; i < 8; i++) { const u = i / 7; comb([mix(-1.25, 0.45, u) * way, 0.6], [mix(-0.72, 0.98, u) * way, -0.02 + 0.04 * noise(i, 5, seed)], 0.02, 0.025, 0.017, i + 40, 0.5); }
  } else if (style === "quiff") {
    // Up off the forehead and back over the crown.
    for (let i = 0; i < 9; i++) { const x = (i / 8 - 0.5) * 2; comb([x * 1.25, 0.45], [x * 2.1 + 0.2, 0.62], 0.02 * (1 - x * x) + 0.008, 0.029, 0.016, i); }
    for (let i = 0; i < 9; i++) { const x = (i / 8 - 0.5) * 2; comb([x * 0.86, 0.02], [x * 1.5 + 0.25, 0.9], 0.058 * (1 - 0.6 * x * x), 0.027, 0.021, i + 20, 0.5); }
  } else if (style === "bun") {
    // Combed back into a knot wound on itself.
    const at: P3 = [0, MID + 0.212, 0.112], ball = 0.074;
    for (let i = 0; i < 18; i++) { const th = ((i + 0.5) / 18 - 0.5) * 2 * 3; comb([th, 0.03], [th + Math.sign(th) * (Math.PI - Math.abs(th)) * 0.7, 0.84], 0.006, 0.027, 0.011, i, 0.7); }
    m.grid(32, 18, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI, r = ball * (1 + 0.075 * Math.cos(a * 5 + b * 3.2)); return [at[0] + r * 1.08 * Math.sin(b) * Math.sin(a), at[1] - r * 0.94 * Math.cos(b), at[2] - r * Math.sin(b) * Math.cos(a)]; }, { wrap: true, flip: true, uv: [2, 1], colour: (u, v) => c.copy(low).lerp(pale, 0.5 + 0.5 * Math.cos(u * Math.PI * 10 + v * Math.PI * 3.2)) });
  } else if (style === "long") {
    // Parted on one side; thick locks fall to the shoulders round the back.
    const END = -0.27;
    m.grid(40, 8, (u, v) => { const th = mix(1.3, Math.PI * 2 - 1.3, u), p = cap(th, 0.3), y = mix(p[1], END + 0.03, v), k = 1 - 0.05 * v; return [p[0] * k, y, p[2] * k + 0.01 * v]; }, { flip: true, uv: [3, 2], colour: low });
    for (let i = 0; i < 21; i++) {
      const u = i / 20, th = mix(1.2, Math.PI * 2 - 1.2, u), ear = 0.02 * bump(Math.abs(th - Math.PI), Math.PI - 1.6, 0.4), w = cap(th, 0.22, 0.008 + ear), j = noise(i * 1.9, 6, seed), end = END + 0.022 * j + 0.03 * Math.abs(2 * u - 1) ** 4;
      clump((t) => {
        if (t < 0.42) return cap(th, mix(0.96, 0.22, t / 0.42), (0.008 + ear) * t / 0.42);
        const q = (t - 0.42) / 0.58, close = 0.12 * smooth(0.35, 1, q);
        return [w[0] * (1 - close * 0.7), mix(w[1], end, q), w[2] * (1 - close * 0.4) + 0.004 * Math.sin(q * 5 + i) * q];
      }, 0.031, 0.019, i, 18, 0.62);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const u = i / 5; comb([-0.42 + s * 0.05, mix(0.05, 1, u)], [s * mix(1.24, 1.9, u), mix(0.1, 0.5, u)], 0.013, 0.03, 0.017, i + 30 + s * 8, 0.75); }
  } else {
    // Curls: fat springs all over, as many to a patch at the back as in front.
    const many = 215;
    for (let i = 0; i < many; i++) {
      const th = i * 2.39996, y0 = LINE(Math.abs(Math.atan2(Math.sin(th), Math.cos(th))), 1), v = (mix(H * 0.985, -0.15, (i + 0.5) / many) - y0) / (H - y0);
      if (v < 0.03) continue;
      const p = cap(th, v, -0.004), n = Math.hypot(p[0], p[1] - MID, p[2]) || 1, o: P3 = [p[0] / n, (p[1] - MID) / n, p[2] / n];
      const l = Math.hypot(o[0], o[2]) || 1, a: P3 = [o[2] / l, 0, -o[0] / l], b: P3 = [-o[1] * a[2], o[0] * a[2] - o[2] * a[0], o[1] * a[0]], spin = i % 2 ? 1 : -1, r = 0.0155 + 0.003 * noise(i * 1.3, 8, seed), s = shade(i), dark = tint(s, 0.72);
      m.strand((t) => { const q = spin * t * Math.PI * 3.1 + i * 1.7, h = 0.03 * t, x = Math.cos(q) * r, y = Math.sin(q) * r; return [p[0] + o[0] * h + a[0] * x + b[0] * y, p[1] + o[1] * h + b[1] * y, p[2] + o[2] * h + a[2] * x + b[2] * y]; },
        11, 6, (t) => { const end = Math.sqrt(clamp(1 - (2 * t - 1) ** 8)); return [0.0125 * end, 0.0125 * end]; }, () => o, (_u, t) => c.copy(dark).lerp(s, smooth(0, 0.6, t)), [0.5, 1]);
    }
  }
}
