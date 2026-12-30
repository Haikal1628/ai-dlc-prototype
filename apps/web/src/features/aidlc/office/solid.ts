import * as THREE from "three";
import type { Path } from "./road-plan";

/** Soft, rounded shapes in flat colours, gathered into one that is drawn at once: what the road and its vehicles are made of. */
export type V = readonly [number, number, number];
/** A flat colour, with how much of it shows. */
export type Tint = readonly [r: number, g: number, b: number, a: number];
export const tint = (hex: number, a = 1): Tint => { const c = new THREE.Color(hex); return [c.r, c.g, c.b, a]; };
const WHITE: Tint = [1, 1, 1, 1];
const TURN = Array.from({ length: 4 }, (_, s) => Array.from({ length: 2 * s + 2 }, (_, i) => Math.tan(((i <= s ? i - s : i - s - 1) / Math.max(1, s)) * (Math.PI / 4))));

export class Solid {
  // Places, normals and colours, written straight into arrays that double when they are full: a road is a lot of corners.
  private p = new Float32Array(3072);
  private n = new Float32Array(3072);
  private c = new Float32Array(4096);
  private size = 0;
  private room(more: number): void {
    let has = this.p.length / 3;
    if (this.size + more <= has) return;
    while (has < this.size + more) has *= 2;
    const grow = (a: Float32Array, k: number) => { const b = new Float32Array(has * k); b.set(a); return b; };
    this.p = grow(this.p, 3); this.n = grow(this.n, 3); this.c = grow(this.c, 4);
  }
  private put(v: V, n: V, c: Tint): void {
    const i = this.size++ * 3, k = i + this.size - 1;
    this.p[i] = v[0]; this.p[i + 1] = v[1]; this.p[i + 2] = v[2]; this.n[i] = n[0]; this.n[i + 1] = n[1]; this.n[i + 2] = n[2]; this.c[k] = c[0]; this.c[k + 1] = c[1]; this.c[k + 2] = c[2]; this.c[k + 3] = c[3];
  }
  /** Four corners, anticlockwise from outside; flat unless each corner brings its own normal. */
  quad(a: V, b: V, c: V, d: V, color: Tint = WHITE, normals?: readonly [V, V, V, V]): this {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
    const f: V = [x / l, y / l, z / l], [na, nb, nc, nd] = normals ?? [f, f, f, f];
    this.room(6);
    this.put(a, na, color); this.put(b, nb, color); this.put(c, nc, color); this.put(a, na, color); this.put(c, nc, color); this.put(d, nd, color);
    return this;
  }
  /** A ready shape, set down somewhere in one colour. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4 | V, color: Tint = WHITE): this {
    const s = g.index ? g.toNonIndexed() : g;
    s.applyMatrix4(m instanceof THREE.Matrix4 ? m : new THREE.Matrix4().makeTranslation(m[0], m[1], m[2]));
    const many = s.getAttribute("position").count, from = this.size;
    this.room(many);
    this.p.set(s.getAttribute("position").array, from * 3); this.n.set(s.getAttribute("normal").array, from * 3);
    for (let i = from * 4; i < (from + many) * 4; i++) this.c[i] = color[i % 4]!;
    this.size += many;
    g.dispose(); s.dispose();
    return this;
  }
  /**
   * A cushion: a block whose edges and corners are rounded by `r`, in `s` steps (none: a plain block). `lean` narrows its top: by so much of its
   * width, and of its length.
   */
  puff(w: number, h: number, d: number, r: number, m: THREE.Matrix4 | V, color: Tint = WHITE, s: 0 | 1 | 2 | 3 = 2, lean: readonly [number, number] = [0, 0]): this {
    const half = [w / 2, h / 2, d / 2], R = s ? Math.min(r, ...half) : 0, t = TURN[s]!, e = m instanceof THREE.Matrix4 ? m.elements : null, at = e ? null : (m as V);
    for (let axis = 0; axis < 3; axis++) for (const way of [1, -1]) {
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      const grid = t.map((tu, i) => t.map((tv, j): readonly [V, V] => {
        const n = [0, 0, 0], q = [0, 0, 0], l = Math.hypot(1, tu, tv);
        n[axis] = way / l; n[u] = tu / l; n[v] = tv / l;
        q[axis] = way * (half[axis]! - R) + n[axis]! * R; q[u] = (i <= s ? -1 : 1) * (half[u]! - R) + n[u]! * R; q[v] = (j <= s ? -1 : 1) * (half[v]! - R) + n[v]! * R;
        const k = q[1]! / h + 0.5;
        q[0]! *= 1 - lean[0] * k; q[2]! *= 1 - lean[1] * k;
        if (!e) return [[q[0]! + at![0], q[1]! + at![1], q[2]! + at![2]], n as unknown as V];
        const turn = (a: number[], o: number): V => [e[0]! * a[0]! + e[4]! * a[1]! + e[8]! * a[2]! + e[12]! * o, e[1]! * a[0]! + e[5]! * a[1]! + e[9]! * a[2]! + e[13]! * o, e[2]! * a[0]! + e[6]! * a[1]! + e[10]! * a[2]! + e[14]! * o];
        return [turn(q, 1), turn(n, 0)];
      }));
      for (let i = 0; i < t.length - 1; i++) for (let j = 0; j < t.length - 1; j++) {
        // Fully round: nothing is left between the corners.
        if ((i === s && half[u]! - R < 1e-4) || (j === s && half[v]! - R < 1e-4)) continue;
        const a = grid[i]![j]!, b = grid[i + 1]![j]!, c = grid[i + 1]![j + 1]!, f = grid[i]![j + 1]!;
        if (way > 0) this.quad(a[0], b[0], c[0], f[0], color, [a[1], b[1], c[1], f[1]]); else this.quad(a[0], f[0], c[0], b[0], color, [a[1], f[1], c[1], b[1]]);
      }
    }
    return this;
  }
  /** A ball, or an egg. */
  ball(rx: number, ry: number, rz: number, at: V, color: Tint = WHITE, around = 10): this { return this.add(new THREE.SphereGeometry(1, around, Math.ceil(around * 0.6)), new THREE.Matrix4().makeScale(rx, ry, rz).setPosition(at[0], at[1], at[2]), color); }
  /** A round-ended roll from one point to another. */
  roll(a: V, b: V, r: number, color: Tint = WHITE, around = 7): this {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
    return this.add(new THREE.CapsuleGeometry(r, l, 2, around), new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l))).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), color);
  }
  /** An upright round post, open at its ends. */
  post(x: number, y0: number, y1: number, z: number, r0: number, r1: number, color: Tint = WHITE, around = 7): this {
    const n = Array.from({ length: around + 1 }, (_, i): V => [Math.cos((i / around) * Math.PI * 2), 0, -Math.sin((i / around) * Math.PI * 2)]);
    for (let i = 0; i < around; i++) { const a = n[i]!, b = n[i + 1]!; this.quad([x + a[0] * r0, y0, z + a[2] * r0], [x + b[0] * r0, y0, z + b[2] * r0], [x + b[0] * r1, y1, z + b[2] * r1], [x + a[0] * r1, y1, z + a[2] * r1], color, [a, b, b, a]); }
    return this;
  }
  /** The same shape once more, somewhere else. */
  stamp(o: Solid, x: number, y: number, z: number): this {
    const from = this.size;
    this.room(o.size);
    for (let i = 0, k = from * 3; i < o.size * 3; i += 3, k += 3) { this.p[k] = o.p[i]! + x; this.p[k + 1] = o.p[i + 1]! + y; this.p[k + 2] = o.p[i + 2]! + z; }
    this.n.set(o.n.subarray(0, o.size * 3), from * 3); this.c.set(o.c.subarray(0, o.size * 4), from * 4);
    this.size += o.size;
    return this;
  }
  /** A flat round spot of shade on the ground. */
  spot(x: number, y: number, z: number, rx: number, rz: number, color: Tint, around = 18): this {
    const at = (i: number): V => { const a = (i / around) * Math.PI * 2; return [x + Math.cos(a) * rx, y, z - Math.sin(a) * rz]; };
    for (let i = 1; i < around - 1; i += 2) this.quad(at(0), at(i), at(i + 1), at(i + 2), color);
    return this;
  }
  /** Light on the ground: brightest in the middle, gone at its edge. */
  light(x: number, y: number, z: number, rx: number, rz: number, color: Tint, around = 20, rings = 5): this {
    const at = (r: number, i: number): V => { const a = (i / around) * Math.PI * 2; return [x + Math.cos(a) * rx * r, y, z - Math.sin(a) * rz * r]; };
    const show = (r: number): Tint => [color[0], color[1], color[2], color[3] * (1 - r) ** 1.5];
    this.room(6 * around * rings);
    for (let k = 0; k < rings; k++) for (let i = 0; i < around; i++) {
      const r = k / rings, q = (k + 1) / rings, near = show(r), far = show(q), up: V = [0, 1, 0], a = at(r, i), b = at(q, i), c = at(q, i + 1), d = at(r, i + 1);
      this.put(a, up, near); this.put(b, up, far); this.put(c, up, far); this.put(a, up, near); this.put(c, up, far); this.put(d, up, near);
    }
    return this;
  }
  get empty(): boolean { return this.size === 0; }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.p.slice(0, this.size * 3), 3)); g.setAttribute("normal", new THREE.BufferAttribute(this.n.slice(0, this.size * 3), 3)); g.setAttribute("color", new THREE.BufferAttribute(this.c.slice(0, this.size * 4), 4));
    return g;
  }
}

/** One edge of a cross-section, seen along the way: from one point to the next (metres to the left, metres up), in one colour. */
export interface Edge { a: readonly [number, number]; b: readonly [number, number]; color: Tint }
/** A cross-section through points; its outside lies to the right of the direction they are given in. */
export const outline = (pts: readonly (readonly [number, number])[], color: Tint): Edge[] => pts.slice(1).map((b, i) => ({ a: pts[i]!, b, color }));
/** Draws a cross-section along a way. Edges that meet at a wide angle run into each other softly. */
export function sweep(out: Solid, way: Path, s0: number, s1: number, every: number, edges: (h: number) => readonly Edge[], lift = 0): void {
  const n = Math.max(1, Math.ceil((s1 - s0) / every)), c = new THREE.Vector3(), l = new THREE.Vector3();
  const rings = Array.from({ length: n + 1 }, (_, i) => {
    const s = s0 + ((s1 - s0) * i) / n;
    way.at(s, c);
    way.at(s, l, 1);
    const E = edges(c.y), x = l.x - c.x, z = l.z - c.z, put = ([a, y]: readonly [number, number]): V => [c.x + x * a, lift + c.y + y, c.z + z * a];
    const flat = E.map((e) => { const d = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) || 1; return [(e.b[1] - e.a[1]) / d, -(e.b[0] - e.a[0]) / d] as const; });
    const meet = (j: number, k: number): V => {
      let [nx, ny] = flat[j]!;
      const f = flat[k], e = E[j]!, o = E[k];
      if (f && o && nx * f[0] + ny * f[1] > 0.35 && (k > j ? e.b[0] === o.a[0] && e.b[1] === o.a[1] : e.a[0] === o.b[0] && e.a[1] === o.b[1])) { nx += f[0]; ny += f[1]; const d = Math.hypot(nx, ny); nx /= d; ny /= d; }
      return [x * nx, ny, z * nx];
    };
    return E.map((e, j) => ({ A: put(e.a), B: put(e.b), NA: meet(j, j - 1), NB: meet(j, j + 1), color: e.color }));
  });
  for (let i = 0; i < n; i++) rings[i]!.forEach((e, j) => { const f = rings[i + 1]![j]!; out.quad(e.A, e.B, f.B, f.A, e.color, [e.NA, e.NB, f.NB, f.NA]); });
}
