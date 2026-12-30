import * as THREE from "three";
import { buildCity } from "./city";
import type { Shapes } from "./shapes";
import { STILL, isOutdoor, outdoor } from "./sky";
import { buildTower, type Skins } from "./tower";

/**
 * Around the office: the floors above ours are off so the room shows (the intro alone shows them, tower-top.ts); the tower goes on below (tower.ts) and stands in
 * its real neighbourhood (city.ts). Life outside is never about the run: traffic, buses, a few pigeons.
 */
export interface Kit extends Shapes {
  s: THREE.Scene;
  M: (c: number, o?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
  E: (c: number, i?: number) => THREE.MeshStandardMaterial;
  rb: (w: number, h: number, d: number, r?: number) => THREE.BufferGeometry;
  put: (p: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx?: number, ry?: number, rz?: number) => THREE.Mesh;
  G: (x?: number, y?: number, z?: number, ry?: number, p?: THREE.Object3D) => THREE.Group;
  dark: boolean;
  /** What glass outside reflects (sky.ts). */
  mirror?: THREE.Texture;
}

/** `far`: with the houses only the drone sees. */
export function buildOutside(kit: Kit, far = false): { tick: (t: number) => void; skins: Skins } {
  const { s, M, G, sphere, dark, mirror } = kit, had = new Set(s.children);
  const skins = buildTower(kit);
  const city = buildCity(kit, far);
  // All of it lies in the sun's still shadow; what throws one leaves the room's shadow alone (sky.ts).
  for (const x of s.children) if (!had.has(x)) x.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.receiveShadow = true;
    if (o.castShadow) o.layers.set(STILL);
    for (const m of [o.material].flat() as THREE.Material[]) {
      if (!(m instanceof THREE.MeshStandardMaterial) || isOutdoor(m)) continue;
      // Rough things take little of the sky's blue, or the whole street turns blue with it.
      if (m.envMapIntensity === 1 && m.roughness > 0.5) m.envMapIntensity = dark ? 1 : 0.55;
      outdoor(m, mirror);
    }
  });
  // A few pigeons: body, head, beak, a fanned tail and two-part wings that flap and glide.
  const bm = (c: number) => M(c, { roughness: 0.85, side: THREE.DoubleSide });
  const shapeGeo = (pts: [number, number][]) => {
    const sh = new THREE.Shape();
    sh.moveTo(pts[0]![0], pts[0]![1]);
    for (const q of pts.slice(1)) sh.lineTo(q[0], q[1]);
    const g = new THREE.ShapeGeometry(sh);
    g.rotateX(Math.PI / 2);
    return g;
  };
  const COL = dark ? { body: 0x8d93a3, belly: 0xb9bdc8, wing: 0xa3a8b5, tip: 0x4a4e5a, head: 0x777d8c, neck: 0x5f9a86 } : { body: 0x8a8f9a, belly: 0xc9ccd3, wing: 0x9ea3ad, tip: 0x3a3d46, head: 0x6f7480, neck: 0x4f8f78 };
  const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, c: number, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, bm(c)); m.position.set(x, y, z); g.add(m); return m; };
  interface Bird { g: THREE.Group; wings: { root: THREE.Group; tipG: THREE.Group; sd: number }[]; i: number }
  const BIRDS: Bird[] = [];
  for (let i = 0; i < 4; i++) {
    const g = G(0, 8, 0);
    g.scale.setScalar(1.5);
    add(g, sphere(0.07, 18, 12), COL.body).scale.set(2.1, 0.82, 0.9);
    add(g, sphere(0.066, 18, 12), COL.belly, 0.01, -0.018, 0).scale.set(1.6, 0.7, 0.85);
    add(g, sphere(0.045, 14, 10), COL.neck, 0.1, 0.022, 0);
    add(g, sphere(0.04, 14, 10), COL.head, 0.14, 0.04, 0);
    add(g, new THREE.ConeGeometry(0.011, 0.04, 8), 0x3a3630, 0.185, 0.035, 0).rotation.z = -Math.PI / 2;
    for (const sd of [-1, 1]) add(g, sphere(0.0075, 8, 6), 0x14120f, 0.16, 0.05, sd * 0.028);
    add(g, shapeGeo([[-0.1, 0.025], [-0.22, 0.06], [-0.24, 0], [-0.22, -0.06], [-0.1, -0.025]]), COL.wing, 0, 0.005, 0);
    add(g, shapeGeo([[-0.205, 0.055], [-0.24, 0.0], [-0.205, -0.055], [-0.225, 0]]), COL.tip, 0, 0.007, 0);
    const wings = [-1, 1].map((sd) => {
      const root = new THREE.Group();
      root.position.set(0.02, 0.025, sd * 0.045); root.rotation.x = -sd * 0.12;
      g.add(root);
      add(root, shapeGeo([[0.055, 0], [0.06, sd * 0.08], [0.05, sd * 0.17], [-0.05, sd * 0.17], [-0.075, sd * 0.08], [-0.07, 0]]), COL.wing);
      for (const [x0, x1] of [[-0.035, -0.022], [-0.058, -0.045]] as const) add(root, shapeGeo([[x1, sd * 0.02], [x1, sd * 0.15], [x0, sd * 0.15], [x0, sd * 0.02]]), COL.tip, 0, 0.002 * -sd, 0);
      const tipG = new THREE.Group();
      tipG.position.z = sd * 0.17;
      root.add(tipG);
      add(tipG, shapeGeo([[0.05, 0], [0.035, sd * 0.09], [-0.02, sd * 0.13], [-0.05, 0]]), COL.wing);
      for (let k = 0; k < 5; k++) {
        const L = 0.1 - k * 0.008, w = 0.012;
        const f = add(tipG, shapeGeo([[w, 0], [w * 0.6, sd * L], [0, sd * (L + 0.008)], [-w * 0.6, sd * L], [-w, 0]]), k < 2 ? COL.wing : COL.tip, 0.03 - k * 0.018, 0.001 * k, sd * 0.08);
        f.rotation.y = sd * (-0.35 + k * 0.17);
      }
      return { root, tipG, sd };
    });
    for (const sd of [-1, 1]) { const ft = add(g, new THREE.CylinderGeometry(0.006, 0.004, 0.05, 6), 0xc0605a, -0.07, -0.045, sd * 0.02); ft.rotation.z = Math.PI / 2 - 0.3; }
    BIRDS.push({ g, wings, i });
  }
  const tick = (T: number) => {
    for (const b of BIRDS) {
      const d = ((T * 2.2 + b.i * 1.7) % 120) - 60, ph = (T + b.i * 1.3) % 4.2, glide = ph > 2.6;
      b.g.position.set(d + 14 + b.i * 0.6, 7 + b.i * 0.45 + (glide ? -0.15 * (ph - 2.6) : 0.12 * Math.sin(T * 9 + b.i)), -d * 0.6 + 14 + b.i * 0.8);
      b.g.rotation.set(0, 0.54, glide ? 0.05 : 0.03 * Math.sin(T * 9));
      const w = T * 9 + b.i, f = glide ? 0.12 : 0.75 * Math.sin(w), f2 = glide ? 0.05 : 0.55 * Math.sin(w - 0.7);
      for (const x of b.wings) { x.root.rotation.x = x.sd * f; x.tipG.rotation.x = x.sd * f2; }
    }
    city(T);
  };
  return { tick, skins };
}
