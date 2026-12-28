import * as THREE from "three";
import { PILE } from "../office-layout";
import type { Kit } from "./outside";

/**
 * The other active requests (PRD §12.12.5): a small pile of papers at the round table's edge, one sheet each up to
 * SHEETS, with how many there are written on the top one. Pointing at it says so in words, a click lists them.
 */
export interface Pile { g: THREE.Group; show(n: number): void }
const SHEETS = 5, STEP = 0.012;

export function buildPile(k: Kit): Pile {
  const g = k.G(PILE.x, 0.964, PILE.z, PILE.ry), white = k.M(0xffffff, { roughness: 0.9 });
  const sheets = Array.from({ length: SHEETS }, (_, i) => k.put(g, k.rb(0.24, 0.009, 0.32, 0.003), white, ((i * 7) % 3 - 1) * 0.008, i * STEP, ((i * 5) % 3 - 1) * 0.008, 0, ((i % 3) - 1) * 0.07));
  const c = document.createElement("canvas");
  c.width = 192; c.height = 256;
  const x = c.getContext("2d")!, tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const page = k.put(g, new THREE.PlaneGeometry(0.225, 0.3), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), 0, 0, 0, -Math.PI / 2);
  page.castShadow = false;
  g.visible = false;
  let last = 0;
  return {
    g,
    show(n) {
      g.visible = n > 0;
      if (n === last || !n) return;
      last = n;
      const top = Math.min(n, SHEETS) - 1, under = sheets[top]!;
      sheets.forEach((m, i) => { m.visible = i <= top; });
      page.position.set(under.position.x, under.position.y + 0.0052, under.position.z);
      page.rotation.z = under.rotation.y;
      const words = n > 99 ? "99+" : String(n);
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = "#24262e"; x.textAlign = "center"; x.textBaseline = "middle";
      x.font = `600 ${words.length > 2 ? 84 : 132}px ${getComputedStyle(document.body).fontFamily}`;
      x.fillText(words, c.width / 2, c.height / 2);
      tex.needsUpdate = true;
    },
  };
}
