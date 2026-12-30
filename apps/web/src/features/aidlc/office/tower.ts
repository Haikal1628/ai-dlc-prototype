import * as THREE from "three";
import { FLOOR, TOWER, frontZ } from "../office-layout";
import { STREET } from "./city";
import { bead, pad, rim, round, softBox, sweep, type Way } from "./clay-city";
import { Heap } from "./heap";
import type { Kit } from "./outside";
import { Sheet, once } from "./paint";
import { strip } from "./shell";
import { outdoor } from "./sky";
import { nightOf } from "./town";

/**
 * The tower under our floor (PRD §12.12.7a, photos of 2025), on the same plan: the curved side in blue-green glass, one
 * plain colour with a fat white band at every floor, the round end banded in silver, the back a silver grid of windows, the
 * square column at the road with its sun shades, and the podium with the bridge to the Trans building. The floors above ours come with the intro (tower-top.ts).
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

/** Fat round bands that stand `out` metres from the wall along a line, `h` high, one at each height: what draws the floors from afar. */
export function ledges(line: readonly (readonly [number, number])[], ys: readonly number[], h = 0.62, out = 0.42): THREE.BufferGeometry {
  const mid = (FLOOR.cx + FLOOR.x1) / 2, to = new Heap(), square = line.length < 9;
  // Round the column's corners the band turns in one go; along a curve every point looks its own way.
  const way = (i: number, j: number): Way => { const [ax, az] = line[Math.max(0, i)]!, [bx, bz] = line[Math.min(line.length - 1, j)]!, l = Math.hypot(bx - ax, bz - az), nx = (bz - az) / l, nz = (ax - bx) / l, [x, z] = line[square ? (i < 0 ? 0 : i) : Math.min(line.length - 1, i + 1)]!, k = nx * (x - mid) + nz * z > 0 ? 1 : -1; return { x, z, nx: nx * k, nz: nz * k }; };
  const runs = square ? line.slice(1).map((b, i) => { const a = way(i, i + 1); return [a, { ...a, x: b[0], z: b[1] }]; }) : [line.map((_, i) => way(i - 1, i + 1))];
  for (const y of ys) {
    for (const run of runs) to.add(facing(sweep(run, bead(0, h, out))), { y });
    if (square) for (const [x, z] of line) to.add(new THREE.SphereGeometry(1, 10, 6), { x, y: y + h / 2, z, sx: out, sy: h / 2, sz: out });
  }
  return to.geometry();
}
/** Turns the triangles that look into the wall round: which way a line runs is not the same on every side of the tower. */
function facing(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute("position"), n = g.getAttribute("normal"), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    if (b.cross(c).dot(d.fromBufferAttribute(n, i)) >= 0) continue;
    for (const t of [p, n]) for (let k = 0; k < 3; k++) { const x = t.getComponent(i + 1, k); t.setComponent(i + 1, k, t.getComponent(i + 2, k)); t.setComponent(i + 2, k, x); }
  }
  return g;
}
/** Heights of the bands on a floor whose slab is at `y`: over the glass walls' foot, at the top of the silver one. */
export const CAPS = { glass: [0.1], banded: [0.9], grid: [] } as const;

const TILE = 12.8, N = 256;
/** One side of the tower, four bays by four floors: plain panes, one colour, a wide band under them. Some are lit at night. */
const drawSkin = (name: keyof Skins, dark: boolean, lit = dark) => once(`tower ${name} ${dark} ${lit}`, () => {
  const [glass, wall] = dark ? [0x2f7f9c, name === "glass" ? 0x23607a : 0x7a88a6] : [0x43bfe0, name === "glass" ? 0x1f93bd : 0xf4f7f9], s = new Sheet(N, N, wall), light = new Sheet(N, N, 0), [w, y0, y1] = name === "glass" ? [60, 13, 62] : name === "banded" ? [60, 24, 62] : [36, 18, 50];
  for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) { const at = [b * 64 + (64 - w) / 2, f * 64 + y0, w, y1 - y0] as const; s.box(...at, glass, 5); if (lit && (b * 5 + f * 3) % 7 < 2) { s.box(...at, 0x120c04, 5); light.box(...at, (b + f) % 3 ? 0xffb03e : 0xffcd78, 5); } }
  return { map: s.map(), light: light.map() };
});

/** A picture of a side laid over it by the metre, its floors level with ours. */
const laid = (t: THREE.Texture) => { t.repeat.set(1 / TILE, 1 / (TOWER.floor * 4)); t.offset.y = -TOWER.ours / (TOWER.floor * 4); return t; };
/** The glass with nobody in, for behind the lettering. */
export const emptyGlass = (dark: boolean): THREE.Texture => { const { map, light } = drawSkin("glass", dark, false); light.dispose(); return laid(map); };

export function buildTower({ s, dark }: Pick<Kit, "s" | "dark">): Skins {
  const FLOOR_H = TOWER.floor, TOP = TOWER.ours;
  const wear = (name: keyof Skins) => {
    const { map, light } = drawSkin(name, dark);
    laid(map); laid(light);
    if (!dark) light.dispose();
    return outdoor(new THREE.MeshStandardMaterial({ map, roughness: 0.8, side: THREE.DoubleSide, ...(dark ? { emissive: 0xffffff, emissiveMap: light, emissiveIntensity: 0.8 } : {}) }), dark);
  };
  const skins: Skins = { glass: wear("glass"), banded: wear("banded"), grid: wear("grid") };
  const put = (g: THREE.BufferGeometry, m: THREE.Material, casts = false) => { const o = new THREE.Mesh(g, m); o.castShadow = casts; s.add(o); return o; };
  for (const { line, skin: on } of SIDES) put(strip(line, STREET, TOP), skins[on]);

  // The bands along every floor, and the column's sun shades, one a floor on its two road sides.
  const clay = outdoor(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), dark), parts = new Heap(), c = (light: number) => (dark ? nightOf(light) : light), white = c(0xffffff), Y = STREET, px = 5, pz = -9.5;
  for (const { line, skin: on } of SIDES) if (CAPS[on].length) parts.add(ledges(line, Array.from({ length: 12 }, (_, i) => CAPS[on].map((y) => TOP - (i + 1) * FLOOR_H + y)).flat()), { c: white });
  for (const [w, d, x, z] of SHADES) for (let i = 1; i < 13; i++) parts.add(pad(w, 0.42, d, 0.3), { x, y: shadeY(i) - 0.2, z, c: white });

  // The podium on the west: a white drum on a wider glass base, a lower wing, the porch, and the bridge south.
  const ring = (r: number) => round(px - r, px + r, pz - r, pz + r, r, 14), panes = new Heap(), pane = dark ? 0x9c8660 : 0x43bfe0;
  parts.add(sweep(ring(8.9), [[0, 5.6, 1, 0], [0, 11.2, 1, 0]]), { y: Y, c: white }).add(sweep(ring(9.2), bead(5, 1.1, 0.6)), { y: Y, c: white }).add(sweep(ring(9), rim(10.8, 1.5, 0.9)), { y: Y, c: white }).add(new THREE.CylinderGeometry(8.4, 8.4, 0.4, 48), { x: px, y: Y + 11.4, z: pz, c: c(0xb9cfdd) });
  panes.add(sweep(ring(9), [[0, 0, 1, 0], [0, 5.4, 1, 0]]), { y: Y, c: pane });
  for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; parts.add(new THREE.CapsuleGeometry(0.34, 4.8, 3, 10), { x: px + Math.cos(t) * 9.4, y: Y + 2.7, z: pz - Math.sin(t) * 9.4, c: white }); panes.add(softBox(2.2, 1.7, 0.4, 0.15), { x: px + Math.cos(t + 0.26) * 8.86, y: Y + 8.3, z: pz - Math.sin(t + 0.26) * 8.86, ry: t + 0.26 + Math.PI / 2, c: pane }); }
  parts.box(-17, -1, Y, Y + 9.3, -14, -6, white, 0.6).add(pad(16.6, 0.8, 8.6, 0.8), { x: -9, y: Y + 8.9, z: -10, c: white }); for (let i = 0; i < 4; i++) panes.box(-16.2 + i * 3.8, -13.2 + i * 3.8, Y + 4.5, Y + 7.2, -14.12, -5.88, pane, 0.2);
  parts.add(pad(12, 0.85, 7, 0.8), { x: -4, y: Y + 4, z: -20, c: white }); for (const x of [-9, 1]) for (const z of [-22.4, -17.8]) parts.add(new THREE.CylinderGeometry(0.36, 0.42, 4.2, 12), { x, y: Y + 2.1, z, c: white });
  // The glass bridge to the Trans building, in white frames.
  panes.box(-32.5, -16.5, Y + 6.5, Y + 9.7, -13.6, -10.4, pane, 0.2); parts.box(-32.6, -16.4, Y + 9.5, Y + 10.2, -14, -10, white).box(-32.6, -16.4, Y + 5.9, Y + 6.7, -14, -10, white);
  for (let i = 0; i < 6; i++) for (const z of [-13.7, -10.3]) parts.box(-32.4 + i * 3.1, -32 + i * 3.1, Y + 6.4, Y + 9.8, z - 0.18, z + 0.18, white);
  parts.into(s, clay); panes.into(s, outdoor(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, ...(dark ? { emissive: 0xffc878, emissiveIntensity: 0.3 } : {}) }), dark), false);
  return skins;
}
