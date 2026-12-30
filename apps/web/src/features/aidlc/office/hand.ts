import * as THREE from "three";
import { clamp, mix, noise, smooth, type P3 } from "./mold";
import type { Shapes } from "./shapes";

/**
 * A hand with a palm, a thumb and four fingers of three joints each (PRD §12.12.6: hands on the keyboard, round a mug),
 * grown as one skin around its bones, so nothing shows where a finger leaves the palm. In the office's units: the wrist at
 * y −0.055, the fingers going up +y, the back of the hand to +z and the thumb to −x (a right hand; the left is its mirror
 * image). It is made once in `STEPS` + 1 shapes, from flat to a fist, and worn by everybody.
 */
export const STEPS = 5;
interface Bone { a: P3; b: P3; r0: number; r1: number }

/** The bones of a hand closed by `c` (0 flat to 1 a fist). */
function bones(c: number): Bone[] {
  const out: Bone[] = [];
  const FINGERS = [[-0.034, 0.046, 0.0125, 0.94], [-0.0115, 0.052, 0.013, 1.05], [0.011, 0.049, 0.0125, 0.98], [0.0315, 0.04, 0.011, 0.8]] as const;
  FINGERS.forEach(([x, y, r, len], i) => {
    out.push({ a: [x * 0.62, -0.045, 0.001], b: [x, y - 0.006, 0.002], r0: 0.0165, r1: 0.0158 });
    let p: P3 = [x, y, 0.001], bend = 0.12 + c * 1.3 + i * 0.03 * c;
    const spread = (i - 1.35) * 0.075 * (1 - c);
    [0.043, 0.027, 0.021].forEach((l, j) => {
      const L = l * len, q: P3 = [p[0] + Math.sin(spread) * L * Math.cos(bend), p[1] + Math.cos(spread) * L * Math.cos(bend), p[2] - Math.sin(bend) * L];
      out.push({ a: p, b: q, r0: r * (1 - j * 0.09), r1: r * (0.93 - j * 0.1) });
      p = q; bend += j === 0 ? 0.16 + c * 1.45 : 0.08 + c * 0.85;
    });
  });
  // The thumb lies beside the palm, and closes over the fingers.
  const T: P3[] = [[-0.018, -0.04, -0.006], [mix(-0.046, -0.038, c), mix(-0.006, -0.002, c), mix(-0.012, -0.034, c)], [mix(-0.064, -0.04, c), 0.03, mix(-0.018, -0.058, c)], [mix(-0.07, -0.022, c), mix(0.058, 0.044, c), mix(-0.022, -0.07, c)]];
  out.push({ a: T[0]!, b: T[1]!, r0: 0.019, r1: 0.0165 }, { a: T[1]!, b: T[2]!, r0: 0.0152, r1: 0.0132 }, { a: T[2]!, b: T[3]!, r0: 0.0132, r1: 0.0108 });
  return out;
}

const CELL = 0.0072, FAR = 0.022;
/** The skin round some bones, as a surface through the cells it crosses (surface nets), smooth-shaded from the distance itself. */
function skinOver(B: Bone[]): { pos: number[]; nor: number[]; idx: number[] } {
  const pre = B.map(({ a, b, r0, r1 }) => { const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; return { a, d, l: 1 / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), r0, dr: r1 - r0, y0: Math.min(a[1], b[1]) - r0 - FAR, y1: Math.max(a[1], b[1]) + r0 + FAR, z0: Math.min(a[2], b[2]) - r0 - FAR, z1: Math.max(a[2], b[2]) + r0 + FAR }; });
  const K = 0.0062;
  /** The bones that can matter along one row of cells: the others are too far off to touch its skin. */
  let near = pre;
  const row = (j: number, k: number) => { const y = lo[1] + j * CELL, z = lo[2] + k * CELL; near = pre.filter((b) => y > b.y0 && y < b.y1 && z > b.z0 && z < b.z1); return near.length > 0 || y < 0; };
  const dist = (x: number, y: number, z: number) => {
    let s = 1;
    for (const { a, d, l, r0, dr } of near) {
      const px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * d[0] + py * d[1] + pz * d[2]) * l), qx = px - d[0] * t, qy = py - d[1] * t, qz = pz - d[2] * t;
      const e = Math.sqrt(qx * qx + qy * qy + qz * qz) - r0 - dr * t, h = Math.max(K - Math.abs(s - e), 0) / K;
      s = Math.min(s, e) - h * h * K * 0.25;
    }
    // The wrist: flatter than round at the palm, round where it goes into the arm, whichever way the hand is turned on it.
    const k = smooth(-0.075, -0.035, y), w = (Math.sqrt((x / mix(0.031, 0.0335, k)) ** 2 + (z / mix(0.031, 0.0245, k)) ** 2) - 1) * 0.0265, e = Math.max(w, y + 0.018, -0.085 - y), h = Math.max(0.03 - Math.abs(s - e), 0) / 0.03;
    return Math.min(s, e) - h * h * 0.0075;
  };
  const lo: P3 = [1, 1, 1], hi: P3 = [-1, -1, -1];
  for (const { a, b, r0 } of B) for (const p of [a, b]) for (const k of [0, 1, 2] as const) { lo[k] = Math.min(lo[k], p[k] - r0 - 0.012); hi[k] = Math.max(hi[k], p[k] + r0 + 0.012); }
  lo[1] = Math.min(lo[1], -0.093); lo[0] = Math.min(lo[0], -0.045); hi[0] = Math.max(hi[0], 0.045); lo[2] = Math.min(lo[2], -0.036); hi[2] = Math.max(hi[2], 0.036);
  const n = [0, 1, 2].map((k) => Math.ceil((hi[k as 0]! - lo[k as 0]!) / CELL) + 1) as P3, [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1);
  for (let k = 0, o = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    if (!row(j, k)) { F.fill(1, o, o + nx); o += nx; continue; }
    // Far from the skin the distance says how many cells can be passed over.
    for (let i = 0; i < nx;) { const d = dist(lo[0] + i * CELL, lo[1] + j * CELL, lo[2] + k * CELL), n = Math.min(nx - i, Math.max(1, Math.floor((Math.abs(d) - 0.012) / CELL))); for (let q = 0; q < n; q++) F[o++] = d; i += n; }
  }
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], sx = 1, sy = nx, sz = nx * ny, at = [0, sx, sy, sx + sy, sz, sz + sx, sz + sy, sz + sx + sy];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = i + j * sy + k * sz;
    if (!i) row(j, k);
    if (Math.abs(F[o]!) > 2 * CELL) continue;
    let c = 0, x = 0, y = 0, z = 0;
    for (const [p, q] of EDGES) {
      const u = F[o + at[p]!]!, v = F[o + at[q]!]!;
      if (u < 0 === v < 0) continue;
      const t = u / (u - v);
      c++; x += (p & 1) + ((q & 1) - (p & 1)) * t; y += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t; z += (p >> 2) + ((q >> 2) - (p >> 2)) * t;
    }
    if (!c) continue;
    id[o] = pos.length / 3;
    const X = lo[0] + (i + x / c) * CELL, Y = lo[1] + (j + y / c) * CELL, Z = lo[2] + (k + z / c) * CELL, e = 0.0015;
    const gx = dist(X + e, Y, Z) - dist(X - e, Y, Z), gy = dist(X, Y + e, Z) - dist(X, Y - e, Z), gz = dist(X, Y, Z + e) - dist(X, Y, Z - e), g = Math.hypot(gx, gy, gz) || 1;
    pos.push(X, Y, Z); nor.push(gx / g, gy / g, gz / g);
    // A face for each crossed edge that ends where this cell begins.
    const quad = (inside: boolean, a: number, b: number, d: number) => { const [p, q, r, s] = [id[o]!, id[o - a]!, id[o - b]!, id[o - d]!]; if (q < 0 || r < 0 || s < 0) return; if (inside) idx.push(p, q, s, p, s, r); else idx.push(p, s, q, p, r, s); };
    const here = F[o]! < 0;
    if (j && k && here !== F[o + sx]! < 0) quad(here, sy, sz, sy + sz);
    if (i && k && here !== F[o + sy]! < 0) quad(here, sz, sx, sz + sx);
    if (i && j && here !== F[o + sz]! < 0) quad(here, sx, sy, sx + sy);
  }
  return { pos, nor, idx };
}

type Hands = Record<-1 | 1, THREE.BufferGeometry[]>;
/** By the office they belong to: the shapes themselves are copied into its kit, their functions are not. */
const made = new WeakMap<Shapes["sphere"], Hands>();
/** Both hands in every shape. The skin's colour is in the mesh's material, since everybody wears the same shapes. */
export function hands(shapes: Shapes): Hands {
  for (const shape of handShapes(shapes)) shape();
  return made.get(shapes.sphere)!;
}
/** The shapes that are still to be made, one to a call. */
export function handShapes(shapes: Shapes): (() => void)[] {
  const out: Hands = made.get(shapes.sphere) ?? { [-1]: [], 1: [] };
  made.set(shapes.sphere, out);
  return Array.from({ length: STEPS + 1 - out[1].length }, (_, n) => n + out[1].length).map((i) => () => {
    const { pos, nor, idx } = skinOver(bones(i / STEPS));
    for (const s of [-1, 1] as const) {
      const g = new THREE.BufferGeometry(), P = new Float32Array(pos), N = new Float32Array(nor), n = pos.length / 3, uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
      for (let v = 0; v < n; v++) {
        if (s < 0) { P[v * 3] = -P[v * 3]!; N[v * 3] = -N[v * 3]!; }
        const x = pos[v * 3]!, y = pos[v * 3 + 1]!, z = pos[v * 3 + 2]!, k = 0.97 + 0.05 * noise(x * 90, y * 90, z * 90), red = 0.12 * smooth(0.03, 0.075, y - z * 0.8);
        uv[v * 2] = x * 30; uv[v * 2 + 1] = (y + z) * 30;
        col[v * 3] = k; col[v * 3 + 1] = k * (1 - red); col[v * 3 + 2] = k * (1 - red);
      }
      g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const t = [...idx];
      if (s < 0) for (let v = 0; v < t.length; v += 3) { const a = t[v]!; t[v] = t[v + 1]!; t[v + 1] = a; }
      g.setIndex(t);
      out[s].push(g);
    }
  });
}
