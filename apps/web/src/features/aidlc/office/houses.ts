import * as THREE from "three";
import { softBox, softRoof } from "./clay-city";
import { Heap } from "./heap";
import { Sheet, once } from "./paint";
import { outdoor } from "./sky";
import { STREET, seeded, type Town } from "./town";

export interface House { x: number; z: number; w: number; d: number; h: number; zinc: boolean }
const WALL = [0xfff3dc, 0xffe3bd, 0xd8f0e0, 0xffd2b8, 0xf6f1ea, 0xcfe6f2, 0xffeaa6, 0xf3d6e4], TILE = [0xf2794f, 0xe5633f, 0xf59468, 0xd9563f, 0xc9705a], TIN = [0xcfdbe3, 0xa9d3e6, 0xf3e7cf, 0xb8e0cf], DOOR = [0x9a6240, 0x4f86b8, 0x7f8a99, 0xc9743f, 0x4f9f7c], CLOTH = [0x5fc094, 0xf2705c, 0x5f9ee0, 0xffc94f, 0xfaf4ea];

/** A window is one flat picture: a fat white frame with round corners, two plain panes. */
const drawWindow = () => once("house window", () => ({ map: new Sheet(64, 64, 0xffffff).box(7, 8, 23, 48, 0x6fb6d8, 6).box(34, 8, 23, 48, 0x6fb6d8, 6).map() }));

/** The low houses: plump plain walls under thick tiled or flat roofs with eaves, windows, doors, awnings and tanks. */
export function buildHouses({ dark, clay, c, many }: Town, H: readonly House[]): void {
  const rnd = seeded(97), close = (h: { x: number; z: number }) => Math.hypot(h.x, h.z) < 170, near = H.filter((h) => Math.hypot(h.x, h.z) < 250), turns = H.map(() => rnd());
  // Round corners where they can be seen, plain boxes behind.
  for (const by of [true, false]) { const own = H.map((h, i) => ({ h, i })).filter(({ h }) => close(h) === by); many(by ? softBox(1, 1, 1, 0.06).translate(0, 0.5, 0) : new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), clay, own.length, (o, j, k) => { const { h, i } = own[j]!; o.position.set(h.x, STREET, h.z); o.scale.set(h.w, h.h, h.d); k.setHex(c(WALL[Math.floor(turns[i]! * 97) % WALL.length]!)); }); }

  // Roofs over the eaves: hipped, or two slopes with a ridge either way; the flat ones lie a little aslant.
  const kinds = H.map((h, i) => (h.zinc ? "tin" : turns[i]! > 0.45 ? "gable" : "hip"));
  for (const kind of ["hip", "gable"] as const) {
    const own = H.map((h, i) => ({ h, i })).filter(({ i }) => kinds[i] === kind);
    many(softRoof(kind === "gable" ? 0.5 : 0.16, 0.055), clay, own.length, (o, j, k) => { const { h, i } = own[j]!, across = h.d > h.w; o.position.set(h.x, STREET + h.h - 0.25, h.z); o.rotation.y = across ? Math.PI / 2 : 0; o.scale.set((across ? h.d : h.w) * 1.18, 2.4 + turns[i]! * 0.8, (across ? h.w : h.d) * 1.2); k.setHex(c(TILE[Math.floor(turns[i]! * 53) % TILE.length]!)); });
  }
  const tin = H.map((h, i) => ({ h, i })).filter(({ i }) => kinds[i] === "tin");
  for (const by of [true, false]) { const own = tin.filter(({ h }) => close(h) === by); many(by ? softBox(1, 1, 1, 0.14).translate(0, 0.5, 0) : new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), clay, own.length, (o, j, k) => { const { h, i } = own[j]!; o.position.set(h.x, STREET + h.h - 0.12, h.z); o.scale.set(h.w * 1.12, 0.5, h.d * 1.12); if (i % 3) o.rotation.z = (i % 2 ? 1 : -1) * 0.08; else o.rotation.x = 0.08; k.setHex(c(TIN[i % TIN.length]!)); }); }

  interface Hole { x: number; y: number; z: number; w: number; tall: number; side: 0 | 1 | 2; c: number; lit: boolean }
  const windows: Hole[] = [], doors: Hole[] = [];
  for (const [i, h] of H.entries()) {
    // East and north are what the drone and the office see; the third side only close by.
    for (const side of (Math.hypot(h.x, h.z) < 250 ? [0, 1, 2] : [0, 1]) as (0 | 1 | 2)[]) for (let f = 0; f * 2.9 < h.h - 2; f++) for (let k = 0; k < 2; k++) {
      const wide = side === 1 ? h.d : h.w, r = rnd(), along = (k - 0.5) * wide * 0.48, isDoor = f === 0 && side === 0 && k === i % 2, y = f * 2.9 + (isDoor ? 1.1 : 1.7);
      (isDoor ? doors : windows).push({ x: h.x + (side === 1 ? h.w / 2 : along), z: h.z + (side === 0 ? h.d / 2 : side === 2 ? -h.d / 2 : along), y, w: isDoor ? 1.4 : 1.7, tall: isDoor ? 2.2 : 1.4, side, c: DOOR[i % 5]!, lit: r > 0.6 });
    }
  }
  const spot = (o: THREE.Object3D, f: Hole, off: number) => { o.position.set(f.x + (f.side === 1 ? off : 0), STREET + f.y, f.z + (f.side === 0 ? off : f.side === 2 ? -off : 0)); o.rotation.y = f.side === 1 ? Math.PI / 2 : f.side === 2 ? Math.PI : 0; o.scale.set(f.w, f.tall, 1); };
  many(new THREE.PlaneGeometry(1, 1), outdoor(new THREE.MeshStandardMaterial({ map: drawWindow().map, vertexColors: true, roughness: 0.9 }), dark), windows.length, (o, i, k) => { spot(o, windows[i]!, 0.05); k.setHex(c(0xffffff)); }, false);
  for (const by of [true, false]) { const own = doors.filter((f) => close(f) === by); many(by ? softBox(1, 1, 0.16, 0.05) : new THREE.PlaneGeometry(1, 1), clay, own.length, (o, i, k) => { const f = own[i]!; spot(o, f, 0.05); k.setHex(c(f.c)); }, false); }
  if (dark) { const lit = windows.filter((f) => f.lit); many(new THREE.PlaneGeometry(0.86, 0.78).translate(0, 0, 0.08), new THREE.MeshBasicMaterial({ color: 0xffffff }), lit.length, (o, i, k) => { spot(o, lit[i]!, 0.05); k.setHex([0xffc26e, 0xffd694, 0xfff0d0][i % 3]!); }, false); }

  // Awnings over doors, fat water tanks on the flat roofs.
  const awn = near.filter((_, i) => i % 3 === 0), wet = tin.filter(({ h }, i) => i % 2 === 0 && Math.hypot(h.x, h.z) < 250);
  many(softBox(1, 0.22, 1.5, 0.08), clay, awn.length, (o, i, k) => { const h = awn[i]!; o.position.set(h.x, STREET + 2.7, h.z + h.d / 2 + 0.6); o.scale.x = h.w * 0.8; o.rotation.x = 0.24; k.setHex(c(CLOTH[i % CLOTH.length]!)); });
  const tank = new Heap().add(new THREE.CapsuleGeometry(0.7, 0.8, 3, 10), { y: 1.5 }).add(new THREE.CylinderGeometry(0.5, 0.6, 0.5, 10), { y: 0.5, c: 0xb8c0c8 });
  many(tank.geometry(), clay, wet.length, (o, i, k) => { const { h } = wet[i]!; o.position.set(h.x + 1.3, STREET + h.h + 0.1, h.z - 1.2); k.setHex(c([0xffa94f, 0x5fa8ee, 0xf4f6f7][i % 3]!)); });
}
