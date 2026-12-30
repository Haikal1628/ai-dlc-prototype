import * as THREE from "three";
import { pad, rim, round, softBox, sweep, type Way } from "./clay-city";
import type { Heap } from "./heap";
import { Sheet, once } from "./paint";
import { outdoor } from "./sky";
import { STREET, seeded, type Rect, type Town } from "./town";

/** Walls of windows: one picture of four bays by four floors, plain round-cornered panes in a plain wall, some of them lit at night. */
export interface Skin { wall: number; glass: number; /** How a bay is filled: windows in a wall, bands across, or glass all over. */ kind: "punched" | "band" | "curtain"; /** How many of nine rooms are lit at night. */ lit?: number }
const N = 256, CELL = N / 4;

/** The pictures of such a wall, drawn once; `light` is what shines by itself. */
const draw = (skin: Skin, dark: boolean) => once(`facade ${JSON.stringify(skin)} ${dark}`, () => {
  const { wall, glass, kind, lit = 2 } = skin, s = new Sheet(N, N, wall), light = new Sheet(N, N, 0), [x0, x1, y0, y1] = kind === "punched" ? [13, 51, 15, 50] : kind === "band" ? [3, 61, 18, 52] : [3, 61, 9, 61];
  for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) {
    const at = [b * CELL + x0, f * CELL + y0, x1 - x0, y1 - y0] as const;
    s.box(...at, glass, 7);
    // A lit pane shows its own light only, or the glass's blue would turn it grey.
    if (dark && (b * 5 + f * 7 + ((b * f) % 3)) % 9 < lit) { s.box(...at, 0x120c04, 7); light.box(...at, (b + f) % 4 ? 0xffb94f : 0xffd68a, 7); }
  }
  return { map: s.map(), light: light.map() };
});
export function facade({ dark }: Pick<Town, "dark">, skin: Skin): THREE.MeshStandardMaterial {
  const { map, light } = draw(skin, dark);
  if (!dark) light.dispose();
  return outdoor(new THREE.MeshStandardMaterial({ map, roughness: 0.9, ...(dark ? { emissive: 0xffffff, emissiveMap: light, emissiveIntensity: 1 } : {}) }), dark);
}

/** A wall along a line with its windows laid whole: as many bays and floors as fit a side, none cut, none on a corner. */
export function windowed(line: readonly Way[], h: number, floors: number, bay: number): THREE.BufferGeometry {
  const g = sweep(line, [[0, 0, 1, 0], [0, h, 1, 0]]), uv: number[] = [], t = floors / 4;
  let u = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, straight = a.nx * b.nx + a.nz * b.nz > 0.9999, v = u + (straight ? Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / bay)) / 4 : 0);
    uv.push(u, 0, v, 0, v, t, u, 0, v, t, u, t);
    u = v;
  }
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
/** A building's walls with round corners. */
export function walls(town: Town, [x0, x1, z0, z1]: Rect, h: number, skin: THREE.Material, floors: number, o: { y?: number; bay?: number; r?: number } = {}): THREE.Mesh {
  const { y = 0, bay = 3.6, r = 0.9 } = o, g = windowed(round(x0, x1, z0, z1, r), h, floors, bay);
  const m = new THREE.Mesh(g, skin);
  m.position.y = STREET + y; m.castShadow = true;
  town.root.add(m);
  return m;
}

/** What stands on a flat roof: its fat parapet, a lift house, a few big cooling units and a tank. */
export function roofTop(town: Town, to: Heap, [x0, x1, z0, z1]: Rect, h: number, wall: number, seed: number, crowded = true): void {
  const { c } = town, rnd = seeded(seed), y = STREET + h, w = x1 - x0, d = z1 - z0, col = c(wall), line = round(x0 - 0.15, x1 + 0.15, z0 - 0.15, z1 + 0.15, 1);
  to.add(pad(w - 0.4, 0.3, d - 0.4, 0.8), { x: (x0 + x1) / 2, y: y - 0.2, z: (z0 + z1) / 2, c: c(0xc9d3da) }).add(sweep(line, rim(-0.5, 1.7, 0.8)), { y, c: col });
  const lx = x0 + w * (0.35 + rnd() * 0.3), lz = z0 + d * (0.35 + rnd() * 0.3), a = Math.min(4, w * 0.18), b = Math.min(5, d * 0.2);
  to.box(lx - a, lx + a, y, y + 3.6, lz - b, lz + b, col, 0.5);
  if (!crowded) return;
  const n = Math.min(5, Math.floor((w * d) / 110)), row = rnd() < 0.5;
  for (let i = 0; i < n; i++) { const x = row ? x0 + 3 + i * 3.1 : x1 - 3, z = row ? z1 - 3 : z0 + 3 + i * 3.1; if (x < x1 - 2 && z < z1 - 2) unit(to, x, y, z, c, 1.4); }
  to.add(new THREE.CapsuleGeometry(1.2, 1, 5, 16), { x: x1 - 3, y: y + 1.9, z: z0 + (row ? 3 : d - 3), c: c(0x8ecdf0) });
}
/** An outdoor cooling unit: a plump box with a round fan in its lid. */
export function unit(to: Heap, x: number, y: number, z: number, c: Town["c"], k = 1): void {
  to.add(softBox(1.6 * k, 1.25 * k, 1.6 * k, 0.24 * k), { x, y: y + 0.7 * k, z, c: c(0xf1f3f4) }).add(new THREE.CylinderGeometry(0.52 * k, 0.58 * k, 0.16 * k, 16), { x, y: y + 1.36 * k, z, c: c(0x7f8a99) });
}
