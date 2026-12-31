import * as THREE from "three";

/**
 * The shapes everything round the office is modelled from, so it all belongs to the same soft clay world as the people in it
 * (PRD §12.12.7a): solids whose edges are rolled over, walls and rims swept along a line, smooth lumps for crowns and bushes,
 * fat leaves. An edge is one strip whose light turns from one side to the other, which looks round at the price of a bevel.
 */
type V3 = readonly [x: number, y: number, z: number];
const made = (pos: number[], nor: number[]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return g;
};

/** A convex solid with its edges and corners rolled over by `r`; every face runs anticlockwise seen from outside. */
export function soft(points: readonly V3[], faces: readonly (readonly number[])[], r: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], P = points.map((p) => new THREE.Vector3(...p)), u = new THREE.Vector3(), w = new THREE.Vector3();
  const N = faces.map((f) => new THREE.Vector3().crossVectors(u.copy(P[f[1]!]!).sub(P[f[0]!]!), w.copy(P[f[2]!]!).sub(P[f[0]!]!)).normalize());
  /** Each face's own corners, drawn in from its edges. */
  const own = faces.map((f) => new Map(f.map((v, i) => {
    const a = u.copy(P[f[(i + f.length - 1) % f.length]!]!).sub(P[v]!).normalize(), b = w.copy(P[f[(i + 1) % f.length]!]!).sub(P[v]!).normalize(), sin = Math.sqrt(Math.max(0.05, 1 - a.dot(b) ** 2));
    return [v, P[v]!.clone().addScaledVector(a, r / sin).addScaledVector(b, r / sin)] as const;
  })));
  const fan = (c: readonly (readonly [face: number, v: number])[]) => { for (let i = 2; i < c.length; i++) for (const [f, v] of [c[0]!, c[i - 1]!, c[i]!]) { const p = own[f]!.get(v)!, n = N[f]!; pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); } };
  const over = new Map(faces.flatMap((f, k) => f.map((v, i) => [`${v} ${f[(i + 1) % f.length]!}`, k] as const)));
  faces.forEach((f, k) => {
    fan(f.map((v) => [k, v] as const));
    f.forEach((a, i) => { const b = f[(i + 1) % f.length]!; if (a < b) { const g = over.get(`${b} ${a}`)!; fan([[k, a], [g, a], [g, b], [k, b]]); } });
  });
  for (let v = 0; v < points.length; v++) {
    const round: [number, number][] = [], first = faces.findIndex((f) => f.includes(v));
    for (let k = first; ;) { round.push([k, v]); const f = faces[k]!; k = over.get(`${f[(f.indexOf(v) + 1) % f.length]!} ${v}`)!; if (k === first) break; }
    fan(round.toReversed());
  }
  return made(pos, nor);
}
const BOX = [[0, 1, 2, 3], [5, 4, 7, 6], [1, 5, 6, 2], [4, 0, 3, 7], [3, 2, 6, 7], [4, 5, 1, 0]] as const;
/** How far an edge is rolled over when nobody says: chunky on big things, never past a third of the thinnest side. */
export const edge = (w: number, h: number, d: number): number => Math.min(0.3, Math.min(w, h, d) * 0.3);
/** A box round its middle; `top` draws its upper end in, for things that taper. */
export function softBox(w: number, h: number, d: number, r = edge(w, h, d), top = 1): THREE.BufferGeometry {
  const x = w / 2, y = h / 2, z = d / 2, a = x * top, b = z * top;
  return soft([[-x, -y, z], [x, -y, z], [a, y, b], [-a, y, b], [-x, -y, -z], [x, -y, -z], [a, y, -b], [-a, y, -b]], BOX, r);
}
/** A roof over a footprint of 1 by 1, 1 high, its ridge along x: `ridge` is half the ridge (0.5: two slopes and two gables). */
export const softRoof = (ridge: number, r: number): THREE.BufferGeometry => soft([[-0.5, 0, 0.5], [0.5, 0, 0.5], [ridge, 1, 0], [-ridge, 1, 0], [-0.5, 0, -0.5], [0.5, 0, -0.5]], [[0, 1, 2, 3], [5, 4, 3, 2], [1, 5, 2], [4, 0, 3], [4, 5, 1, 0]], r);

/** A line on the ground with the way out of it at every point. */
export interface Way { x: number; z: number; nx: number; nz: number }
/** A rectangle with round corners, once round and closed, anticlockwise from above. */
export function round(x0: number, x1: number, z0: number, z1: number, r: number, n = 4): Way[] {
  const out: Way[] = [];
  for (const [i, [cx, cz]] of ([[x1 - r, z1 - r], [x1 - r, z0 + r], [x0 + r, z0 + r], [x0 + r, z1 - r]] as const).entries()) for (let k = 0; k <= n; k++) {
    const a = Math.PI / 2 - ((i + k / n) * Math.PI) / 2, nx = Math.cos(a), nz = Math.sin(a);
    out.push({ x: cx + nx * r, z: cz + nz * r, nx, nz });
  }
  return [...out, out[0]!];
}
/** A profile carried along a line: how far out, how high, and which way it faces there. */
export type Profile = readonly (readonly [out: number, up: number, faceOut: number, faceUp: number])[];
export function sweep(line: readonly Way[], profile: Profile): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [];
  const put = (w: Way, [o, y, no, nu]: Profile[number]) => { pos.push(w.x + w.nx * o, y, w.z + w.nz * o); nor.push(w.nx * no, nu, w.nz * no); };
  for (let i = 1; i < line.length; i++) for (let k = 1; k < profile.length; k++) {
    const a = line[i - 1]!, b = line[i]!, p = profile[k - 1]!, q = profile[k]!;
    put(a, p); put(b, p); put(b, q); put(a, p); put(b, q); put(a, q);
  }
  return made(pos, nor);
}
/** The quarter turn from upright to level at the top of a wall `h` high, `e` across (or its foot, `down`). */
const turn = (h: number, e: number, down = false, n = 3): Profile => Array.from({ length: n + 1 }, (_, i) => { const a = ((down ? n - i : i) / n) * (Math.PI / 2), c = Math.cos(a), s = Math.sin(a); return [-e + e * c, down ? e - e * s : h - e + e * s, c, down ? -s : s] as const; });
/** A flat top (or underside) inside a line, `inset` in from it. */
function lid(line: readonly Way[], y: number, inset: number, up = true): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], n = line.length - 1, cx = line.slice(0, n).reduce((s, w) => s + w.x, 0) / n, cz = line.slice(0, n).reduce((s, w) => s + w.z, 0) / n, at = (w: Way) => [w.x - w.nx * inset, y, w.z - w.nz * inset] as const;
  for (let i = 1; i <= n; i++) { const a = at(line[i - 1]!), b = at(line[i]!); pos.push(cx, y, cz, ...(up ? a : b), ...(up ? b : a)); for (let k = 0; k < 3; k++) nor.push(0, up ? 1 : -1, 0); }
  return made(pos, nor);
}
const joined = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const all = (k: string) => parts.flatMap((g) => Array.from(g.getAttribute(k).array)), g = made(all("position"), all("normal"));
  for (const p of parts) p.dispose();
  return g;
};
/** A slab with round corners in plan (`r`) and a rolled rim (`e`), standing on y 0 round its middle: tops, rugs, cushions, plinths. */
export function pad(w: number, h: number, d: number, r: number, e = Math.min(h * 0.45, r)): THREE.BufferGeometry {
  const line = round(-w / 2, w / 2, -d / 2, d / 2, r);
  return joined([sweep(line, [...turn(h, e, true), ...turn(h, e)]), lid(line, h, e), lid(line, 0, e, false)]);
}
/** A rim standing on a line: up outside, over in a round, down inside; `t` thick. */
export const rim = (y: number, h: number, t: number): Profile => { const r = t / 2; return [[0, y, 1, 0], ...Array.from({ length: 5 }, (_, i) => { const a = (i / 4) * Math.PI, c = Math.cos(a), s = Math.sin(a); return [-r + r * c, y + h - r + r * s, c, s] as const; }), [-t, y, -1, 0]]; };
/** Half a pipe laid along a wall, `h` high and standing `out` from it. */
export const bead = (y: number, h: number, out: number): Profile => Array.from({ length: 5 }, (_, i) => { const a = -Math.PI / 2 + (i / 4) * Math.PI, c = Math.cos(a), s = Math.sin(a); return [out * c, y + h / 2 + (h / 2) * s, c, s] as const; });

export type Bump = readonly [x: number, y: number, z: number, r: number];
/** Balls pressed into one smooth lump. The origin has to lie inside every one of them. */
export function blob(bumps: readonly Bump[], detail: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute("position"), d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const, v = new THREE.Vector3();
  const at = (w: THREE.Vector3, o: THREE.Vector3) => {
    v.copy(w).normalize();
    let sum = 0;
    for (const [x, y, z, r] of bumps) { const t = v.x * x + v.y * y + v.z * z; sum += (t + Math.sqrt(Math.max(0, r * r - (x * x + y * y + z * z) + t * t))) ** 12; }
    return o.copy(v).multiplyScalar(sum ** (1 / 12));
  };
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    a.set(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(); b.copy(d).cross(a);
    at(d, q[0]); at(a.multiplyScalar(0.02).add(d), q[1]); at(b.multiplyScalar(0.02).add(d), q[2]);
    pos.push(q[0].x, q[0].y, q[0].z);
    a.copy(q[1]).sub(q[0]).cross(b.copy(q[2]).sub(q[0])).normalize(); nor.push(a.x, a.y, a.z);
  }
  g.dispose();
  return made(pos, nor);
}

/** A fat strand along `at` (0 to 1): `wide` and `thick` are its half width and half thickness on the way; it lies flat, `side` across. */
export function strand(at: (t: number) => V3, side: V3, wide: (t: number) => number, thick: (t: number) => number, steps = 6, around = 8): THREE.BufferGeometry {
  const pos: number[] = [], ix: number[] = [], S = new THREE.Vector3(...side).normalize(), t0 = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = at(t), a = at(Math.max(0, t - 0.02)), b = at(Math.min(1, t + 0.02));
    up.copy(t0.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()).cross(S).normalize();
    for (let k = 0; k < around; k++) { const q = (k / around) * Math.PI * 2, u = Math.cos(q) * wide(t), v = Math.sin(q) * thick(t); pos.push(p[0] + S.x * u + up.x * v, p[1] + S.y * u + up.y * v, p[2] + S.z * u + up.z * v); }
    if (i) for (let k = 0; k < around; k++) { const a0 = (i - 1) * around + k, a1 = (i - 1) * around + ((k + 1) % around), b0 = a0 + around, b1 = a1 + around; ix.push(a0, b0, b1, a0, b1, a1); }
  }
  // Both ends close to a point.
  for (const [i, p] of [[0, at(0)], [steps, at(1)]] as const) { const m = pos.length / 3; pos.push(...p); for (let k = 0; k < around; k++) { const a = i * around + k, b = i * around + ((k + 1) % around); if (i) ix.push(a, m, b); else ix.push(a, b, m); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals();
  return g;
}
/** A thick leaf rising `tall` and reaching `out` towards `turn`, bent over at its tip. */
export const fatLeaf = (turnTo: number, tall: number, out: number, wide: number, droop = 0.25): THREE.BufferGeometry => {
  const c = Math.cos(turnTo), s = Math.sin(turnTo), belly = (t: number) => 0.12 + 0.88 * Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.9) ** 0.85);
  return strand((t) => { const r = out * t ** 1.4; return [c * r, tall * (1.5 * t - 0.5 * t * t - droop * t ** 4), s * r]; }, [-s, 0, c], (t) => (wide / 2) * belly(t), (t) => wide * 0.16 * belly(t), 7, 8);
};
