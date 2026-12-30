import * as THREE from "three";
import { PLACES, type PlaceState } from "../office-idle";
import { CORNERS, type Corner } from "../office-layout";
import type { Pt } from "../office-walk";
import type { Kit } from "./outside";

/**
 * Where someone held up can be put down (PRD §12.12.7a "Drag agent ke kegiatan"), from the approved mockup (tower-k3d7): a
 * ring on the floor at every corner, green where they can go and grey where they can't, a blue one at their own desk, and a
 * shadow under the pointer. The ring under the pointer grows; letting go within a metre of one is letting go over it.
 */
export type Drop = Corner | "desk";
export interface Rings {
  open(desk: Pt, state: (at: Corner) => PlaceState): void;
  /** The pointer's ray: moves the shadow along the floor and says which place is under it (null: none, or not a free one). */
  over(ray: THREE.Ray): Drop | null;
  close(): void;
}
const GREEN = 0x3fae74, BLUE = 0x4a86e0, GREY = 0x9aa0aa, NEAR = 1;

export function buildRings({ s }: Kit): Rings {
  const flat = new THREE.RingGeometry(0.34, 0.44, 40).rotateX(-Math.PI / 2);
  const ring = (to: Drop, p: Pt) => {
    const mat = new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, depthWrite: false }), m = new THREE.Mesh(flat, mat);
    m.position.set(p.x, 0.03, p.z); m.visible = false; s.add(m);
    // Round the armchair, which would hide a ring of the common size.
    return { to, m, mat, ok: false, size: to === "reading" ? 1.7 : 1 };
  };
  // Both players' sides at a table for two; one ring anywhere else, where they stand or sit first.
  const all = PLACES.flatMap((at) => CORNERS[at].spots.slice(0, at === "foosball" || at === "pingpong" ? 2 : 1).map((p) => ring(at, p)));
  const own = ring("desk", { x: 0, z: 0 });
  all.push(own);
  const shade = new THREE.Mesh(new THREE.CircleGeometry(0.32, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }));
  shade.visible = false; s.add(shade);
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), at = new THREE.Vector3();
  return {
    open(desk, state) {
      own.m.position.set(desk.x, 0.03, desk.z);
      for (const r of all) {
        r.ok = r.to === "desk" || state(r.to) === "open";
        r.mat.color.setHex(!r.ok ? GREY : r === own ? BLUE : GREEN); r.mat.opacity = r.ok ? 0.85 : 0.45;
        r.m.scale.setScalar(r.size); r.m.visible = true;
      }
    },
    over(ray) {
      shade.visible = !!ray.intersectPlane(floor, at);
      if (!shade.visible) return null;
      shade.position.set(at.x, 0.025, at.z);
      const far = (r: (typeof all)[number]) => Math.hypot(at.x - r.m.position.x, at.z - r.m.position.z);
      const next = all.reduce((a, b) => (far(b) < far(a) ? b : a)), on = next.ok && far(next) < NEAR ? next : null;
      for (const r of all) r.m.scale.setScalar(r === on ? r.size * 1.25 : r.size);
      return on?.to ?? null;
    },
    close() { for (const r of all) r.m.visible = false; shade.visible = false; },
  };
}
