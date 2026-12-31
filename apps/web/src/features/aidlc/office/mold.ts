import * as THREE from "three";
import type { Shapes } from "./shapes";

/**
 * What the office's people are made with (rig.ts, face.ts, clothes.ts, hand.ts): curved surfaces written as grids of points
 * and gathered by what they are made of, so a whole person is a handful of meshes; and the few materials everybody shares,
 * each with a fine surface of its own (weave, stitches, pores, strands). The colours are in the points, not in the materials (but for the hands, whose shapes everybody shares).
 */
export type P3 = [number, number, number];
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (a: number, b: number, x: number) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
/** A hump of height 1 at `at`, `wide` to each side. */
export const bump = (x: number, at: number, wide: number) => { const d = (x - at) / wide, q = d * d; return q > 14 ? 0 : Math.exp(-q); };

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const plane = (i: number, j: number, k: number, u: number, v: number) => { const a = hash(i, j, k), b = hash(i, j + 1, k), p = a + (hash(i + 1, j, k) - a) * u; return p + (b + (hash(i + 1, j + 1, k) - b) * u - p) * v; };
/** Smooth noise from -1 to 1, the same for the same place. */
export function noise(x: number, y: number, z = 0): number {
  // Written out flat: a person asks for it tens of thousands of times while they are made.
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c);
  const layer = plane(i, j, k, u, v);
  return (w === 0 ? layer : layer + (plane(i, j, k + 1, u, v) - layer) * w) * 2 - 1;
}
/** A curve through the rows of a table (its first column is the key, in rising order), read one column at a time. */
export function through(rows: readonly (readonly number[])[]): (x: number, col: number) => number {
  return (x, col) => {
    let i = 0;
    while (i < rows.length - 2 && x > rows[i + 1]![0]!) i++;
    const a = rows[i]!, b = rows[i + 1]!, p = rows[i - 1] ?? a, n = rows[i + 2] ?? b, h = b[0]! - a[0]!, u = clamp((x - a[0]!) / h);
    const slope = (q: readonly number[], r: readonly number[]) => (r[0] === q[0] ? 0 : (r[col]! - q[col]!) / (r[0]! - q[0]!));
    const m0 = slope(p, b) * h, m1 = slope(a, n) * h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a[col]! + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[col]! + (u3 - u2) * m1;
  };
}

export const ink = (hex: number) => new THREE.Color(hex);
/** Skin as it looks in this office's light, which bleaches it: the cast's colour goes in warmer, the paler the more. */
export const flesh = (hex: number) => { const c = new THREE.Color(hex), pale = smooth(0.12, 0.7, c.g); return c.multiply(new THREE.Color(mix(1, 0.95, pale), mix(0.92, 0.66, pale), mix(0.86, 0.5, pale))); };
export const tint = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);

interface GridOpts {
  /** The first column is the last one's neighbour. */
  wrap?: boolean;
  /** Turned inside out: as it is, it faces the side from which u runs left to right with v going up. */
  flip?: boolean;
  colour: THREE.Color | ((u: number, v: number, p: P3) => THREE.Color);
  /** How often the material's fine surface repeats along each way. */
  uv?: [number, number];
}

/** Normals of a grid of points (`nu` + 1 a row), from each point's neighbours; a closed one is smooth across its seam. */
export function gridNormals(pos: ArrayLike<number>, out: { [i: number]: number }, at: number, nu: number, nv: number, wrap: boolean, flip: boolean) {
  const W = nu + 1, sg = flip ? 1 : -1;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const o = at + (j * W + i) * 3;
    let ux = 0, uy = 0, uz = 0, vx = 0, vy = 0, vz = 0;
    // Where points fall together (a pole, a closed mouth) the next ones further out say which way it faces.
    for (let r = 1; r < 4; r++) {
      const il = wrap ? (i - r + nu * 2) % nu : Math.max(0, i - r), ir = wrap ? (i + r) % nu : Math.min(nu, i + r);
      const a = at + (j * W + il) * 3, b = at + (j * W + ir) * 3;
      ux = pos[b]! - pos[a]!; uy = pos[b + 1]! - pos[a + 1]!; uz = pos[b + 2]! - pos[a + 2]!;
      if (ux * ux + uy * uy + uz * uz > 1e-12) break;
    }
    for (let r = 1; r < 5; r++) {
      const a = at + (Math.max(0, j - r) * W + i) * 3, b = at + (Math.min(nv, j + r) * W + i) * 3;
      vx = pos[b]! - pos[a]!; vy = pos[b + 1]! - pos[a + 1]!; vz = pos[b + 2]! - pos[a + 2]!;
      if (vx * vx + vy * vy + vz * vz > 1e-10) break;
    }
    let x = (vy * uz - vz * uy) * sg, y = (vz * ux - vx * uz) * sg, z = (vx * uy - vy * ux) * sg;
    const n = Math.hypot(x, y, z);
    if (n < 1e-14) { x = y = z = 0; } else { x /= n; y /= n; z /= n; }
    out[o] = x; out[o + 1] = y; out[o + 2] = z;
  }
  // A row drawn together to one point faces the way its neighbours do on the whole.
  for (const [j, next] of [[0, 1], [nv, nv - 1]] as const) {
    const a = at + j * W * 3, b = at + next * W * 3, h = a + (nu >> 1) * 3;
    if (Math.abs(pos[a]! - pos[h]!) + Math.abs(pos[a + 1]! - pos[h + 1]!) + Math.abs(pos[a + 2]! - pos[h + 2]!) > 1e-6) continue;
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < nu; i++) { x += out[b + i * 3]!; y += out[b + i * 3 + 1]!; z += out[b + i * 3 + 2]!; }
    const n = Math.hypot(x, y, z) || 1;
    for (let i = 0; i <= nu; i++) { out[a + i * 3] = x / n; out[a + i * 3 + 1] = y / n; out[a + i * 3 + 2] = z / n; }
  }
}
/** The triangles of such a grid, its first point being number `from`. */
export function gridFaces(into: number[], from: number, nu: number, nv: number, flip: boolean) {
  const W = nu + 1;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = from + j * W + i, b = a + 1, c = a + W, d = c + 1;
    if (flip) into.push(a, c, b, b, c, d); else into.push(a, b, c, b, d, c);
  }
}

/** Everything of one person that is made of one material. */
export class Mold {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uvs: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  /** A surface of `nu` by `nv` faces; `at` puts its points, u round (or across) and v along, both from 0 to 1. It answers its first point's number. */
  grid(nu: number, nv: number, at: (u: number, v: number, i: number, j: number) => P3, o: GridOpts): number {
    const from = this.pos.length / 3, [su, sv] = o.uv ?? [1, 1], flat = o.colour instanceof THREE.Color ? o.colour : null;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = at(u, v, i, j), c = flat ?? (o.colour as (u: number, v: number, p: P3) => THREE.Color)(u, v, p);
      this.pos.push(p[0], p[1], p[2]); this.uvs.push(u * su, v * sv); this.col.push(c.r, c.g, c.b); this.nor.push(0, 0, 0);
    }
    gridNormals(this.pos, this.nor, from * 3, nu, nv, !!o.wrap, !!o.flip);
    gridFaces(this.idx, from, nu, nv, !!o.flip);
    return from;
  }
  /** A strand, a seam or a cord: a tube along `path`, `w` wide and `d` deep at each point, its flat side turned to `out`. */
  strand(path: (t: number) => P3, along: number, around: number, size: (t: number) => [number, number], out: (t: number, p: P3) => P3, colour: GridOpts["colour"], uv: [number, number] = [1, 1]) {
    const P: P3[] = Array.from({ length: along + 1 }, (_, i) => path(i / along));
    const frames = P.map((p, i) => {
      const a = P[Math.max(0, i - 1)]!, b = P[Math.min(along, i + 1)]!, t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), side = unit(cross(t, out(i / along, p)));
      return { side, face: cross(side, t) };
    });
    this.grid(around, along, (u, v, i, j) => {
      const { side, face } = frames[j]!, a = u * Math.PI * 2, [w, d] = size(v), c = Math.cos(a) * w, s = Math.sin(a) * d, p = P[j]!;
      return [p[0] + side[0] * c + face[0] * s, p[1] + side[1] * c + face[1] * s, p[2] + side[2] * c + face[2] * s];
    }, { wrap: true, flip: true, colour, uv });
  }
  /** A ready shape, turned and moved. */
  add(geo: THREE.BufferGeometry, colour: THREE.Color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, scale: P3 = [1, 1, 1]) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(...scale)), n = new THREE.Matrix3().getNormalMatrix(m);
    const from = this.pos.length / 3, P = geo.getAttribute("position"), N = geo.getAttribute("normal"), U = geo.getAttribute("uv"), v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(m); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(N, i).applyMatrix3(n).normalize(); this.nor.push(v.x, v.y, v.z);
      this.uvs.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); this.col.push(colour.r, colour.g, colour.b);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(from + geo.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(from + i);
  }
  get empty() { return this.idx.length === 0; }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: P3): P3 => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

export type Stuff = "skin" | "cotton" | "pique" | "knit" | "twill" | "wool" | "leather" | "hair" | "gloss" | "plain";
type Stuffs = Record<Stuff, THREE.MeshStandardMaterial>;

const SIZE = 64;
/** A height that repeats at its edges, as a normal map. */
function relief(height: (x: number, y: number) => number, deep: number): THREE.DataTexture {
  const h = new Float32Array(SIZE * SIZE), data = new Uint8Array(SIZE * SIZE * 4), at = (x: number, y: number) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]!;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) h[y * SIZE + x] = height(x, y);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * deep, dy = (at(x, y - 1) - at(x, y + 1)) * deep, n = Math.hypot(dx, dy, 1), o = (y * SIZE + x) * 4;
    data[o] = (dx / n * 0.5 + 0.5) * 255; data[o + 1] = (dy / n * 0.5 + 0.5) * 255; data[o + 2] = (1 / n * 0.5 + 0.5) * 255; data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
const TAU = Math.PI * 2, wave = (x: number, n: number) => Math.sin(x / SIZE * TAU * n);
const grain = (x: number, y: number, s: number) => hash(((x % SIZE) + SIZE) % SIZE, ((y % SIZE) + SIZE) % SIZE, s);
/** Noise that repeats over the tile, `n` humps a side. */
const tiled = (x: number, y: number, n: number, s: number) => {
  const X = x / SIZE * n, Y = y / SIZE * n, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, a = (p: number, q: number) => hash((p + n) % n, (q + n) % n, s);
  return mix(mix(a(i, j), a(i + 1, j), u * u * (3 - 2 * u)), mix(a(i, j + 1), a(i + 1, j + 1), u * u * (3 - 2 * u)), v * v * (3 - 2 * v));
};

/** The materials everybody wears, made once for an office. */
function makeStuffs(): Stuffs {
  const cotton = relief((x, y) => ((x >> 1) + (y >> 1)) % 2 ? wave(x, 16) * 0.5 : wave(y, 16) * 0.5 + grain(x, y, 1) * 0.3, 0.35);
  const pique = relief((x, y) => Math.max(0, wave(x, 8) * wave(y, 8)) + Math.max(0, wave(x + 4, 8) * wave(y + 4, 8)) + grain(x, y, 2) * 0.15, 0.7);
  // Two leaning legs to a stitch, one row over the other.
  const knit = relief((x, y) => { const cx = (x % 16) / 16, lean = Math.abs(cx - 0.5) * 2, r = ((y / 16 + lean * 0.55) % 1 + 1) % 1; return Math.sin(r * Math.PI) ** 0.7 * (0.35 + 0.65 * Math.sin(Math.min(1, lean + 0.12) * Math.PI) ** 0.6); }, 1.5);
  const twill = relief((x, y) => wave(x + y, 16) * 0.5 + grain(x, y, 3) * 0.35, 0.45);
  const wool = relief((x, y) => tiled(x, y, 16, 4) + tiled(x, y, 32, 5) * 0.6 + grain(x, y, 6) * 0.25, 0.6);
  const hide = relief((x, y) => tiled(x, y, 14, 7) ** 2 + tiled(x, y, 28, 8) * 0.5, 0.5);
  const pores = relief((x, y) => tiled(x, y, 20, 9) + tiled(x, y, 32, 10) * 0.7, 0.32);
  const strands = relief((x, y) => tiled(x, y * 0 + 3, 32, 11) + tiled(x, y * 0 + 9, 16, 12) + grain(x, 0, 13) * 0.5, 1.1);
  const S = (roughness: number, normalMap: THREE.Texture | null, x: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, normalMap, ...x });
  // The smooth ones wear a surface too, turned down to nothing: with it they share one shader with the rest, and each shader more is a wait.
  return {
    skin: S(0.6, pores, { normalScale: new THREE.Vector2(0.06, 0.06) }), cotton: S(0.88, cotton, { normalScale: new THREE.Vector2(0.2, 0.2) }), pique: S(0.9, pique, { normalScale: new THREE.Vector2(0.35, 0.35) }), knit: S(0.96, knit, { normalScale: new THREE.Vector2(0.6, 0.6) }), twill: S(0.9, twill, { normalScale: new THREE.Vector2(0.12, 0.12) }), wool: S(0.94, wool, { normalScale: new THREE.Vector2(0.14, 0.14) }),
    leather: S(0.46, hide, { normalScale: new THREE.Vector2(0.3, 0.3) }), hair: S(0.62, strands, { normalScale: new THREE.Vector2(0.05, 0.05) }), gloss: S(0.08, pores, { normalScale: new THREE.Vector2(0, 0) }), plain: S(0.5, pores, { normalScale: new THREE.Vector2(0, 0) }),
  };
}
const made = new WeakMap<Shapes["sphere"], Stuffs>();
export function stuffs(shapes: Shapes): Stuffs {
  const had = made.get(shapes.sphere) ?? makeStuffs();
  made.set(shapes.sphere, had);
  return had;
}
