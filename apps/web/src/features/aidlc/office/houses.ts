import * as THREE from "three";
import { Heap } from "./heap";
import { Sheet, cloud, once } from "./paint";
import { outdoor } from "./sky";
import { STREET, seeded, type Town } from "./town";

export interface House { x: number; z: number; w: number; d: number; h: number; zinc: boolean }

const drawWall = () => once("house wall", () => {
  // A wall is painted, then rained on: grey below its eaves' drip, green and brown at its foot.
  const n = cloud(256, 256, 20, 111, 4, 4), wall = new Sheet(256, 256, [246, 244, 238], 0.94).worn(0.09, 3, 112).each((i, _x, y) => (1 - Math.max(0, n[i]! - 0.54) * (y > 150 ? 0.6 : 0.3)) * (y < 26 ? 0.76 + (y / 26) * 0.24 * (0.7 + n[i]! * 0.6) : 1) * (y > 240 ? 0.8 : 1));
  return { map: wall.map() };
});
/** A window is one flat picture: a frame with its bars and sill, the room dark behind the panes, half of it curtained. */
const drawWindow = () => once("house window", () => {
  const F = new Sheet(64, 64, [236, 232, 222], 0.6);
  for (const x of [6, 34]) F.box(x, 8, 24, 50, [52, 64, 70], 0, 0.15).box(x, 52, 24, 6, [24, 30, 34], 0, 0.2);
  F.box(6, 8, 9, 44, [120, 118, 110], 0).box(4, 36, 56, 2, [236, 232, 222], 0.6).box(0, 0, 64, 4, [150, 146, 138], 1);
  return { map: F.map(), gloss: F.gloss((i) => (F.rough[i]! < 60 ? 0.4 : 0)) };
});
export const drawHouses = [drawWall, drawWindow] as const;

/** The low houses: weathered walls, tiled or tin roofs with eaves, windows in frames, doors, awnings, tanks, antennas and wires. */
export function buildHouses(town: Town, H: readonly House[]): void {
  const { dark, mirror, c, of, many } = town, rnd = seeded(97), near = H.filter((h) => Math.hypot(h.x, h.z) < 250);
  const paint = outdoor(new THREE.MeshStandardMaterial({ map: drawWall().map, vertexColors: true, roughness: 0.93, envMapIntensity: dark ? 0.6 : 0.5 }), mirror);
  const turns = H.map(() => rnd()), body = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const WALL = [0xf0ebdf, 0xe6dac6, 0xdbe3dd, 0xead3bc, 0xe4e4e0, 0xcfdac8, 0xf3e6c4, 0xc9d6dc, 0xe0c9b4, 0xb9b2a6], TILE = [0xb85c3a, 0xa64d30, 0xc06a45, 0x96452e, 0x8a5440, 0x7a4a3c, 0xb0593c, 0x5f4a42], TIN = [0xb4b8ba, 0x9a9fa1, 0xbfb9ab, 0x8fa0a6, 0xa08d7c, 0x7e8588];
  many(body, paint, H.length, (o, i, k) => { const h = H[i]!; o.position.set(h.x, STREET, h.z); o.scale.set(h.w, h.h, h.d); k.setHex(c(WALL[Math.floor(turns[i]! * 97) % WALL.length]!)); });

  // Roofs over the eaves: hipped, or two slopes with a ridge either way; tin lies nearly flat.
  const tile = (gable: boolean) => {
    const g = new THREE.BufferGeometry(), R = gable ? 0.5 : 0.16, p = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [R, 1, 0], [-R, 1, 0], [0.5, 0, -0.5], [-0.5, 0, -0.5]] as const, pos: number[] = [], uv: number[] = [];
    // Pictures by the metre for a roof of seven metres; every house stretches it a little.
    const put = (is: readonly number[], along: 0 | 2) => { for (const i of is) { const q = p[i]!; pos.push(...q); uv.push(q[along] * 7.6, along === 0 ? (0.5 - Math.abs(q[2])) * 9 : (0.5 - Math.abs(q[0])) * 9); } };
    put([0, 1, 2, 0, 2, 3], 0); put([4, 5, 3, 4, 3, 2], 0); put([1, 4, 2], 2); put([5, 0, 3], 2);
    for (const i of [0, 5, 4, 0, 4, 1]) { pos.push(...p[i]!); uv.push(0, 0); }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    // The underside of the eaves is dark.
    g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, (_, i) => (i >= pos.length / 3 - 6 ? 0.3 : 1)).flatMap((v) => [v, v, v]), 3));
    return g;
  };
  const kinds = H.map((h, i) => (h.zinc ? "tin" : turns[i]! > 0.45 ? "gable" : "hip"));
  for (const kind of ["hip", "gable"] as const) {
    const own = H.map((h, i) => ({ h, i })).filter(({ i }) => kinds[i] === kind);
    many(tile(kind === "gable"), of("tiles"), own.length, (o, j, k) => { const { h, i } = own[j]!, across = h.d > h.w; o.position.set(h.x, STREET + h.h - 0.06, h.z); o.rotation.y = across ? Math.PI / 2 : 0; o.scale.set((across ? h.d : h.w) * 1.14, 1.7 + turns[i]! * 0.7, (across ? h.w : h.d) * 1.16); k.setHex(c(TILE[Math.floor(turns[i]! * 53) % TILE.length]!, undefined)).multiplyScalar(0.86 + turns[(i * 7) % H.length]! * 0.3); });
  }
  const tin = H.map((h, i) => ({ h, i })).filter(({ i }) => kinds[i] === "tin"), sheet = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), su = sheet.getAttribute("uv");
  for (let i = 0; i < su.count; i++) su.setXY(i, su.getX(i) * 7.5, su.getY(i) * 7.5);
  many(sheet, of("zinc"), tin.length, (o, j, k) => { const { h, i } = tin[j]!; o.position.set(h.x, STREET + h.h - 0.1, h.z); o.scale.set(h.w * 1.09, 0.14, h.d * 1.09); o.rotation.z = (i % 2 ? 1 : -1) * 0.1; if (i % 3 === 0) o.rotation.set(0.1, 0, 0); k.setHex(c(TIN[i % TIN.length]!)); });

  // Windows in white or brown frames with the room dark behind, doors, and shop shutters.
  interface Hole { x: number; y: number; z: number; w: number; tall: number; side: 0 | 1 | 2; c: number; lit: boolean }
  const holes: Hole[] = [], door = [0x5f3b28, 0x3f5a70, 0x6b6e70, 0x84532f, 0x2f5a48];
  for (const [i, h] of H.entries()) {
    const close = Math.hypot(h.x, h.z) < 250;
    // East and north are what the drone and the office see; the other two only close by.
    for (const side of (close ? [0, 1, 2] : [0, 1]) as (0 | 1 | 2)[]) for (let f = 0; f * 2.9 < h.h - 2; f++) {
      const wide = side === 0 || side === 2 ? h.w : h.d, count = side === 0 ? 3 : 2;
      for (let k = 0; k < count; k++) {
        const r = rnd(), along = ((k + 0.5) / count - 0.5) * wide * 0.92, isDoor = f === 0 && side === 0 && k === i % 3, w = isDoor ? (r > 0.7 ? 2 : 0.95) : 0.9 + r * 0.7, tall = isDoor ? 2.1 : 1.15;
        if (!isDoor && r < 0.16) continue;
        const y = f * 2.9 + (isDoor ? 1.05 : 1.65);
        holes.push({ x: h.x + (side === 0 || side === 2 ? along : h.w / 2), z: h.z + (side === 0 ? h.d / 2 : side === 2 ? -h.d / 2 : along), y, w, tall, side, c: door[i % 5]!, lit: !isDoor && r > 0.72 });
      }
    }
  }
  const spot = (o: THREE.Object3D, f: Hole) => { o.position.set(f.x + (f.side === 1 ? 0.06 : 0), STREET + f.y, f.z + (f.side === 0 ? 0.06 : f.side === 2 ? -0.06 : 0)); o.rotation.y = f.side === 1 ? Math.PI / 2 : f.side === 2 ? Math.PI : 0; };
  const { map: sash, gloss } = drawWindow(), windows = holes.filter((f) => f.tall < 2), doors = holes.filter((f) => f.tall > 2), flat = () => new THREE.PlaneGeometry(1, 1);
  many(flat(), outdoor(new THREE.MeshStandardMaterial({ map: sash, roughnessMap: gloss, metalnessMap: gloss, roughness: 1, metalness: 1, vertexColors: true, envMapIntensity: 0.7 }), mirror), windows.length, (o, i, k) => { const f = windows[i]!; spot(o, f); o.scale.set(f.w * 1.12, f.tall * 1.12, 1); k.setHex(c([0xffffff, 0xf2ece0, 0xffffff, 0xb08a68, 0xdfe6e8][(i * 7) % 5]!, 0x2a2c30)); }, false);
  many(flat(), of("plain"), doors.length, (o, i, k) => { const f = doors[i]!; spot(o, f); o.scale.set(f.w, f.tall, 1); k.setHex(c(f.c)); }, false);
  if (dark) { const lit = holes.filter((f) => f.lit); many(new THREE.PlaneGeometry(0.88, 0.84).translate(0, 0.02, 0.03), new THREE.MeshBasicMaterial({ color: 0xffffff }), lit.length, (o, i, k) => { const f = lit[i]!; spot(o, f); o.scale.set(f.w, f.tall, 1); k.setHex([0xffc47a, 0xffd9a0, 0xe8ecf0, 0xffb45e][i % 4]!).multiplyScalar(0.35 + ((i * 7) % 10) * 0.05); }, false); }

  // Awnings of tin and cloth over doors, water tanks on the tin roofs, cooling units on the walls.
  const awn = near.filter((_, i) => i % 3 === 0);
  many(new THREE.BoxGeometry(1, 0.05, 1.4), of("zinc"), awn.length, (o, i, k) => { const h = awn[i]!; o.position.set(h.x, STREET + 2.6, h.z + h.d / 2 + 0.62); o.scale.x = h.w * 0.82; o.rotation.x = 0.2; k.setHex(c([0x4c7f66, 0xa85540, 0x5676a0, 0xb8b4aa, 0xa89c88][i % 5]!)); });
  const wet = tin.filter((_, i) => i % 2 === 0);
  const tank = new Heap().add(new THREE.CylinderGeometry(0.55, 0.55, 1.2, 12), { y: 1.3 }).add(new THREE.CylinderGeometry(0.2, 0.5, 0.2, 12), { y: 2, c: 0xd0d0d0 }); for (const x of [-0.4, 0.4]) for (const z of [-0.4, 0.4]) tank.box(x - 0.04, x + 0.04, 0, 0.7, z - 0.04, z + 0.04, 0x606060);
  many(tank.geometry(), of("plain"), wet.length, (o, i, k) => { const { h } = wet[i]!; o.position.set(h.x + 1.3, STREET + h.h, h.z - 1.2); k.setHex(c([0xd98a45, 0x3f6fa8, 0xd0d4d6, 0xd98a45][i % 4]!)); });
  const cool = near.filter((_, i) => i % 4 === 1);
  many(new THREE.BoxGeometry(0.85, 0.6, 0.35), of("plain"), cool.length, (o, i, k) => { const h = cool[i]!; o.position.set(h.x - h.w * 0.2, STREET + Math.min(h.h - 0.6, 4), h.z + h.d / 2 + 0.2); k.setHex(c(0xdcdedc)); });
  // Poles along the lanes and the slack bundles of wire between them.
  const wires = new Heap(), poles = new Heap();
  for (let i = -30; i <= 0; i += 6) {
    const x = i * 8.6 + 2.2, on = (z: number) => z > -230 && z < 235 && !(x > -80 && z > -92 && z < 122);
    for (let z = -228; z < 230; z += 26) {
      if (!on(z)) continue;
      poles.box(x - 0.09, x + 0.09, STREET, STREET + 7.4, z - 0.09, z + 0.09, c(0x8d8a84)).box(x - 0.6, x + 0.6, STREET + 6.9, STREET + 7, z - 0.05, z + 0.05, c(0x6d6a66));
      if (on(z + 26)) for (const [dx, sag] of [[-0.45, 0.7], [0.1, 1], [0.5, 0.85]] as const) for (let k = 0; k < 6; k++) { const dip = (u: number) => STREET + 6.95 - sag * 4 * u * (1 - u), a = k / 6, b = (k + 1) / 6, y0 = dip(a), y1 = dip(b), len = 26 / 6; wires.add(new THREE.BoxGeometry(0.05, 0.05, Math.hypot(len, y1 - y0)), { x: x + dx, y: (y0 + y1) / 2, z: z + (a + b) * 13, rx: -Math.atan2(y1 - y0, len), c: c(0x2a2a2c) }); }
    }
  }
  poles.into(town.root, of("plain")); wires.into(town.root, of("plain"), false);
}
