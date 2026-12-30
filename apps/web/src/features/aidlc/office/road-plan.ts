import * as THREE from "three";
import { TOWER } from "../office-layout";

/**
 * Where the roads of the tower's neighbourhood run (PRD §12.12.7a): measured on OpenStreetMap and checked on satellite pictures
 * of 2023 and 2025, moved with the slimmer tower like its neighbours (city.ts). x runs north, z east, heights are above the
 * street. Traffic keeps left: the carriageway next to the tower runs west, the far one east. Pure: no scene, no page.
 */
export type P3 = readonly [x: number, h: number, z: number];
export const GROUND = TOWER.street;
/** The road's strip, and how far its surface lies above the street's ground. */
export const ROAD = { x0: 36, x1: 54 }, TOP = 0.1;
/** The kerbs of the two carriageways, south to north; between them the median with the busway's ramp and the station. */
export const KERB = { s0: 35.2, s1: 41.2, n0: 48.2, n1: 54.6 } as const;
/** The station's floor between the carriageways, and its roof. */
export const STATION = { x0: 43.5, x1: 47.7, z0: 47, z1: 101, floor: 0.95, eaves: 4.5 } as const;

const at3 = (a: P3) => new THREE.Vector3(a[0], a[1], a[2]);
/** A smooth way through points, measured in metres from its start. */
export class Path {
  readonly len: number;
  private readonly p: Float32Array;
  constructor(points: readonly P3[], private readonly step = 2) {
    const c = new THREE.CatmullRomCurve3(points.map(at3), false, "centripetal"), n = (points.length - 1) * 24, fine = Array.from({ length: n + 1 }, (_, i) => c.getPoint(i / n));
    const run = [0];
    for (let i = 1; i <= n; i++) run.push(run[i - 1]! + fine[i]!.distanceTo(fine[i - 1]!));
    this.len = run[n]!;
    const m = Math.ceil(this.len / step) + 1;
    this.p = new Float32Array(m * 3);
    for (let i = 0, k = 1; i < m; i++) {
      const d = Math.min(this.len, i * step);
      while (k < n && run[k]! < d) k++;
      const q = fine[k - 1]!.clone().lerp(fine[k]!, (d - run[k - 1]!) / (run[k]! - run[k - 1]! || 1));
      // The curve may dip a little under the street where a ramp begins.
      this.p.set([q.x, Math.max(0, q.y), q.z], i * 3);
    }
  }
  /** The point `s` metres along, `side` metres to the left of the way. */
  at(s: number, out: THREE.Vector3, side = 0): THREE.Vector3 {
    const { p, step } = this, last = p.length / 3 - 1, d = Math.max(0, Math.min(this.len, s)) / step, i = Math.min(last - 1, Math.floor(d)), a = i * 3, b = a + 3;
    const u = Math.min(1, i === last - 1 ? (Math.max(0, Math.min(this.len, s)) - i * step) / (this.len - i * step || 1) : d - i), dx = p[b]! - p[a]!, dz = p[b + 2]! - p[a + 2]!, l = Math.hypot(dx, dz) || 1;
    return out.set(p[a]! + dx * u + (dz / l) * side, p[a + 1]! + (p[b + 1]! - p[a + 1]!) * u, p[a + 2]! + dz * u - (dx / l) * side);
  }
  /** How far along the way first comes to this z. */
  toZ(z: number): number {
    const { p, step } = this, n = p.length / 3;
    for (let i = 1; i < n; i++) { const a = p[i * 3 - 1]!, b = p[i * 3 + 2]!; if ((a - z) * (b - z) <= 0 && a !== b) return Math.min(this.len, (i - 1 + (z - a) / (b - a)) * step); }
    return z === p[2]! ? 0 : this.len;
  }
  /** Points along the way, `side` metres to its left, to build another way from. */
  points(side = 0, every = 10): P3[] {
    const v = new THREE.Vector3(), n = Math.max(1, Math.round(this.len / every));
    return Array.from({ length: n + 1 }, (_, i): P3 => { this.at((i / n) * this.len, v, side); return [v.x, v.y, v.z]; });
  }
}

/** The busway of corridor 13: its two ramps come down west of the tower, joined into one deck farther west. */
export const WESTBOUND = new Path([[44.5, 0, 12], [44.5, 0.25, 0], [44.5, 1.5, -26], [44.5, 5.6, -112], [44.5, 10.3, -205], [45, 11.7, -232], [47.5, 12.7, -248], [53.5, 13.8, -276], [56, 14, -296]]);
export const EASTBOUND = new Path([[61, 14, -296], [59.4, 13.3, -262], [58.7, 10.2, -205], [58, 4.6, -112], [57.6, 1.5, -58], [57.5, 0.25, -41], [57.5, 0, -30]]);
export const JOINED = new Path([[58.5, 14, -296], [58.7, 14, -400], [62, 14, -900]]);
/** The cars' concrete flyover: it takes the eastbound carriageway up beside the station, over Gatot Subroto and down again. */
export const FLYOVER = new Path([[51.6, 0, 58], [51.6, 0.35, 68], [51.6, 2.9, 97], [51.8, 3.9, 109], [53.5, 4.8, 120], [62.5, 6.9, 160], [69.5, 7.6, 195], [70.5, 7.6, 218], [69.5, 7.6, 241], [66.5, 7.5, 259], [61.5, 7.1, 281], [51.5, 5.4, 306], [37.5, 2.9, 336], [27.5, 0.8, 360], [21.5, 0, 376], [14, 0, 398]]);
/** The road on the ground north of it, to Gatot Subroto, and the way back under the flyover to the station. */
export const LINK = new Path([[54.6, 0, 14], [56.6, 0, 28], [57.9, 0, 45], [58.7, 0, 62], [60, 0, 76], [62.5, 0, 90], [68, 0, 99], [76, 0, 103.5], [88, 0, 105.5], [102, 0, 104.5], [128, 0, 101], [150, 0, 94], [168, 0, 83], [182, 0, 68], [199, 0, 44], [219.6, 0, 14], [267, 0, -55], [337, 0, -157]]);
export const LOOP = new Path([[62.5, 0, 90], [65.5, 0, 100], [73.5, 0, 116], [76.5, 0, 126], [73.5, 0, 138], [65.5, 0, 144], [56.5, 0, 145], [50.5, 0, 140], [48.5, 0, 133], [42.5, 0, 112]]);
/** Gatot Subroto, the wide road that crosses behind the high-rises. */
export const GATSU = new Path([[620, 0, -540], [290, 0, -60], [168, 0, 117], [85, 0, 248], [26, 0, 413], [-30, 0, 640]], 6);
export const WIDTH = { ramp: 5, joined: 10, flyover: 6.8, link: 5.6, loop: 6.4, gatsu: 44 } as const;

const near = (way: Path, half: number, every: number) => {
  const pts = way.points(0, every), reach = half + every / 2, xs = pts.map((p) => p[0]), zs = pts.map((p) => p[2]), [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return (x: number, z: number, m: number) => { const r = reach + m; return x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r && pts.some(([px, , pz]) => Math.hypot(x - px, z - pz) < r); };
};
const WAYS = [near(GATSU, 26, 12), near(FLYOVER, WIDTH.flyover / 2, 4), near(LINK, WIDTH.link / 2, 4), near(LOOP, WIDTH.loop / 2, 4), near(EASTBOUND, WIDTH.ramp / 2, 4)];
/** Whether a road, a ramp or a deck takes this place, with `m` metres to spare: nothing else may stand there. */
export const onRoad = (x: number, z: number, m = 0): boolean => (x > KERB.s0 - m && x < KERB.n1 + m) || WAYS.some((w) => w(x, z, m));
