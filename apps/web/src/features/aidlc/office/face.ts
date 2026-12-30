import * as THREE from "three";
import { Mold, bump, clamp, ink, mix, noise, smooth, through, tint, type P3 } from "./mold";

/**
 * A head (PRD §12.12.6): a grown person's skull, jaw, brow, nose, lips and ears as one surface, in head units of the office
 * (0.31 from the chin to the top, its middle at the origin, looking to −z). Everybody has the same bones; `Face` moves them
 * a little, so nobody looks like anybody real. The lips part (`open`), lids and eyes are their own meshes because they move.
 */
export interface Face {
  /** Wider or narrower than most (1), and the same for the jaw, the nose and the lips. */
  wide?: number; jaw?: number; nose?: number; lips?: number;
  /** A heavier brow and a shadow where the beard is shaved. */
  brow?: number; shadow?: number; eye?: number;
}
export type Hair = "bun" | "short" | "long" | "curly" | "quiff";
export const EYE = { x: 0.0385, y: 0.002, z: -0.0795, r: 0.0168 } as const;
const MOUTH = { y: -0.082, half: 0.031 } as const;
const TOP = 0.158;

// Half the width, how far the front and the back are out, by height.
const BONE = through([
  [-0.152, 0.02, 0.085, -0.028], [-0.147, 0.032, 0.094, -0.012], [-0.136, 0.047, 0.1, 0.01], [-0.118, 0.061, 0.101, 0.04], [-0.095, 0.073, 0.101, 0.071],
  [-0.07, 0.081, 0.103, 0.095], [-0.04, 0.0875, 0.105, 0.112], [0, 0.0925, 0.107, 0.122], [0.04, 0.096, 0.109, 0.126], [0.07, 0.0955, 0.107, 0.124],
  [0.1, 0.088, 0.096, 0.114], [0.125, 0.073, 0.077, 0.095], [0.143, 0.052, 0.053, 0.069], [0.154, 0.026, 0.025, 0.037], [0.158, 0, -0.006, 0.006],
]);

/** What the front of the face adds to the bone at (x, y): more than 0 is out. */
function relief(x: number, y: number, f: Face): number {
  const a = Math.abs(x), n = f.nose ?? 1, l = f.lips ?? 1;
  let d = 0;
  // The bridge runs down from between the eyes to the tip; the wings sit beside it.
  const down = smooth(0.026, -0.04, y) * smooth(-0.066, -0.05, y);
  d += (0.006 + 0.026 * smooth(0.012, -0.043, y) ** 1.2) * down * Math.exp(-((a / (mix(0.0085, 0.0125, smooth(0.01, -0.045, y)) * n)) ** 2.2));
  d += 0.0115 * bump(a, 0.0155 * n, 0.0075) * bump(y, -0.0485, 0.0085);
  d -= 0.017 * bump(a, 0.0395, 0.0205) * bump(y, 0.001, 0.0155);
  d -= 0.005 * bump(a, 0.02, 0.009) * bump(y, 0.006, 0.013);
  d += 0.0065 * (f.brow ?? 1) * bump(a, 0.036, 0.026) * bump(y, 0.03, 0.011);
  d += 0.0055 * bump(a, 0.056, 0.022) * bump(y, -0.028, 0.02);
  d -= 0.0035 * bump(a, 0.05, 0.016) * bump(y, -0.082, 0.024);
  // Lips: the upper with its bow, the lower fuller, a crease between them, the corners drawn in.
  const w = clamp(1 - (a / 0.034) ** 2), bow = 0.0022 * bump(a, 0.009, 0.007) - 0.0014 * bump(a, 0, 0.004);
  d += 0.0078 * l * Math.sqrt(w) * bump(y, MOUTH.y + 0.0062 + bow, 0.0062);
  d += 0.0092 * l * Math.sqrt(clamp(1 - (a / 0.029) ** 2)) * bump(y, MOUTH.y - 0.0078, 0.0072);
  d -= 0.0052 * Math.sqrt(w) * bump(y, MOUTH.y, 0.0018);
  d -= 0.003 * bump(a, 0.0345, 0.006) * bump(y, MOUTH.y, 0.008);
  d += 0.004 * bump(a, 0, 0.034) * bump(y, MOUTH.y, 0.024);
  d -= 0.0022 * bump(a, 0, 0.0035) * bump(y, -0.0655, 0.007);
  // The fold from the nose to the mouth, the dip over the chin, the chin.
  d -= 0.0022 * bump(a, 0.026 + (-0.05 - y) * 0.32, 0.004) * smooth(-0.045, -0.055, y) * smooth(-0.088, -0.074, y);
  d -= 0.0045 * bump(a, 0, 0.022) * bump(y, -0.104, 0.007);
  d += 0.0075 * bump(a, 0, 0.021) * bump(y, -0.127, 0.015);
  return d;
}

/** The skull at an angle round it (0 is straight ahead, right is positive) and a height. */
export function skull(th: number, y: number, f: Face = {}): P3 {
  const jaw = mix(1, f.jaw ?? 1, smooth(-0.03, -0.1, y)), w = BONE(y, 1) * (f.wide ?? 1) * jaw, s = Math.sin(th), c = Math.cos(th);
  const front = BONE(y, 2), back = BONE(y, 3);
  // Fuller than an ellipse, so the temples and the cheeks turn a corner.
  const n = c > 0 ? 2.35 : 2.1, k = (Math.abs(s) ** n + Math.abs(c) ** n) ** (-1 / n);
  return [w * s * k, y, c > 0 ? -front * c * k : -back * c * k];
}
/** The face's own z over (x, y), its front only. */
export function faceZ(x: number, y: number, f: Face): number {
  const jaw = mix(1, f.jaw ?? 1, smooth(-0.03, -0.1, y)), w = BONE(y, 1) * (f.wide ?? 1) * jaw, r = clamp(1 - (Math.abs(x) / w) ** 2.35);
  return -BONE(y, 2) * r ** (1 / 2.35) - relief(x, y, f);
}

/** The rows of the face, close together where the mouth, the nose and the eyes are; `in` steps are what shows when the lips part. */
const ROWS: { y: number; in?: number }[] = [
  ...[-0.152, -0.149, -0.144, -0.137, -0.129, -0.121, -0.113, -0.107, -0.102, -0.098, -0.0945, -0.0915, -0.0885, -0.0858, -0.0836, -0.0822].map((y) => ({ y })),
  { y: MOUTH.y, in: 0.35 }, { y: MOUTH.y, in: 1 }, { y: MOUTH.y, in: 0.7 }, { y: MOUTH.y, in: 0.3 },
  ...[-0.0818, -0.0804, -0.0784, -0.0764, -0.0742, -0.0715, -0.068, -0.0645, -0.061, -0.0575, -0.054, -0.0505, -0.047, -0.043, -0.0385, -0.033, -0.027, -0.021, -0.0155, -0.01, -0.005, 0, 0.005, 0.01, 0.0155, 0.021, 0.027, 0.033, 0.04, 0.052, 0.068, 0.088, 0.11, 0.132, 0.149, 0.158].map((y) => ({ y })),
];
const AROUND = 56;
/** More columns in front: the angle round the head at u, the seam at the back. */
const angle = (u: number) => { const t = (u - 0.5) * Math.PI * 2; return t - 0.6 * Math.sin(t); };

export interface Lips { /** Point numbers and how far each goes down when the mouth is wide open. */ at: number[]; drop: number[]; rest: number[] }
export function sculpt(m: Mold, skin: THREE.Color, f: Face): Lips {
  const lip = skin.clone().multiply(new THREE.Color(0.92, 0.52, 0.5)), blood = skin.clone().multiply(new THREE.Color(1.04, 0.8, 0.74)), deep = tint(skin, 0.7), beard = skin.clone().multiply(new THREE.Color(0.72, 0.74, 0.8));
  const dark = ink(0x2a0f0e), teeth = ink(0xe9e2d6), c = new THREE.Color(), nv = ROWS.length - 1;
  const from = m.grid(AROUND, nv, (u, _v, _i, j) => {
    const th = angle(u), { y, in: inner = 0 } = ROWS[j]!, p = skull(th, y, f), ahead = smooth(0.1, 0.45, Math.cos(th));
    if (ahead > 0) p[2] -= relief(p[0], y, f) * ahead;
    // The corners of the mouth turn up a little.
    if (ahead > 0) p[1] += 0.0042 * ahead * smooth(0.006, 0.032, Math.abs(p[0])) * smooth(0.062, 0.036, Math.abs(p[0])) * bump(y, MOUTH.y, 0.016);
    if (inner) p[2] += 0.02 * inner * clamp(1 - (p[0] / MOUTH.half) ** 2) * (Math.cos(th) > 0 ? 1 : 0);
    return p;
  }, {
    wrap: true, flip: true, uv: [9, 9], colour: (_u, v, [x, , z]) => {
      const a = Math.abs(x), front = z < 0 ? 1 : 0, row = ROWS[Math.round(v * nv)]!, y = row.y, g = noise(x * 60, y * 60, z * 60) * 0.035 + noise(x * 16 + 7, y * 16, z * 16) * 0.04;
      c.copy(skin).multiplyScalar(1 + g);
      c.lerp(blood, front * clamp(0.75 * bump(a, 0.054, 0.022) * bump(y, -0.034, 0.02) + 0.6 * bump(a, 0, 0.018) * bump(y, -0.044, 0.012)));
      c.lerp(deep, front * clamp(0.4 * bump(a, 0.0385, 0.018) * bump(y, -0.001, 0.014) + 0.95 * bump(a, 0.0082, 0.0042) * bump(y, -0.0585, 0.0034)));
      if (f.shadow) c.lerp(beard, front * f.shadow * smooth(-0.05, -0.072, y - a * 0.35) * (1 - bump(a, 0, 0.02) * bump(y, -0.066, 0.004)) * smooth(0.0, -0.03, z));
      const half = a / 0.0325, upper = y > MOUTH.y - 1e-6 ? smooth(0.0118 * (1 - half ** 2) + 0.0016 * bump(a, 0.009, 0.006), 0.0092 * (1 - half ** 2), y - MOUTH.y) : smooth(0.0158 * (1 - half ** 2), 0.012 * (1 - half ** 2), MOUTH.y - y);
      if (front && half < 1) c.lerp(lip, 0.8 * upper);
      if (row.in && front && a < MOUTH.half) c.copy(row.in === 0.3 ? teeth : dark);
      return c;
    },
  });
  // The jaw goes down with the lower lip.
  const at: number[] = [], drop: number[] = [], rest: number[] = [], W = AROUND + 1;
  ROWS.forEach(({ y, in: inner }, j) => {
    if (y > MOUTH.y || inner === 0.3 || inner === 0.7) return;
    for (let i = 0; i < W; i++) {
      const k = (from + j * W + i) * 3, x = m.pos[k]!, z = m.pos[k + 2]!;
      if (z > -0.01) continue;
      const d = 0.017 * clamp(1 - (x / 0.036) ** 2) * smooth(-0.112, -0.086, y) + 0.011 * smooth(-0.01, -0.07, z) * smooth(0, 0.004, MOUTH.y - y);
      if (d > 1e-5) { at.push(from + j * W + i); drop.push(d); rest.push(m.pos[k + 1]!); }
    }
  });
  // Ears: a dished plate with a rolled rim, tipped back and standing off a little.
  for (const s of [-1, 1] as const) {
    const base = skull(s * 1.62, -0.006, f), cy = Math.cos(0.42), sy = Math.sin(0.42);
    m.grid(22, 9, (u, _v, _i, j) => {
      // The last two rows are its back, down to the skull.
      const a = u * Math.PI * 2, r = j < 8 ? j / 7 : 0.62 - 0.5 * (j - 8), up = Math.sin(a), fw = Math.cos(a), lobe = up < 0 ? mix(1, 0.74, -up) : 1;
      const h = up * 0.0335 * r * (up < 0 ? 0.98 : 1), w = -fw * 0.0195 * r * lobe, rim = 0.0075 * bump(r, 0.84, 0.13) * (up > -0.75 ? 1 : 0.35) + 0.0045 * bump(r, 0.45, 0.14) * smooth(0.3, -0.7, fw) - 0.005 * bump(r, 0.1, 0.35);
      const off = j > 7 ? -0.006 - 0.008 * (j - 8) : 0.004 + rim + (j === 7 ? -0.007 : 0) + Math.max(0, w) * 0.55, lean = w + h * 0.18;
      return [base[0] + s * (off * cy + lean * sy * 0.45), base[1] + h, base[2] + 0.008 + lean * cy];
    }, { wrap: true, flip: s > 0, uv: [2, 2], colour: (_u, v) => c.copy(skin).lerp(blood, 0.5).multiplyScalar(v < 0.3 ? 0.72 : v < 0.54 ? 0.9 : 1) });
  }
  return { at, drop, rest };
}

/** An eyeball looking to −z, its middle at the origin: pupil, iris with a dark edge, white, and the light it catches. */
export function eyeball(m: Mold, iris: THREE.Color) {
  const r = EYE.r, rings = [0, 0.2, 0.205, 0.34, 0.5, 0.56, 0.62, 0.95, 1.3, 1.75], black = ink(0x0a0808), rim = tint(iris, 0.3), white = ink(0xe8e2da), pink = ink(0xd9bdb0);
  const cols = [black, black, tint(iris, 0.75), iris, tint(iris, 0.85), rim, white, white, pink, pink];
  m.grid(24, rings.length - 1, (u, _v, _i, j) => { const a = u * Math.PI * 2, t = rings[j]!; return [r * Math.sin(t) * Math.sin(a), r * Math.sin(t) * Math.cos(a), -r * Math.cos(t)]; }, { wrap: true, flip: true, colour: (_u, v) => cols[Math.round(v * (rings.length - 1))]! });
  const glint = ink(0xffffff);
  m.grid(8, 1, (u, v) => { const a = u * Math.PI * 2, x = 0.0042 + 0.0021 * v * Math.sin(a), y = 0.0052 + 0.0021 * v * Math.cos(a); return [x, y, -Math.sqrt(r * r - x * x - y * y) - 0.0004]; }, { wrap: true, flip: true, colour: glint });
}
/** Both upper lids, their hinge the line through the eyes' middles, or both lower ones; a dark edge where the lashes are. */
export function lids(m: Mold, skin: THREE.Color, upper: boolean, lash: number, f: Face) {
  const r = EYE.r * 1.09, edge = ink(0x1c1210), c = new THREE.Color(), open = f.eye ?? 1;
  for (const s of [-1, 1] as const) m.grid(16, 7, (u, v) => {
    const az = (u - 0.5) * 2.5, k = clamp(1 - (az / 1.12) ** 2), out = az * s;
    const lip = upper ? mix(-0.16 + 0.09 * smooth(0, 1.2, out), 0.335 * open, k ** 0.7) : mix(-0.14 + 0.07 * smooth(0, 1.2, out), -0.36 * open, k ** 0.8);
    const e = v < 0.15 ? lip : mix(lip, upper ? 1.75 : -1.6, (v - 0.14) / 0.86), R = r + (v < 0.15 ? -0.0012 : 0) + (upper ? 0.0009 * bump(v, 0.3, 0.12) : 0);
    return [s * EYE.x + R * Math.cos(e) * Math.sin(az), R * Math.sin(e), -R * Math.cos(e) * Math.cos(az)];
  }, { flip: upper, uv: [2, 1], colour: (_u, v) => (v < 0.3 ? c.copy(skin).lerp(edge, v < 0.15 ? lash : lash * 0.75) : c.copy(skin).multiplyScalar(v < 0.45 ? 0.82 : 0.93)) });
}
/** One brow, lying on the face; its middle is the origin of its mesh, which is put back at `at`. */
export function brow(m: Mold, side: -1 | 1, hair: THREE.Color, f: Face): P3 {
  const thick = 0.0034 * (f.brow ?? 1), at: P3 = [side * 0.04, 0.032, faceZ(0.04, 0.032, f)], c = new THREE.Color();
  m.strand((t) => { const x = mix(0.0165, 0.0665, t), y = 0.0275 + 0.0062 * Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.6) - 0.0065 * smooth(0.55, 1, t); return [side * x - at[0], y - at[1], faceZ(x, y, f) - 0.0006 - at[2]]; }, 14, 7,
    (t) => [thick * (0.35 + 0.75 * bump(t, 0.36, 0.3)) * smooth(-0.12, 0.12, t) * (1 - 0.8 * smooth(0.7, 1, t)), 0.0014], (_t, p) => [p[0] * 2, 0, -1], (_u, v) => c.copy(hair).multiplyScalar(0.85 + 0.3 * noise(v * 14, side * 3)), [0.4, 1]);
  return at;
}

// Where the hair starts, by the angle round the head: the forehead, the temple, the sideburn, over and behind the ear, the nape.
const LINE = through([[0, 0.101], [0.35, 0.099], [0.62, 0.088], [0.86, 0.078], [1.08, 0.05], [1.2, 0.02], [1.33, -0.012], [1.46, -0.016], [1.56, 0.028], [1.78, 0.034], [1.95, 0.012], [2.12, -0.045], [2.45, -0.078], [2.8, -0.09], [3.15, -0.092]]);
/**
 * The hair: a cap that starts at the hairline and is lifted off the skull, thin at its ragged edge, with the strands' own
 * shades in it, then locks on top by style. `over`: worn under a cap or headphones, so it stays flat on top.
 */
export function coif(m: Mold, style: Hair, colour: THREE.Color, f: Face, over = false) {
  const c = new THREE.Color(), pale = colour.clone().lerp(ink(0xffd9a8), 0.028), low = tint(colour, 0.68), seed = { bun: 3, short: 11, long: 23, curly: 37, quiff: 51 }[style];
  const shadeOf = (a: number, b: number) => { const n = noise(a, b, seed); return n > 0 ? c.copy(colour).lerp(pale, n * 1.5) : c.copy(colour).lerp(low, -n * 1.1); };
  const lift = (th: number, y: number): number => {
    const t = Math.abs(th), up = smooth(0.05, 0.13, y), front = smooth(1.2, 0.2, t);
    if (over) return 0.006 + 0.003 * up;
    if (style === "short") return 0.006 + 0.013 * up + 0.007 * front * up;
    if (style === "quiff") return 0.005 + 0.022 * up + 0.02 * front * up;
    if (style === "curly") return 0.017 + 0.016 * up;
    if (style === "bun") return 0.008 + 0.006 * up;
    return 0.011 + 0.011 * up - 0.009 * bump(th, 0.16, 0.05) * smooth(0.06, 0.1, y);
  };
  const cap = (th: number, v: number): P3 => {
    // Nothing that depends on the angle alone right behind, where both sides of the cap meet.
    const meet = smooth(3.14, 2.95, Math.abs(th)), rag = 0.003 * noise(th * 22, seed) * meet, y0 = LINE(Math.min(3.15, Math.abs(th)), 1) + rag, y = v < 0 ? y0 + v * 0.3 : mix(y0, TOP, v ** 0.9), p = skull(th, y, f);
    const strand = 0.0016 * noise(th * 42 + v * 3, v * 2.2, seed) * meet + (style === "curly" ? 0.007 * noise(p[0] * 55, y * 55, p[2] * 55 + seed) : 0), h = (lift(th, y) + strand) * smooth(-0.02, 0.22, v) - 0.0022 * (1 - smooth(0, 0.05, v));
    const n = Math.hypot(p[0], (y - 0.02) * 1.1, p[2]) || 1;
    return [p[0] + p[0] / n * h, y + (y - 0.02) * 1.1 / n * h, p[2] + p[2] / n * h];
  };
  m.grid(64, 16, (u, v) => cap((u - 0.5) * Math.PI * 2, v), { wrap: true, flip: true, uv: [7, 1.2], colour: (u, v) => shadeOf(u * 60, v * 2.5) });
  /** A lock from the scalp at (th, v): over `mid` to `end`, both away from its root. */
  const lock = (root: P3, mid: P3, end: P3, wide: number, deep: number, out: (t: number, p: P3) => P3, k: number, along = 7, taper = 0.85) => {
    const s = shadeOf(k * 7.3, k * 1.9).clone();
    m.strand((t) => { const a = (1 - t) ** 2, b = 2 * t * (1 - t), e = t * t; return [root[0] * a + mid[0] * b + end[0] * e, root[1] * a + mid[1] * b + end[1] * e, root[2] * a + mid[2] * b + end[2] * e]; },
      along, 5, (t) => [wide * (0.75 + 0.5 * Math.sin(t * Math.PI * 0.8)) * smooth(-0.06, 0.14, t) * (1 - taper * smooth(0.45, 1, t)), deep * (1 - 0.8 * smooth(0.5, 1, t))], out, (_u, v) => c.copy(s).multiplyScalar(mix(0.88, 1.1, v)), [0.5, 1]);
  };
  const away = (_t: number, p: P3): P3 => [p[0], p[1] - 0.01, p[2]], add = (p: P3, x: number, y: number, z: number): P3 => [p[0] + x, p[1] + y, p[2] + z];
  /** Hair combed over the head, from (th, v) to another place on it, standing off it by up to `high`. */
  const comb = (a: [number, number], b: [number, number], high: number, wide: number, k: number, along = 7) => {
    const s = shadeOf(k * 7.3, k * 1.9).clone();
    m.strand((t) => { const p = cap(mix(a[0], b[0], t), mix(a[1], b[1], t)), n = Math.hypot(p[0], p[1], p[2]), h = high * Math.sin(Math.min(1, t * 1.15 + 0.08) * Math.PI) - 0.001; return [p[0] * (1 + h / n), p[1] * (1 + h / n), p[2] * (1 + h / n)]; },
      along, 5, (t) => [wide * (0.65 + 0.5 * Math.sin(t * Math.PI)) * (1 - 0.8 * smooth(0.55, 1, t)), wide * 0.32 * (1 - 0.6 * smooth(0.6, 1, t))], away, (_u, v) => c.copy(s).multiplyScalar(mix(0.9, 1.08, v)), [0.5, 1]);
  };
  if (over && style !== "long") return;
  if (style === "short") {
    // Cropped sides; the top falls from the crown, forward and to one side, its ends over the hairline.
    for (let i = 0; i < 120; i++) {
      const j = noise(i * 3.1, 5, seed), th = i * 2.39996 % (Math.PI * 2) - Math.PI, v = 0.34 + 0.6 * (((i * 0.7549) % 1) ** 0.8), front = Math.cos(th) > 0.35;
      const to = th + 0.2 + 0.2 * j;
      comb([th - 0.18, v], [to, front ? (Math.abs(to) > 0.8 ? 0.12 : -0.03) + 0.3 * ((i * 0.5698) % 1) ** 2 : v - 0.24], 0.0045 + 0.003 * j + (front ? 0.003 : 0), 0.0072, i, 6);
    }
  } else if (style === "quiff") {
    // Swept up off the forehead and back.
    for (let i = 0; i < 80; i++) {
      const row = Math.floor(i / 16), x = ((i % 16) / 15 - 0.5) * 2, th = x * mix(0.72, 1.2, row / 4) + noise(i, 3, seed) * 0.05, p = cap(th, 0.1 + row * 0.17), j = noise(i * 2.1, 7, seed), high = (1 - row / 6.5) * (1 - 0.35 * x * x);
      lock(add(p, 0, -0.004, 0.004), add(p, x * 0.004 + j * 0.005, 0.044 * high + 0.005, -0.012 * high), add(p, x * 0.006 + 0.01 + j * 0.008, 0.034 * high + 0.002 * j, 0.056), 0.0092, 0.005, away, i, 7, 0.7);
    }
  } else if (style === "bun") {
    // Combed back into a knot wound on itself, a few hairs loose at the temples and the nape.
    const at: P3 = [0, 0.112, 0.132];
    for (let i = 0; i < 44; i++) {
      const th = (i / 43 - 0.5) * 4.4 + noise(i, 1, seed) * 0.05, p = cap(th, 0.1 + 0.12 * Math.abs(noise(i, 4, seed))), q = cap(Math.sign(th || 1) * mix(Math.abs(th), 2.7, 0.55), 0.62);
      lock(p, add(q, q[0] * 0.13, 0.012, q[2] * 0.1), add(at, th * 0.006, -0.014, -0.02), 0.0075, 0.0028, away, i, 9, 0.35);
    }
    m.grid(26, 14, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI, r = 0.042 * (1 + 0.07 * Math.sin(a * 5 + b * 4) + 0.03 * noise(u * 30, v * 14, seed)); return [at[0] + r * 1.05 * Math.sin(b) * Math.sin(a), at[1] + 0.012 - r * Math.sin(b) * Math.cos(a) * 0.95, at[2] + 0.012 - r * 0.85 * Math.cos(b)]; }, { wrap: true, uv: [4, 1], colour: (u, v) => shadeOf(u * 26 + v * 9, v * 5) });
    m.strand((t) => { const a = t * Math.PI * 2; return [at[0] + 0.034 * Math.cos(a), at[1] + 0.012 + 0.032 * Math.sin(a), at[2] - 0.012]; }, 20, 6, () => [0.006, 0.006], (_t, p) => [p[0], p[1] - at[1], 0], ink(0x3a2a2a));
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const p = cap(s * (1.12 + i * 0.05), 0.04); lock(p, add(p, s * 0.009, -0.03, -0.006 + i * 0.003), add(p, s * (0.002 + i * 0.002), -0.066 - i * 0.012, 0.006), 0.0018, 0.0014, away, 60 + i, 7); }
  } else if (style === "long") {
    // Parted on one side, falling behind the shoulders in strands of their own length.
    m.grid(48, 13, (u, v) => {
      const th = mix(1.32, Math.PI * 2 - 1.32, u), side = Math.min(th, Math.PI * 2 - th), t0 = th > Math.PI ? th - Math.PI * 2 : th, p = cap(t0, 0.34), y = mix(p[1] + 0.004, -0.258 - 0.014 * noise(u * 24, seed) + 0.03 * smooth(2.2, 1.3, side), v), belly = Math.sin(clamp(v * 1.05) * Math.PI) * 0.012;
      const r = 1.03 + 0.05 * v + belly * 3 + 0.045 * noise(u * 26, v * 2, seed) * smooth(0, 0.3, v), z = p[2] * r + 0.012 * v + 0.01 * v * smooth(2.4, 3.1, side);
      return [p[0] * r * (1 - 0.13 * smooth(0.65, 1, v)), y, z];
    }, { flip: true, uv: [6, 2], colour: (u, v) => shadeOf(u * 44, v * 1.6) });
    for (let i = 0; i < 64; i++) {
      const s = i % 2 ? 1 : -1, k = Math.floor(i / 2) / 31, th = s * mix(1.18, 3.13, k), p = cap(th, 0.45 + 0.42 * ((i * 0.381) % 1)), w = cap(th, 0.24), j = noise(i * 1.9, 6, seed), low2 = -0.235 - 0.03 * Math.abs(j) + (k < 0.12 ? 0.02 : 0);
      const e: P3 = [w[0] * 1.02 + 0.006 * j, low2, w[2] * 1.02 + 0.014];
      lock(p, [w[0] * 1.26 + 0.008 * j, mix(p[1], low2, 0.42), w[2] * 1.2 + 0.006], e, 0.0115, 0.005, away, i, 10, 0.7);
    }
    for (let i = 0; i < 44; i++) {
      const s = i % 2 ? 1 : -1, k = Math.floor(i / 2) / 21;
      comb([0.16 + s * 0.02, mix(0.05, 0.97, k)], [s * mix(1.3, 1.75, k), mix(0.2, 0.42, k)], 0.007 + 0.004 * k, 0.0115, i + 80, 9);
    }
  } else {
    // Curls: short springs all over, bigger on top, ragged at the forehead and the nape.
    for (let i = 0; i < 165; i++) {
      const y = 1 - i / 164, th = i * 2.39996 % (Math.PI * 2) - Math.PI, v = 0.01 + 0.95 * (1 - y) ** 1.25, p = cap(th, v), j = noise(i * 1.3, 8, seed), r = 0.0088 + 0.002 * j + 0.003 * v, spin = i % 2 ? 1 : -1, ph = i * 1.7;
      const n = Math.hypot(...p) || 1, o: P3 = [p[0] / n, p[1] / n + 0.12, p[2] / n], s = shadeOf(i * 3.7, i).clone();
      const sx: P3 = [o[2], 0, -o[0]], l = Math.hypot(sx[0], sx[2]) || 1, a: P3 = [sx[0] / l, 0, sx[2] / l], b: P3 = [-o[1] * a[2], o[0] * a[2] - o[2] * a[0], o[1] * a[0]];
      m.strand((t) => { const q = spin * t * Math.PI * 2.6 + ph, R = r * (1 - 0.35 * t), h = -0.004 + 0.026 * t; return [p[0] + o[0] * h + (a[0] * Math.cos(q) + b[0] * Math.sin(q)) * R, p[1] + o[1] * h + b[1] * Math.sin(q) * R - 0.004 * t, p[2] + o[2] * h + (a[2] * Math.cos(q) + b[2] * Math.sin(q)) * R]; },
        9, 4, (t) => [0.0098 * (1 - 0.45 * t), 0.0084 * (1 - 0.45 * t)], () => o, (_u, t) => c.copy(s).multiplyScalar(mix(0.7, 1.12, t)), [0.5, 2]);
    }
  }
}
