import * as THREE from "three";
import { TOWER } from "../office-layout";
import { seeded } from "./paint";
import { outdoor } from "./sky";

/**
 * What everything outside is made of: one matte clay that takes its colour from the shape's points, so one draw holds many
 * colours, and one a little smoother for glass. Shared by the compound, the garden and the buildings round it.
 */
export type Rect = readonly [x0: number, x1: number, z0: number, z1: number];
export const STREET = TOWER.street;
export { seeded };

export interface Town {
  /** Where everything outside hangs. */
  root: THREE.Group;
  dark: boolean;
  clay: THREE.MeshStandardMaterial;
  glaze: THREE.MeshStandardMaterial;
  /** By day or by night: the same colour, but for things whose own night colour is given. */
  c(light: number, night?: number): number;
  /** The same shape many times over, each where `each` puts it and in the colour it sets. */
  many(g: THREE.BufferGeometry, m: THREE.Material, n: number, each: (o: THREE.Object3D, i: number, c: THREE.Color) => void, casts?: boolean): THREE.InstancedMesh;
  /** A shining thing: windows and lamps, a plain colour by day. */
  glow(c: number, by?: number): THREE.MeshStandardMaterial;
}

/** What a colour of the day looks like in the dark: a little dimmer and bluer. The night's own light does the rest (sky.ts). */
export const nightOf = (c: number): number => (Math.round(((c >> 16) & 255) * 0.62) << 16) | (Math.round(((c >> 8) & 255) * 0.64) << 8) | Math.round((c & 255) * 0.78);

/** By day a colour is laid on a little stronger than it is named: the camera's curve pales it again, and clay is painted, not dusty. */
export function dayOf(c: number): number {
  const of = new THREE.Color(c), h = of.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  return of.setHSL(h.h, Math.min(1, h.s * 1.18), h.l - 0.07 * h.s * (1 - Math.abs(2 * h.l - 1)) - (h.s > 0.25 ? 0.03 : 0), THREE.SRGBColorSpace).getHex();
}

/** A shape without colours of its own is white: these materials read their colour from the points. */
function white(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.getAttribute("color")) g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 3).fill(1), 3));
  return g;
}

export function makeTown({ s, dark }: { s: THREE.Object3D; dark: boolean }): Town {
  const root = new THREE.Group(), make = (roughness: number) => outdoor(new THREE.MeshStandardMaterial({ vertexColors: true, roughness }), dark);
  s.add(root);
  return {
    root, dark, clay: make(0.95), glaze: make(0.5),
    c: (light, night) => (dark ? night ?? nightOf(light) : dayOf(light)),
    many(g, m, n, each, casts = true) {
      const im = new THREE.InstancedMesh(white(g), m, Math.max(1, n)), o = new THREE.Object3D(), c = new THREE.Color();
      im.count = n; im.castShadow = casts;
      for (let i = 0; i < n; i++) {
        o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); c.setHex(0xffffff);
        each(o, i, c); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c);
      }
      im.computeBoundingSphere();
      root.add(im);
      return im;
    },
    glow: (c, by = 1.6) => outdoor(new THREE.MeshStandardMaterial({ color: dark ? 0x1a1a1a : c, emissive: c, emissiveIntensity: dark ? by : 0, roughness: 0.9 }), dark),
  };
}
