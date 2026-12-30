import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Path } from "./road-plan";

/** One shape of many faces, drawn at once: what the road and its vehicles are made of (road.ts, vehicles.ts). */
export type V = readonly [number, number, number];
/** A colour with how much of it shows. */
export type Tint = readonly [r: number, g: number, b: number, a?: number];
const seen = new Map<number, Tint>();
export const tint = (hex: number, a = 1): Tint => {
  const had = seen.get(hex) ?? (() => { const c = new THREE.Color(hex); return [c.r, c.g, c.b] as const; })();
  seen.set(hex, had);
  return a === 1 ? had : [had[0], had[1], had[2], a];
};
const WHITE: Tint = [1, 1, 1];

export class Solid {
  readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly uv: number[] = [];
  private readonly c: number[] = [];
  /** Four corners, anticlockwise from outside. Without normals it is flat, or rounded over by `geometry(crease)`. */
  quad(a: V, b: V, c: V, d: V, tints: Tint | readonly [Tint, Tint, Tint, Tint] = WHITE, uv?: readonly [number, number, number, number, number, number, number, number], normals?: readonly [V, V, V, V]): this {
    const at = [a, b, c, d], t = (typeof tints[0] === "number" ? [tints, tints, tints, tints] : tints) as readonly Tint[];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.p.push(...at[i]!); this.n.push(...(normals ? normals[i]! : [n[0]! / l, n[1]! / l, n[2]! / l]));
      this.uv.push(uv ? uv[i * 2]! : 0, uv ? uv[i * 2 + 1]! : 0); this.c.push(t[i]![0], t[i]![1], t[i]![2], t[i]![3] ?? 1);
    }
    return this;
  }
  /** A ready shape, set down somewhere in one colour. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4 | V, color: Tint = WHITE): this {
    const s = g.index ? g.toNonIndexed() : g, at = m instanceof THREE.Matrix4 ? m : new THREE.Matrix4().makeTranslation(m[0], m[1], m[2]);
    s.applyMatrix4(at);
    for (const [from, to] of [[s.getAttribute("position"), this.p], [s.getAttribute("normal"), this.n], [s.getAttribute("uv"), this.uv]] as const) for (const v of from!.array) to.push(v);
    for (let i = 0; i < s.getAttribute("position").count; i++) this.c.push(color[0], color[1], color[2], color[3] ?? 1);
    g.dispose(); s.dispose();
    return this;
  }
  /** A block, written out by hand: there are thousands of them. */
  box(w: number, h: number, d: number, m: THREE.Matrix4 | V, color?: Tint): this {
    const e = m instanceof THREE.Matrix4 ? m.elements : null;
    const c = (i: number): V => { const x = i & 1 ? w / 2 : -w / 2, y = i & 2 ? h / 2 : -h / 2, z = i & 4 ? d / 2 : -d / 2; return e ? [e[0]! * x + e[4]! * y + e[8]! * z + e[12]!, e[1]! * x + e[5]! * y + e[9]! * z + e[13]!, e[2]! * x + e[6]! * y + e[10]! * z + e[14]!] : [x + (m as V)[0], y + (m as V)[1], z + (m as V)[2]]; };
    const p = [0, 1, 2, 3, 4, 5, 6, 7].map(c);
    for (const [i, j, k, l] of [[4, 5, 7, 6], [1, 0, 2, 3], [5, 1, 3, 7], [0, 4, 6, 2], [6, 7, 3, 2], [0, 1, 5, 4]] as const) this.quad(p[i]!, p[j]!, p[k]!, p[l]!, color);
    return this;
  }
  /** A flat rectangle lying on the ground whose edges fade out over `soft` metres: shade, a stain, a pool of light. */
  pool(x0: number, x1: number, y: number, z0: number, z1: number, color: Tint, soft: number): this {
    const X = [x0, x0 + Math.min(soft, (x1 - x0) / 2), x1 - Math.min(soft, (x1 - x0) / 2), x1], Z = [z0, z0 + Math.min(soft, (z1 - z0) / 2), z1 - Math.min(soft, (z1 - z0) / 2), z1], none: Tint = [color[0], color[1], color[2], 0];
    const t = (i: number, j: number) => (i % 3 && j % 3 ? color : none);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (X[i + 1]! > X[i]! && Z[j + 1]! > Z[j]!) {
      // The corner's fade runs from its inner point, so it looks round.
      const q: [V, Tint][] = [[[X[i]!, y, Z[j]!], t(i, j)], [[X[i]!, y, Z[j + 1]!], t(i, j + 1)], [[X[i + 1]!, y, Z[j + 1]!], t(i + 1, j + 1)], [[X[i + 1]!, y, Z[j]!], t(i + 1, j)]], k = (i + j) % 2 ? 1 : 0;
      const r = [...q.slice(k), ...q.slice(0, k)];
      this.quad(r[0]![0], r[1]![0], r[2]![0], r[3]![0], [r[0]![1], r[1]![1], r[2]![1], r[3]![1]]);
    }
    return this;
  }
  get empty(): boolean { return this.p.length === 0; }
  /** `crease`: the angle up to which neighbouring faces are rounded over; without it each face keeps its own normals. */
  geometry(crease?: number): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), f = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute("position", f(this.p, 3)); g.setAttribute("normal", f(this.n, 3)); g.setAttribute("uv", f(this.uv, 2)); g.setAttribute("color", f(this.c, 4));
    return crease ? toCreasedNormals(g, crease) : g;
  }
}

/** One edge of a cross-section, seen along the way: from one point to the next (metres to the left, metres up), its place across the texture, its colour. */
export interface Edge { a: readonly [number, number]; b: readonly [number, number]; va?: number; vb?: number; color?: Tint; color2?: Tint }
/** Draws a cross-section along a way, smooth in the way's direction. `tile`: metres of texture along it. */
export function sweep(out: Solid, way: Path, s0: number, s1: number, every: number, tile: number, edges: (s: number, h: number) => readonly Edge[], lift = 0): void {
  const n = Math.max(1, Math.ceil((s1 - s0) / every)), c = new THREE.Vector3(), l = new THREE.Vector3();
  const rings = Array.from({ length: n + 1 }, (_, i) => {
    const s = s0 + ((s1 - s0) * i) / n;
    way.at(s, c);
    way.at(s, l, 1);
    const E = edges(s, c.y), x = l.x - c.x, z = l.z - c.z;
    const put = ([a, y]: readonly [number, number]): V => [c.x + x * a, lift + c.y + y, c.z + z * a];
    // Left of the way is x+ on the section, up is y+; the edge's outside is on its right.
    return { s, e: E.map((e) => { const d = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) || 1, nx = (e.b[1] - e.a[1]) / d, ny = -(e.b[0] - e.a[0]) / d; return { ...e, A: put(e.a), B: put(e.b), N: [x * nx, ny, z * nx] as V }; }) };
  });
  for (let i = 0; i < n; i++) rings[i]!.e.forEach((e, j) => {
    const f = rings[i + 1]!.e[j]!, u0 = rings[i]!.s / tile, u1 = rings[i + 1]!.s / tile, ca = e.color ?? WHITE, cb = e.color2 ?? ca;
    out.quad(e.A, e.B, f.B, f.A, [ca, cb, f.color2 ?? f.color ?? WHITE, f.color ?? WHITE], [u0, e.va ?? 0, u0, e.vb ?? 0, u1, f.vb ?? 0, u1, f.va ?? 0], [e.N, e.N, f.N, f.N]);
  });
}

/** Smooth noise that repeats without a seam, 0 to 1: `cells` bumps across, finer and fainter ones on top. */
export function noise(size: number, cells: number, octaves: number, rnd: () => number): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++, cells *= 2, amp *= 0.55) {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    sum += amp;
    const at = Array.from({ length: size }, (_, i) => { const v = (i / size) * cells, k = Math.floor(v), t = v - k; return [k, (k + 1) % cells, t * t * (3 - 2 * t)] as const; });
    for (let y = 0; y < size; y++) {
      const [y0, y1, v] = at[y]!, r0 = y0 * cells, r1 = y1 * cells, row = y * size;
      for (let x = 0; x < size; x++) { const [x0, x1, u] = at[x]!, a = g[r0 + x0]!, b = g[r1 + x0]!; out[row + x]! += amp * ((a + (g[r0 + x1]! - a) * u) * (1 - v) + (b + (g[r1 + x1]! - b) * u) * v); }
    }
  }
  for (let i = 0; i < out.length; i++) out[i]! /= sum;
  return out;
}
