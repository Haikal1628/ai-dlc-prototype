import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * The office's rounded boxes and spheres: each size is made once and worn by every mesh that has it, since most of the
 * office is these and many are alike. Never change a shape from here (turn it, move its points): every mesh that wears it
 * would change along. Turn, move or stretch the mesh.
 */
export interface Shapes {
  box(w: number, h: number, d: number, r: number): THREE.BufferGeometry;
  sphere(r: number, around: number, down: number): THREE.BufferGeometry;
}

export function makeShapes(): Shapes {
  const made = new Map<string, THREE.BufferGeometry>();
  const once = (size: string, make: () => THREE.BufferGeometry) => {
    const had = made.get(size) ?? make();
    made.set(size, had);
    return had;
  };
  return {
    box: (w, h, d, r) => once(`box ${w} ${h} ${d} ${r}`, () => new RoundedBoxGeometry(w, h, d, 2, r)),
    sphere: (r, around, down) => once(`sphere ${r} ${around} ${down}`, () => new THREE.SphereGeometry(r, around, down)),
  };
}
