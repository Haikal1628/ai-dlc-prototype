import * as THREE from "three";
import { blob, strand, type Bump } from "./clay-city";
import { Heap } from "./heap";
import { seeded, STREET, type Town } from "./town";

/**
 * Trees outside, as if pinched from clay: a stout trunk and a crown of a few balls pressed into one smooth lump. A few
 * shapes are made and planted many times, each time turned, sized and in one of four plain greens.
 */
export type Kind = "shade" | "round" | "shrub";
export interface Planted { x: number; z: number; /** Height in metres. */ h: number; kind: Kind; /** 0 fresh green to 1 dark. */ tone: number; /** Metres above the street it stands on. */ y?: number }
/** For a tree one metre high: its crown's middle, half width and half height, the balls round that middle, and its trunk's radius. */
interface Shape { mid: number; wide: number; deep: number; balls: number; trunk: number }
const SHAPES: Record<Kind, Shape> = {
  shade: { mid: 0.66, wide: 0.46, deep: 0.36, balls: 6, trunk: 0.05 },
  round: { mid: 0.65, wide: 0.33, deep: 0.36, balls: 3, trunk: 0.035 },
  shrub: { mid: 0.42, wide: 0.62, deep: 0.58, balls: 4, trunk: 0 },
};
const GREEN = [0xa9dd6c, 0x86cf6a, 0x63bd68, 0x47a66b] as const, BARK = 0xb07f58;

/** One tree, a metre high, its foot at 0: the crown white, for its own green, and the trunk. */
function grow({ mid, wide, deep, balls, trunk }: Shape, rnd: () => number, detail: number): { crown: THREE.BufferGeometry; wood: THREE.BufferGeometry | null } {
  const bumps: Bump[] = [[0, 0.12, 0, 0.8]];
  for (let i = 0; i < balls; i++) { const a = (i / balls) * Math.PI * 2 + rnd() * 0.5, far = 0.4 + rnd() * 0.1; bumps.push([Math.cos(a) * far, -0.12 + (i % 2) * 0.3 + rnd() * 0.1, Math.sin(a) * far, 0.6 + rnd() * 0.08]); }
  const crown = blob(bumps, detail).scale(wide, deep, wide).translate(0, mid, 0);
  return { crown, wood: trunk ? new THREE.CylinderGeometry(trunk * 0.8, trunk * 1.35, mid, detail > 1 ? 9 : 5, 1, true).translate(0, mid / 2, 0) : null };
}

/** Plants them all; the ones past `near` metres from the tower are plainer lumps. */
export function plantTrees(town: Town, trees: readonly Planted[], near = 80): void {
  const { clay, many, c } = town, rnd = seeded(23);
  for (const kind of Object.keys(SHAPES) as Kind[]) for (const far of [0, 1, 2]) {
    const all = trees.filter((t) => { const d = Math.hypot(t.x, t.z); return t.kind === kind && (d > near * 2.5 ? 2 : d > near ? 1 : 0) === far; }), makes = far || kind === "shrub" ? 1 : 2;
    for (let make = 0; make < makes; make++) {
      const own = all.filter((_, i) => i % makes === make);
      if (!own.length) continue;
      const { crown, wood } = grow(SHAPES[kind], seeded(500 + make * 31 + kind.length * 7), [4, 2, 1][far]!), turns = own.map(() => [rnd() * 6.3, 0.95 + rnd() * 0.25] as const);
      const set = (o: THREE.Object3D, i: number) => { const t = own[i]!, [turn, fat] = turns[i]!; o.position.set(t.x, STREET + (t.y ?? 0), t.z); o.rotation.y = turn; o.scale.set(t.h * fat, t.h, t.h * fat); };
      if (wood) many(wood, clay, own.length, (o, i, k) => { set(o, i); k.setHex(c(BARK)); }, !far);
      many(crown, clay, own.length, (o, i, k) => { set(o, i); k.setHex(c(GREEN[Math.max(0, Math.min(3, Math.floor(own[i]!.tone * 4)))]!)); });
    }
  }
}

/** Palms: a stout trunk and seven fat fronds that arch over. */
export function plantPalms({ clay, many, c }: Town, palms: readonly (readonly [x: number, z: number, h: number])[]): void {
  const head = new Heap();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), long = 2.6;
    head.add(strand((t) => [x * long * t, 1.5 * t - 2.5 * t * t, z * long * t], [-z, 0, x], (t) => 0.12 + 0.42 * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.05)), (t) => 0.05 + 0.11 * Math.sin(Math.PI * t), 8, 8));
  }
  many(head.geometry(), clay, palms.length, (o, i, k) => { const [x, z, h] = palms[i]!; o.position.set(x, STREET + h - 0.1, z); o.rotation.y = i * 1.9; k.setHex(c(GREEN[2])); });
  many(new THREE.CylinderGeometry(0.2, 0.34, 1, 12).translate(0, 0.5, 0), clay, palms.length, (o, i, k) => { const [x, z, h] = palms[i]!; o.position.set(x, STREET, z); o.scale.y = h; k.setHex(c(0xc99a6c)); });
}
