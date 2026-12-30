import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * The office's rounded boxes and spheres: each size is made once and worn by every mesh that has it, since most of the
 * office is these and many are alike. Never change a shape from here (turn it, move its points): every mesh that wears it
 * would change along. Turn, move or stretch the mesh.
 */
export interface Shapes {
  box(w: number, h: number, d: number, r: number): THREE.BufferGeometry;
  sphere(r: number, around: number, down: number): THREE.BufferGeometry;
  /** A flat piece facing z whose outline is rounded by `r`, more than its thickness could carry: a table top, a screen. */
  slab(w: number, h: number, d: number, r: number): THREE.BufferGeometry;
  /** An outline turned around, [out, up] times `size`: a cup, a pot. */
  lathe(pts: readonly (readonly [number, number])[], size?: number): THREE.BufferGeometry;
}

export function makeShapes(): Shapes {
  const made = new Map<string, THREE.BufferGeometry>();
  const once = (size: string, make: () => THREE.BufferGeometry) => {
    const had = made.get(size) ?? make();
    made.set(size, had);
    return had;
  };
  return {
    box: (w, h, d, r) => once(`box ${w} ${h} ${d} ${r}`, () => new RoundedBoxGeometry(w, h, d, r < 0.05 ? 2 : 3, r)),
    sphere: (r, around, down) => once(`sphere ${r} ${around} ${down}`, () => new THREE.SphereGeometry(r, around, down)),
    slab: (w, h, d, r) => once(`slab ${w} ${h} ${d} ${r}`, () => {
      const e = Math.min(d * 0.45, 0.03, r * 0.8), x = w / 2 - e, y = h / 2 - e, q = Math.min(r - e, x, y), o = new THREE.Shape();
      o.absarc(x - q, y - q, q, 0, Math.PI / 2).absarc(q - x, y - q, q, Math.PI / 2, Math.PI).absarc(q - x, q - y, q, Math.PI, Math.PI * 1.5).absarc(x - q, q - y, q, Math.PI * 1.5, Math.PI * 2);
      const g = new THREE.ExtrudeGeometry(o, { depth: d - 2 * e, bevelThickness: e, bevelSize: e, bevelSegments: 3, curveSegments: 6 });
      g.translate(0, 0, e - d / 2);
      return toCreasedNormals(g, 0.7);
    }),
    lathe: (pts, size = 1) => once(`lathe ${size} ${JSON.stringify(pts)}`, () => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * size, b * size)), size * Math.max(...pts.map(([a]) => a)) > 0.4 ? 56 : 24)),
  };
}
