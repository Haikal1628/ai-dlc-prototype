import * as THREE from "three";
import { bump, clamp, gridFaces, gridNormals, mix, noise, smooth, type P3 } from "./mold";

/**
 * Arms and legs (PRD §12.12.6: one shape without seams, bent at the elbow and the knee). A limb is a root, a target and the
 * way its middle joint points; the bones keep their length unless a target is out of reach. What is worn on it are
 * layers over the same line: the trouser legs, the sleeves, the bare arm. Each layer is one mesh for both sides, its points
 * moved in place, with folds that press up inside a bend.
 */
interface Line { root: P3; joint: P3; end: P3; /** Which way the joint points, square to the limb. */ out: P3; bend: number }

/** The middle joint of a limb of `l0` + `l1` from `root` to `end`, on the side of `hint`; `rest` decides where a straight limb would bend. */
export function solve(root: P3, end: P3, hint: P3, rest: P3, l0: number, l1: number): Line {
  let dx = end[0] - root[0], dy = end[1] - root[1], dz = end[2] - root[2];
  const far = Math.hypot(dx, dy, dz) || 1e-6, k = Math.max(1, far / ((l0 + l1) * 0.9995)), a0 = l0 * k, a1 = l1 * k, d = Math.max(far, Math.abs(a0 - a1) + 1e-4);
  dx /= far; dy /= far; dz /= far;
  const hx = hint[0] - root[0], hy = hint[1] - root[1], hz = hint[2] - root[2], on = hx * dx + hy * dy + hz * dz, ro = rest[0] * dx + rest[1] * dy + rest[2] * dz;
  let ox = hx - on * dx + (rest[0] - ro * dx) * 0.03, oy = hy - on * dy + (rest[1] - ro * dy) * 0.03, oz = hz - on * dz + (rest[2] - ro * dz) * 0.03;
  const o = Math.hypot(ox, oy, oz) || 1; ox /= o; oy /= o; oz /= o;
  const x = (d * d + a0 * a0 - a1 * a1) / (2 * d), h = Math.sqrt(Math.max(0, a0 * a0 - x * x));
  return { root, joint: [root[0] + dx * x + ox * h, root[1] + dy * x + oy * h, root[2] + dz * x + oz * h], end, out: [ox, oy, oz], bend: Math.PI - Math.acos(clamp((a0 * a0 + a1 * a1 - d * d) / (2 * a0 * a1), -1, 1)) };
}

/** What a layer is, by how far along the limb (0 to 1) and round it (0 where the joint points, a quarter turn to the outside). */
export interface Layer {
  from: number; to: number; along: number; around: number;
  /** Half its thickness there. */
  r(t: number, a: number): number;
  /** How much more it stands off there when the limb is bent double. */
  fold?(t: number, a: number): number;
  /** Closed with a round end at the root (a shoulder, a hip). */
  cap?: boolean;
  /** Sewn to the trunk instead: where on it this side lies, by the angle and by how high (0 where it leaves the trunk, 1 at the waist), in the trunk's own frame, and how far down the limb it has become round; `under`: how far ahead it may come there beneath a jacket, when it doesn't sit. */
  seat?: { at(side: -1 | 1, a: number, high: number): P3; to: number; under?(x: number, y: number): number };
  /** Its end turned in as far as what comes out of it, so nobody sees through: a hem, a cuff. */
  hem?: boolean;
  uv: [number, number];
  colour(t: number, a: number): THREE.Color;
}
const CAP = 5, SEAT = 8, WAIST = 5;
/** How the trunk stands: its origin and its lean. */
export interface Stance { y: number; z: number; lean: number }
/** One layer on both arms or both legs. */
export function layer(L: Layer, joint: number) {
  const { around: nu, along } = L, first = L.seat ? WAIST + SEAT : L.cap ? CAP : 0, start = L.seat?.to ?? L.from, nv = first + along + (L.hem ? 1 : 0), W = nu + 1, N = W * (nv + 1);
  const pos = new Float32Array(N * 6), nor = new Float32Array(N * 6), uv = new Float32Array(N * 4), col = new Float32Array(N * 6), R = new Float32Array(N), fold = new Float32Array(N), T = new Float32Array(nv + 1), cos = new Float32Array(W), sin = new Float32Array(W), idx: number[] = [];
  // Closer together at the joint, where it bends.
  const spread = (q: number) => { const t = mix(start, L.to, q); return t + 0.09 * Math.sin((t - joint) * Math.PI * 2) * -1 * smooth(0, 0.12, t - start) * smooth(0, 0.12, L.to - t); };
  for (let i = 0; i <= nu; i++) { cos[i] = Math.cos(i / nu * Math.PI * 2); sin[i] = Math.sin(i / nu * Math.PI * 2); }
  for (let j = 0; j <= nv; j++) {
    const t = j < first ? start : j > first + along ? L.to : spread((j - first) / along);
    T[j] = t;
    for (let i = 0; i <= nu; i++) {
      const o = j * W + i, a = i / nu * Math.PI * 2, inside = j > first + along, c = L.colour(t, a), dim = inside ? 0.45 : 1;
      R[o] = L.r(t, a) * (inside ? 0.42 : 1); fold[o] = j < first ? 0 : L.fold?.(t, a) ?? 0;
      for (const s of [0, N]) { col[(s + o) * 3] = c.r * dim; col[(s + o) * 3 + 1] = c.g * dim; col[(s + o) * 3 + 2] = c.b * dim; uv[(s + o) * 2] = i / nu * L.uv[0]; uv[(s + o) * 2 + 1] = t * L.uv[1] + (j < first ? (j - first) * (L.seat ? start * L.uv[1] / SEAT : 0.032 * L.uv[1]) : 0); }
    }
  }
  gridFaces(idx, 0, nu, nv, true); gridFaces(idx, N, nu, nv, false);
  const geo = new THREE.BufferGeometry(), P = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage), M = new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position", P); geo.setAttribute("normal", M); geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); geo.setIndex(idx);
  // Wherever the limbs go, they stay within reach of the body: no need to measure them again each frame.
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 1.7);
  // Row by row from the waist down to where it leaves the trunk: one cloth, so nothing shows where the leg begins.
  const sewnOn = (side: -1 | 1) => Array.from({ length: (WAIST + 1) * W }, (_, n) => L.seat!.at(side, (n % W) / nu * Math.PI * 2, 1 - Math.floor(n / W) / WAIST));
  const seats = L.seat && { [-1]: sewnOn(-1), 1: sewnOn(1) };
  /** Lay it along the limb of one side, `on` the trunk as it stands. */
  const bend = (side: -1 | 1, { root, joint: k, end, out, bend: b }: Line, on: Stance) => {
    const at = side < 0 ? 0 : N, l0 = Math.hypot(k[0] - root[0], k[1] - root[1], k[2] - root[2]), l1 = Math.hypot(end[0] - k[0], end[1] - k[1], end[2] - k[2]), len = l0 + l1;
    const ax = (k[0] - root[0]) / l0, ay = (k[1] - root[1]) / l0, az = (k[2] - root[2]) / l0, bx = (end[0] - k[0]) / l1, by = (end[1] - k[1]) / l1, bz = (end[2] - k[2]) / l1, cut = Math.min(l0, l1) * 0.27, tight = b / 2.4;
    // Square to the plane it bends in, the same all along it.
    let sx = ay * out[2] - az * out[1], sy = az * out[0] - ax * out[2], sz = ax * out[1] - ay * out[0];
    const sn = Math.hypot(sx, sy, sz) || 1; sx = sx / sn * side; sy = sy / sn * side; sz = sz / sn * side;
    for (let j = 0; j <= nv; j++) {
      const d = T[j]! * len - l0;
      let x, y, z, tx, ty, tz;
      if (d <= -cut) { x = k[0] + ax * d; y = k[1] + ay * d; z = k[2] + az * d; tx = ax; ty = ay; tz = az; }
      else if (d >= cut) { x = k[0] + bx * d; y = k[1] + by * d; z = k[2] + bz * d; tx = bx; ty = by; tz = bz; }
      else {
        const u = (d + cut) / (2 * cut), p = -cut * (1 - u) * (1 - u), q = cut * u * u;
        x = k[0] + ax * p + bx * q; y = k[1] + ay * p + by * q; z = k[2] + az * p + bz * q; tx = mix(ax, bx, u); ty = mix(ay, by, u); tz = mix(az, bz, u);
        const n = Math.hypot(tx, ty, tz) || 1; tx /= n; ty /= n; tz /= n;
      }
      // Where the joint points, square to the limb here.
      const nx = (sy * tz - sz * ty) * side, ny = (sz * tx - sx * tz) * side, nz = (sx * ty - sy * tx) * side;
      let ring = 1;
      if (j < first && !seats) { const f = j / first * Math.PI / 2, r = R[j * W]!; ring = Math.sin(f); const back = -Math.cos(f) * r; x += tx * back; y += ty * back; z += tz * back; }
      if (j > first + along) { x -= tx * 0.02; y -= ty * 0.02; z -= tz * 0.02; }
      for (let i = 0; i <= nu; i++) {
        const o = j * W + i, r = (R[o]! + fold[o]! * tight) * ring, c = cos[i]! * r, s = sin[i]! * r, w = (at + o) * 3;
        pos[w] = x + nx * c + sx * s; pos[w + 1] = y + ny * c + sy * s; pos[w + 2] = z + nz * c + sz * s;
      }
    }
    // From the trunk down to the first round part, leaving along the one and arriving along the other.
    if (seats) {
      const cl = Math.cos(on.lean), sl = Math.sin(on.lean), r = at + first * W, reach = 0.55 * T[first]! * len;
      for (let i = 0; i <= nu; i++) {
        for (let j = 0; j < WAIST; j++) { const p = seats[side][j * W + i]!, w = (at + j * W + i) * 3; pos[w] = p[0]; pos[w + 1] = on.y + p[1] * cl + p[2] * sl; pos[w + 2] = on.z - p[1] * sl + p[2] * cl; }
        const [sx0, sy0, sz0] = seats[side][WAIST * W + i]!, y0 = on.y + sy0 * cl + sz0 * sl, z0 = on.z - sy0 * sl + sz0 * cl, e = (r + i) * 3;
        for (let j = WAIST; j < first; j++) {
          const u = (j - WAIST) / SEAT, u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2, w = (at + j * W + i) * 3;
          pos[w] = sx0 * h0 + pos[e]! * h2 + ax * reach * h3; pos[w + 1] = y0 * h0 - reach * h1 * cl + pos[e + 1]! * h2 + ay * reach * h3; pos[w + 2] = z0 * h0 + reach * h1 * sl + pos[e + 2]! * h2 + az * reach * h3;
        }
      }
    }
    const stands = L.seat?.under ? 1 - smooth(0.45, 0.8, -az) : 0;
    if (stands > 0) {
      const cl = Math.cos(on.lean), sl = Math.sin(on.lean);
      for (let w = at * 3, to = (at + W * (first + (along >> 1))) * 3; w < to; w += 3) {
        const dy = pos[w + 1]! - on.y, dz = pos[w + 2]! - on.z, y = dy * cl - dz * sl, z = dy * sl + dz * cl, d = (L.seat!.under!(pos[w]!, y) - z) * stands;
        if (d > 0) { pos[w + 1] = pos[w + 1]! + d * sl; pos[w + 2] = pos[w + 2]! + d * cl; }
      }
    }
    // Thighs press together, they don't go into each other: each keeps to its own side.
    if (seats) for (let w = at * 3, to = (at + W * (first + (along >> 2))) * 3; w < to; w += 3) if (pos[w]! * side < 0) pos[w] = 0;
    gridNormals(pos, nor, at * 3, nu, nv, true, side < 0);
    // Where the two legs share a line down the middle they are lit as one cloth.
    if (seats) for (let o = 0; o < (WAIST + 1) * W; o++) if (Math.abs(seats[side][o]![0]) < 1e-5) {
      const w = (at + o) * 3, n = Math.hypot(nor[w + 1]!, nor[w + 2]!);
      if (n > 1e-4) { nor[w] = 0; nor[w + 1] = nor[w + 1]! / n; nor[w + 2] = nor[w + 2]! / n; }
    }
    P.needsUpdate = M.needsUpdate = true;
  };
  return { geo, bend };
}

/** Folds of cloth at a joint: ridges across the inside of the bend, slack above the hem. */
export function creases(joint: number, seed: number, still: number, bent: number) {
  return {
    still: (t: number, a: number) => still * 0.6 * (0.7 * noise(Math.cos(a) * 1.9 + seed, t * 7 + Math.sin(a) * 0.9, Math.sin(a) * 1.9) + 0.45 * noise(Math.cos(a) * 1.7, t * 17 + seed + Math.cos(a) * 1.4, Math.sin(a) * 1.7)) * smooth(0.02, 0.14, t),
    bent: (t: number, a: number) => bent * (bump(t, joint, 0.13) * (0.5 - 0.5 * Math.cos(a)) * (0.7 + 0.9 * Math.cos((t - joint) * 62 + Math.sin(a) * 0.8 + seed)) + 1.15 * bump(t, joint, 0.055) * Math.max(0, Math.cos(a)) ** 2),
  };
}
