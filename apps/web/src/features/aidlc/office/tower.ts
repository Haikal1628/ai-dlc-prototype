import * as THREE from "three";
import { FLOOR, TOWER, frontZ } from "../office-layout";
import { STREET } from "./city";
import type { Kit } from "./outside";
import { strip } from "./shell";

/**
 * The tower under our floor (PRD §12.12.7a, photos of 2025), on the same plan: the curved side in blue-green glass with thin
 * dark lines, the round end banded in silver, the back a silver grid of windows, the square column at the road with its
 * sun shades, and the podium with the bridge to the Trans building. The floors above ours come with the intro (tower-top.ts).
 */
export interface Skins { glass: THREE.MeshStandardMaterial; banded: THREE.MeshStandardMaterial; grid: THREE.MeshStandardMaterial }
/** The tower's sides as lines on the floor, each with what covers it. */
export const SIDES: readonly { line: readonly (readonly [number, number])[]; skin: keyof Skins }[] = (() => {
  const { cx, cz, r, x0, x1, z1 } = FLOOR;
  return [
    { skin: "banded", line: Array.from({ length: 25 }, (_, i) => { const a = Math.PI * (0.5 + i / 24); return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] as const; }) },
    { skin: "grid", line: [[cx, -r], [x0, -r]] },
    { skin: "glass", line: [[x0, -r], [x1, -r], [x1, z1], [x0, z1]] },
    { skin: "glass", line: Array.from({ length: 25 }, (_, i) => { const x = cx + ((x0 - cx) * i) / 24; return [x, frontZ(x)] as const; }) },
  ];
})();
/** The column's sun shade boxes, one a floor on its two road sides: width, depth, and where. */
export const SHADES = [[FLOOR.x1 - FLOOR.x0 + 0.9, 0.9, (FLOOR.x0 + FLOOR.x1) / 2 + 0.45, FLOOR.z1 + 0.45], [0.9, FLOOR.z1 + FLOOR.r + 0.9, FLOOR.x1 + 0.45, (FLOOR.z1 - FLOOR.r) / 2 + 0.45]] as const;
export const shadeY = (floor: number) => STREET + floor * TOWER.floor - 0.5;

export function buildTower({ s, dark }: Pick<Kit, "s" | "dark">): Skins {
  const FLOOR_H = TOWER.floor, TOP = TOWER.ours, TILE = 12.8;
  const css = (n: number) => "#" + n.toString(16).padStart(6, "0");
  const C = dark ? { glass: 0x1d4553, band: 0x112a33, rail: 0x2f6272, mullion: 0x183a46, silver: 0x3a4049 } : { glass: 0x48a9bc, band: 0x2b7f9e, rail: 0xa8dce7, mullion: 0x3b9ab0, silver: 0xdfe3e3 };
  const texture = (draw: (g: CanvasRenderingContext2D, floorY: number, floor: number) => void, base: number) => {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d")!;
    g.fillStyle = css(base); g.fillRect(0, 0, 512, 512);
    for (let f = 0; f < 4; f++) draw(g, f * 128, f);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    t.repeat.set(1 / TILE, 1 / (FLOOR_H * 4)); t.offset.y = -TOP / (FLOOR_H * 4);
    return t;
  };
  const lit = (bays: number, y: number, h: number) => texture((g, fy, f) => {
    g.fillStyle = "#ffd08a";
    for (let x = 0; x < bays; x++) if ((x * 5 + f * 3) % 7 < 2) g.fillRect((x * 512) / bays + 5, fy + y, 512 / bays - 10, h);
  }, 0);
  const skin = (map: THREE.Texture, lights: THREE.Texture | null, roughness: number) =>
    new THREE.MeshStandardMaterial({ map, roughness, metalness: 0.12, side: THREE.DoubleSide, ...(lights ? { emissive: 0xffffff, emissiveMap: lights, emissiveIntensity: 0.4 } : {}) });
  const glass = skin(texture((g, y) => {
    g.fillStyle = css(C.band); g.fillRect(0, y + 106, 512, 22);
    g.fillStyle = css(C.rail); for (const r of [104, 34, 70]) g.fillRect(0, y + r, 512, 2);
    g.fillStyle = css(C.mullion); for (let x = 0; x < 8; x++) g.fillRect(x * 64, y, 3, 128);
  }, C.glass), dark ? lit(8, 8, 86) : null, 0.3);
  const banded = skin(texture((g, y) => {
    g.fillStyle = css(C.silver); g.fillRect(0, y + 84, 512, 44);
    g.fillStyle = css(C.rail); g.fillRect(0, y + 40, 512, 2);
    g.fillStyle = css(C.mullion); for (let x = 0; x < 8; x++) g.fillRect(x * 64, y, 3, 84);
  }, C.glass), dark ? lit(8, 6, 72) : null, 0.35);
  const grid = skin(texture((g, y) => {
    for (let x = 0; x < 8; x++) { g.fillStyle = css(C.glass); g.fillRect(x * 64 + 6, y + 40, 52, 54); g.fillStyle = css(C.silver); g.fillRect(x * 64 + 31, y + 40, 2, 54); g.fillRect(x * 64 + 6, y + 58, 52, 2); }
  }, C.silver), dark ? lit(8, 40, 54) : null, 0.6);
  const skins: Skins = { glass, banded, grid };
  for (const { line, skin: on } of SIDES) s.add(new THREE.Mesh(strip(line, STREET, TOP), skins[on]));

  // The column's sun shades, one a floor on its two road sides.
  const silver = new THREE.MeshStandardMaterial({ color: dark ? 0x6b7584 : 0xe3e9ee, roughness: 0.6 }), at = new THREE.Matrix4();
  const levels = Array.from({ length: 12 }, (_, i) => shadeY(i + 1));
  for (const [w, d, x, z] of SHADES) {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(w, 0.14, d), silver, levels.length);
    levels.forEach((y, i) => m.setMatrixAt(i, at.makeTranslation(x, y, z)));
    s.add(m);
  }

  // The podium on the west: a silver drum with two window bands, a lower wing, the porch, and the bridge south.
  const body = new THREE.MeshStandardMaterial({ color: dark ? 0x3a3f49 : 0xd4d9d6, roughness: 0.7 }), bands = new THREE.MeshStandardMaterial({ color: C.glass, roughness: 0.35, ...(dark ? { emissive: 0xffd08a, emissiveIntensity: 0.25 } : {}) });
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, STREET + y, z); s.add(o); };
  put(new THREE.CylinderGeometry(9, 9, 11, 40), body, 5, 5.5, -9.5);
  put(new THREE.CylinderGeometry(9.3, 9.3, 0.5, 40), silver, 5, 11.2, -9.5);
  for (const y of [3, 7.4]) put(new THREE.CylinderGeometry(9.06, 9.06, 1.6, 40, 1, true), bands, 5, y, -9.5);
  put(new THREE.BoxGeometry(16, 9, 8), body, -9, 4.5, -10); put(new THREE.BoxGeometry(16.1, 1.5, 8.1), bands, -9, 6, -10);
  put(new THREE.BoxGeometry(12, 0.6, 7), silver, -4, 4.4, -20);
  put(new THREE.BoxGeometry(16, 3.2, 3.4), bands, -24.5, 8, -12); put(new THREE.BoxGeometry(16, 0.4, 3.8), silver, -24.5, 9.8, -12); put(new THREE.BoxGeometry(16, 0.5, 3.8), silver, -24.5, 6.2, -12);
  return skins;
}
