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
/** Soft ridges side by side, `n` of them: 1 on a ridge, 0 in the groove between two. */
const comb = (n: number) => (0.5 - 0.5 * Math.cos(n * Math.PI * 2)) ** 0.6;
/**
 * The hair, as a sculptor would model it: one thick smooth shape by style, combed one way by a few soft ridges, its edge
 * rounded. No loose strands: they made it look unkempt. `over`: worn under a cap, so it stays flat.
 */
export function coif(m: Mold, style: Hair, colour: THREE.Color, f: Face, over = false) {
  const c = new THREE.Color(), groove = tint(colour, 0.7), way = (f.jaw ?? 1) > 1.05 ? -1 : 1, turned = (th: number) => Math.atan2(Math.sin(th), Math.cos(th));
  const line = (th: number) => MID + LINE(Math.min(3.15, Math.abs(turned(th))), 1);
  const thick = over ? 0.012 : { bun: 0.021, short: 0.02, long: 0.026, curly: 0.016, quiff: 0.02 }[style];
  /** On the outside of the hair: `v` from the hairline to the crown, `h` off it. */
  const cap = (th: number, v: number, h = 0): P3 => {
    const p = skull(th, mix(line(th), MID + H, v), f), up = p[1] - MID, n = Math.hypot(p[0], up, p[2]) || 1;
    const e = 1 + (thick * Math.sqrt(smooth(-0.02, 0.16, v)) - 0.004 * (1 - smooth(0, 0.03, v)) + h) / n;
    return [p[0] * e, MID + up * e, p[2] * e];
  };
  // How each style lies: which ridge a place is on (n), how deep the grooves are there (deep), and how much it stands up (up).
  const KNOT = Math.atan2(0.212, 0.112), kc = Math.cos(KNOT), ks = Math.sin(KNOT);
  const lie = (th: number, v: number): { n: number; deep: number; up: number } => {
    const p = cap(th, v), y = p[1] - MID, edge = smooth(0, 0.14, v), a = turned(th);
    if (over || style === "curly") return { n: 0, deep: 0, up: 0 };
    // Every ridge runs to the knot.
    if (style === "bun") { const near = y * kc - p[2] * ks, r = Math.hypot(p[0], near); return { n: (Math.atan2(p[0], near) / (Math.PI * 2)) * 22, deep: 0.007 * edge * smooth(0.02, 0.09, r), up: 0 }; }
    // The top is thick and combed; the sides and the back are cropped close and smooth.
    const top = smooth(0.075, 0.125, y + 0.03 * Math.cos(a));
    if (style === "short") { const q = Math.atan2(y - 0.35 * way * p[0], -p[2] + 0.12); return { n: q * 3.4, deep: 0.014 * top * edge, up: top * (0.012 + 0.016 * smooth(0.02, -0.14, p[2])) * edge }; }
    if (style === "quiff") return { n: (p[0] / 0.24 + 0.5) * 6, deep: 0.013 * top * edge, up: top * edge * (0.008 + 0.055 * smooth(0.05, -0.13, p[2]) * smooth(0.19, 0.08, Math.abs(p[0]))) };
    // Long: from a parting over one eye across the forehead, and straight down everywhere else.
    const x = p[0] + 0.045 * way, front = smooth(1.35, 0.95, Math.abs(a)), parting = bump(x, 0, 0.012) * smooth(0.06, -0.02, p[2]);
    return front > 0.5 ? { n: Math.atan2(y, -p[2] + 0.02) * 3.2, deep: 0.007 * edge * smooth(0.5, 0.9, front) * smooth(0.01, 0.05, Math.abs(x)), up: 0.006 * edge - 0.012 * parting } : { n: 0, deep: 0, up: 0.006 * edge - 0.012 * parting };
  };
  const NU = over || style === "curly" ? 48 : 120, NV = over || style === "curly" ? 16 : 34, dips = new Float32Array((NU + 1) * (NV + 1));
  const shade = (dip: number) => c.copy(colour).lerp(groove, dip);
  m.grid(NU, NV, (u, v, i, j) => { const th = (u - 0.5) * Math.PI * 2, w = v ** 1.4, l = lie(th, w), r = comb(l.n); dips[j * (NU + 1) + i] = (1 - r) * Math.min(1, l.deep / 0.007); return cap(th, w, l.up - l.deep * (1 - r)); },
    { wrap: true, flip: true, uv: [5, 1], colour: (u, v) => shade(style === "curly" && !over ? 0.4 : dips[Math.round(v * NV) * (NU + 1) + Math.round(u * NU)]!) });
  if (over) return;
  if (style === "bun") {
    // The knot, wound on itself.
    const ball = 0.07, wind = (u: number, v: number) => comb(u * 5 + v * 1.6);
    m.grid(60, 22, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI, r = ball - 0.007 * (1 - wind(u, v)) * Math.sin(b); return [r * 1.08 * Math.sin(b) * Math.sin(a), MID + 0.222 - r * 0.92 * Math.cos(b), 0.105 - r * Math.sin(b) * Math.cos(a)]; }, { wrap: true, flip: true, uv: [2, 1], colour: (u, v) => shade((1 - wind(u, v)) * Math.sin(v * Math.PI)) });
  } else if (style === "long") {
    // One curtain from ear to ear, cut straight, turned in a little at its end, with an inside.
    const END = -0.215, FROM = 1.02, nu = 132, rows = 30, down = (i: number) => clamp(i / 10), fall = (i: number) => clamp((i - 10) / 12);
    m.grid(nu, rows, (u, _v, i, j) => {
      const th = mix(FROM, Math.PI * 2 - FROM, u), side = Math.sqrt(clamp(1 - Math.abs(2 * u - 1) ** 14)), r = comb(th * 2.7), ear = 0.026 * bump(Math.abs(th - Math.PI), Math.PI - 1.62, 0.5);
      if (j <= 10) { const v = mix(0.9, 0.24, down(j)); return cap(th, v, (mix(-0.006, 0.017, smooth(0, 0.7, down(j))) + ear * smooth(0.45, 1, down(j))) * side - 0.007 * (1 - r) * smooth(0.75, 0.5, v)); }
      const w = cap(th, 0.24, (0.017 + ear) * side - 0.007 * (1 - r)), q = j <= 22 ? fall(j) : 1 - (j - 26) / 4, round = j <= 22 ? 0 : clamp((j - 22) / 4), k = 1 - 0.05 * smooth(0.6, 1, q), thin = 1 - 0.16 * side * (0.5 - 0.5 * Math.cos(round * Math.PI));
      const y = j <= 22 ? mix(w[1], END, q) : j <= 26 ? END - 0.013 * Math.sin(round * Math.PI) : mix(END, w[1], (j - 26) / 4);
      return [w[0] * k * thin, y, w[2] * k * thin];
    }, { uv: [3, 2], colour: (u, v) => (v * rows > 24 ? groove : shade((1 - comb(mix(FROM, Math.PI * 2 - FROM, u) * 2.7)) * smooth(3, 8, v * rows))) });
  } else if (style === "curly") {
    // Round curls of one size, close together.
    const many = 120;
    for (let i = 0; i < many; i++) {
      const th = i * 2.39996, y0 = line(th) - MID, v = (mix(H * 0.99, -0.15, (i + 0.5) / many) - y0) / (H - y0);
      if (v < 0.03) continue;
      const p = cap(th, v, -0.006), r = 0.042;
      m.grid(10, 7, (a, b) => { const s = a * Math.PI * 2, t = b * Math.PI; return [p[0] + r * Math.sin(t) * Math.sin(s), p[1] - r * Math.cos(t), p[2] - r * Math.sin(t) * Math.cos(s)]; }, { wrap: true, flip: true, colour });
    }
  }
}
