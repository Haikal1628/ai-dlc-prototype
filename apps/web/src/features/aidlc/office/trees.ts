import * as THREE from "three";
import { Sheet, once } from "./paint";
import { outdoor } from "./sky";
import { leaf, seeded, STREET, type Town } from "./town";

/**
 * Trees outside: a trunk that forks into branches, and leaves in clusters on their ends. A cluster is a handful of flat cards
 * with a sprig of leaves painted on them, turned every way and lit as the round crown they belong to, over a dark heart that
 * keeps the sky from showing through. A few shapes are made and planted many times, each time turned, sized and toned anew.
 */
export type Kind = "shade" | "round" | "shrub";
export interface Planted { x: number; z: number; /** Height in metres. */ h: number; kind: Kind; /** 0 fresh green to 1 dark. */ tone: number; /** Metres above the street it stands on. */ y?: number }
interface Shape { /** Crown: how wide (its radius) and how deep (half its height), for a tree one metre high. */ wide: number; deep: number; trunk: number; clusters: number; cards: number; size: number }
const SHAPES: Record<Kind, Shape> = {
  shade: { wide: 0.46, deep: 0.27, trunk: 0.03, clusters: 11, cards: 11, size: 0.31 },
  round: { wide: 0.31, deep: 0.27, trunk: 0.018, clusters: 9, cards: 10, size: 0.27 },
  shrub: { wide: 0.6, deep: 0.42, trunk: 0.02, clusters: 5, cards: 8, size: 0.62 },
};
const UP = new THREE.Vector3(0, 1, 0);

interface Grown { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry }
/** One tree, a metre high, its foot at 0; `lean` cards for the ones seen only from far away. */
function grow({ wide, deep, trunk, clusters, cards, size }: Shape, rnd: () => number, far: boolean): Grown {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], rgb: number[] = [];
  const wood = { pos: [] as number[], nor: [] as number[], uv: [] as number[] };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3();
  /** A round, tapering piece of wood from one point to another. */
  const limb = (from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, n: number) => {
    d.copy(to).sub(from); const long = d.length(); d.normalize();
    side.set(d.y > 0.95 ? 1 : 0, d.y > 0.95 ? 0 : 1, 0).cross(d).normalize(); out.copy(d).cross(side);
    const ring = (i: number, end: boolean) => { const t = (i / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), at = end ? to : from, r = end ? r1 : r0; return [at.x + (side.x * c + out.x * s) * r, at.y + (side.y * c + out.y * s) * r, at.z + (side.z * c + out.z * s) * r, side.x * c + out.x * s, side.y * c + out.y * s, side.z * c + out.z * s, i / n, end ? long * 6 : 0]; };
    for (let i = 0; i < n; i++) for (const q of [ring(i, false), ring(i, true), ring(i + 1, true), ring(i, false), ring(i + 1, true), ring(i + 1, false)]) { wood.pos.push(q[0]!, q[1]!, q[2]!); wood.nor.push(q[3]!, q[4]!, q[5]!); wood.uv.push(q[6]! * 2, q[7]!); }
  };
  const mid = 1 - deep, fork = new THREE.Vector3((rnd() - 0.5) * 0.05, mid - deep * 0.95, (rnd() - 0.5) * 0.05), knee = new THREE.Vector3((rnd() - 0.5) * 0.04, fork.y * 0.5, (rnd() - 0.5) * 0.04);
  limb(a.set(0, 0, 0), knee, trunk * 1.35, trunk, far ? 4 : 7); limb(knee, fork, trunk, trunk * 0.82, far ? 4 : 7);
  const ends: THREE.Vector3[] = [], many = far ? Math.ceil(clusters * 0.55) : clusters;
  for (let i = 0; i < many; i++) {
    // The golden angle spreads them round; the first ones low and wide, the last on top.
    const t = i * 2.4 + rnd() * 0.7, k = i / (many - 1 || 1), r = Math.sqrt(1 - (k * 1.25 - 0.35) ** 2) * wide * (0.6 + rnd() * 0.16), e = new THREE.Vector3(Math.cos(t) * r, mid + (k * 1.25 - 0.5) * deep * 0.95, Math.sin(t) * r);
    ends.push(e);
    if (i < (far ? 3 : many)) { b.copy(fork).lerp(e, 0.5); b.y -= 0.02; limb(fork, b, trunk * 0.5, trunk * 0.34, far ? 3 : 4); if (!far) limb(b, e, trunk * 0.34, trunk * 0.14, 3); }
  }
  const heart = new THREE.Vector3(0, mid - deep * 0.25, 0), turn = new THREE.Quaternion(), face = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const point = (p: THREE.Vector3, s: number, t: number) => {
    n.set((p.x - heart.x) / wide, (p.y - heart.y) / deep, (p.z - heart.z) / wide);
    const far2 = Math.min(1.2, n.length()), light = 0.34 + 0.5 * far2 * far2 + 0.24 * Math.max(-0.6, n.y);
    n.normalize().lerp(UP, 0.18).normalize();
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(s, t); rgb.push(light, light, light * 0.94);
  };
  const q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const e of ends) for (let i = 0; i < (far ? 6 : cards); i++) {
    // Each card stands off its cluster's middle, facing any way but mostly outwards.
    const s = size * (far ? 1.55 : 1) * (0.75 + rnd() * 0.5) * 0.5, off = size * 0.62;
    face.set(rnd() - 0.5, rnd() - 0.38, rnd() - 0.5).normalize();
    a.copy(e).addScaledVector(face, off * (0.35 + rnd() * 0.65)); a.y = Math.max(a.y, mid - deep * 1.02);
    face.lerp(d.set(rnd() - 0.5, rnd() - 0.2, rnd() - 0.5), 0.55).normalize();
    turn.setFromUnitVectors(n.set(0, 0, 1), face);
    const spin = rnd() * 6.3;
    u.set(Math.cos(spin), Math.sin(spin), 0).applyQuaternion(turn).multiplyScalar(s); v.set(-Math.sin(spin), Math.cos(spin), 0).applyQuaternion(turn).multiplyScalar(s);
    q[0]!.copy(a).sub(u).sub(v); q[1]!.copy(a).add(u).sub(v); q[2]!.copy(a).add(u).add(v); q[3]!.copy(a).sub(u).add(v);
    for (const [k, x, y] of [[0, 0, 0], [1, 1, 0], [2, 1, 1], [0, 0, 0], [2, 1, 1], [3, 0, 1]] as const) point(q[k]!, x * 0.98 + 0.01, y * 0.98 + 0.01);
  }
  // The dark heart, lumpy like the crown round it; its corner of the picture is solid leaf.
  const lump = new THREE.IcosahedronGeometry(1, 1), lp = lump.getAttribute("position");
  for (let i = 0; i < lp.count; i++) {
    a.fromBufferAttribute(lp, i); const k = 0.64 + 0.1 * Math.sin(a.x * 5 + a.z * 7) + 0.07 * Math.sin(a.y * 9);
    b.set(a.x * wide * k, mid + a.y * deep * k * 0.95, a.z * wide * k);
    pos.push(b.x, b.y, b.z); nor.push(a.x, a.y, a.z); uv.push(0.5 + a.x * 0.06, 0.5 + a.y * 0.06); rgb.push(0.34, 0.36, 0.3);
  }
  lump.dispose();
  const made = (p: number[], no: number[], w: number[], c: number[] | null) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(no, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(w, 2)); if (c) g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); return g; };
  return { wood: made(wood.pos, wood.nor, wood.uv, null), leaves: made(pos, nor, uv, rgb) };
}

/** A sprig: leaves round a middle, the outer ones over the inner, nothing between them. */
function sprig(): Sheet {
  const s = new Sheet(256, 256, [78, 98, 48], 0.7), rnd = seeded(401);
  for (let i = 3; i < s.px.length; i += 4) s.px[i] = 0;
  s.box(116, 116, 24, 24, [96, 116, 60]); for (let y = 108; y < 148; y++) for (let x = 108; x < 148; x++) s.px[(y * 256 + x) * 4 + 3] = 255;
  for (let i = 0; i < 150; i++) {
    const k = 1 - i / 150, t = rnd() * 6.3, r = 104 * Math.sqrt(k) * (0.55 + rnd() * 0.45), light = 0.62 + rnd() * 0.4;
    leaf(s, 128 + Math.cos(t) * r, 128 + Math.sin(t) * r, 40 + rnd() * 16, 14 + rnd() * 5, t + (rnd() - 0.5) * 1.5, [150 * light + rnd() * 18, 176 * light, 88 * light], 0.5);
  }
  return s;
}

export const drawSprig = () => once("sprig", () => ({ map: sprig().map() }));

/** The leaves' own material: cut out along the painted edge, lit from both sides. */
export function leafage(town: Pick<Town, "dark" | "mirror">): THREE.MeshStandardMaterial {
  return outdoor(new THREE.MeshStandardMaterial({ map: drawSprig().map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.78, envMapIntensity: town.dark ? 0.5 : 0.7 }), town.mirror);
}

/** Plants them all; the ones past `near` metres from the tower are made of fewer leaves. */
export function plantTrees(town: Town, trees: readonly Planted[], near = 120): void {
  const leaves = leafage(town), bark = town.of("bark"), rnd = seeded(23);
  for (const kind of Object.keys(SHAPES) as Kind[]) for (const far of [false, true]) {
    const all = trees.filter((t) => t.kind === kind && Math.hypot(t.x, t.z) > near === far), makes = far ? 1 : kind === "shrub" ? 1 : 2;
    for (let make = 0; make < makes; make++) {
      const own = all.filter((_, i) => i % makes === make);
      if (!own.length) continue;
      const { wood, leaves: crown } = grow(SHAPES[kind], seeded(500 + make * 31 + kind.length * 7), far), turns = own.map(() => [rnd() * 6.3, 0.9 + rnd() * 0.22, rnd()] as const);
      const set = (o: THREE.Object3D, i: number) => { const t = own[i]!, [turn, fat] = turns[i]!; o.position.set(t.x, STREET + (t.y ?? 0), t.z); o.rotation.y = turn; o.scale.set(t.h * fat, t.h, t.h * fat); };
      if (kind !== "shrub") town.many(wood, bark, own.length, (o, i, c) => { set(o, i); c.setHex(town.c(0x8a7762)); }, !far); else wood.dispose();
      // Young leaves are yellower, old ones darker and bluer.
      town.many(crown, leaves, own.length, (o, i, c) => { set(o, i); const k = own[i]!.tone, [, , r] = turns[i]!; c.setRGB(0.62 - k * 0.3 + r * 0.08, 0.74 - k * 0.26 + r * 0.05, 0.5 - k * 0.14).multiplyScalar(town.dark ? 0.42 : 1); });
    }
  }
}

/** Palms: a ringed trunk and fronds that arch over, each a rib with a comb of thin leaves on both sides. */
export function plantPalms(town: Town, palms: readonly (readonly [x: number, z: number, h: number])[]): void {
  const pos: number[] = [], nor: number[] = [], rgb: number[] = [], rnd = seeded(61), p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let f = 0; f < 17; f++) {
    const turn = f * 2.4, rise = 0.95 - (f / 17) * 1.15, long = 3 + rnd() * 0.5, c = Math.cos(turn), s = Math.sin(turn);
    /** A point along the rib, `v` to the side of it. */
    const at = (u: number, v: number, drop: number, o: THREE.Vector3) => { const r = u * long * (1 - 0.12 * u), y = rise * u * 1.7 - u * u * 2.3 - drop; return o.set(c * r - s * v, y, s * r + c * v); };
    for (let i = 1; i < 19; i++) for (const sd of [-1, 1]) {
      const u = i / 19, wide = 0.75 * Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.12)), tint = 0.75 + 0.35 * u;
      const tri = [at(u, 0, 0, new THREE.Vector3()), at(u + 0.05, 0, 0, new THREE.Vector3()), at(Math.min(1.08, u + 0.16), sd * wide, 0.28, new THREE.Vector3())];
      p.copy(tri[1]!).sub(tri[0]!).cross(q.copy(tri[2]!).sub(tri[0]!)).normalize(); if (p.y < 0) p.negate();
      for (const t of tri) { pos.push(t.x, t.y, t.z); nor.push(p.x, p.y, p.z); rgb.push(0.36 * tint, 0.5 * tint, 0.2 * tint); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  const green = outdoor(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.7, envMapIntensity: 0.6 }), town.mirror);
  town.many(g, green, palms.length, (o, i, c) => { const [x, z, h] = palms[i]!; o.position.set(x, STREET + h - 0.1, z); o.rotation.y = i * 1.9; o.scale.setScalar(0.85 + (i % 3) * 0.1); if (town.dark) c.setScalar(0.42); });
  town.many(new THREE.CylinderGeometry(0.13, 0.24, 1, 8, 1).translate(0, 0.5, 0), town.of("bark"), palms.length, (o, i, c) => { const [x, z, h] = palms[i]!; o.position.set(x, STREET, z); o.scale.y = h; c.setHex(town.c(0xa3947e)); });
}
