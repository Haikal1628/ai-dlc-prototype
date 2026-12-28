import * as THREE from "three";
import { TOWER } from "../office-layout";
import type { Kit } from "./outside";

/**
 * The neighbourhood of the tower on Jl. Kapten Tendean (PRD §12.12.7a), laid out from photos of 2024 and 2025 and distances
 * measured on OpenStreetMap, not copied map data: x runs north (the road), z runs east. The tower's own plan is slimmer
 * than the real one, so each neighbour keeps its real distance to the tower's nearest side. South: the Trans building,
 * joined by a bridge. East: two ten-storey offices. North, across the road: the only high-rises. Everywhere else: low
 * houses under tiles and zinc. The corridor 13 busway comes down to the ground in front of the tower, at its station.
 */
export const STREET = TOWER.street;
type Rect = readonly [x0: number, x1: number, z0: number, z1: number];
/** The buildings with a place of their own: footprint and height in metres above the street. */
export const NEIGHBOURS = {
  trans: { at: [-66, -23, -60, -18], h: 26 }, transEast: { at: [-66, -32, -18, 3], h: 21 }, annex: { at: [-96, -77, -53, -1], h: 36 },
  datacomm: { at: [3, 21, 30, 45], h: 38 }, orange: { at: [0, 20, 53, 75], h: 41 },
  ayala: { at: [83, 105, -23, 8], h: 118 }, gayanti: { at: [98, 134, -80, -50], h: 118 }, gayantiOffice: { at: [118, 160, -34, -2], h: 84 }, mercure: { at: [86, 122, 40, 76], h: 108 },
} as const satisfies Record<string, { at: Rect; h: number }>;
/** The road's strip, and the ground no house stands on. */
export const ROAD = { x0: 36, x1: 54 };
const OPEN: Rect[] = [
  [-80, 34, -68, 30], [-62, 34, 28, 118], [ROAD.x0 - 6, 66, -900, 900], [-14, 36, 78, 205], [2, 36, -286, -165], [-98, -74, -56, 2],
  [-114, -60, -92, -58], [-126, -108, 36, 56], [66, 215, -90, 100],
];
/** Shops, workshops and warehouses under zinc: footprint and height. */
const LOWBLOCKS: [Rect, number][] = [
  [[-6, 4, 84, 108], 5], [[-26, -14, 46, 72], 6], [[-34, -16, 80, 104], 7], [[-54, -34, 34, 58], 6], [[-52, -36, 66, 92], 8], [[-58, -42, 98, 114], 5],
  [[4, 24, -92, -72], 6], [[-20, -4, -96, -74], 5], [[8, 28, -122, -100], 7], [[-24, 0, -130, -104], 5], [[6, 26, -158, -130], 5],
  [[70, 170, -150, -92], 9], [[180, 260, -160, -100], 8], [[70, 150, -230, -170], 8], [[150, 200, -80, -40], 7],
];
const inside = (x: number, z: number, [x0, x1, z0, z1]: Rect, m = 0) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;
const taken = (x: number, z: number, m: number) => OPEN.some((r) => inside(x, z, r, m)) || LOWBLOCKS.some(([r]) => inside(x, z, r, m)) || nearGatsu(x, z);
/** Gatot Subroto, the wide road that crosses behind the high-rises, as a line on the ground. */
const GATSU = [[620, -540], [290, -60], [168, 117], [85, 248], [26, 413], [-30, 640]] as const;
const nearGatsu = (x: number, z: number) => GATSU.slice(1).some(([bx, bz], i) => {
  const [ax, az] = GATSU[i]!, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
  return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)) < 32;
});

export interface House { x: number; z: number; w: number; d: number; h: number; zinc: boolean }
/**
 * The low houses: tight blocks of one and two storeys along narrow lanes, thinner north of the road. Same every time.
 * `far`: the ones beyond, to the south-west, which only the drone looks out over (§12.12.7a).
 */
export function houses(rnd: () => number, far = false): House[] {
  const out: House[] = [];
  const [i0, i1, j0, j1] = far ? [-56, 4, -64, 0] : [-36, 30, -36, 36];
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = rnd(), b = rnd(), c = rnd(), d = rnd(), e = rnd();
    if (i % 6 === 0 || j % 5 === 0) continue;
    const x = i * 8.6 + (a - 0.5) * 1.6, z = j * 8.8 + (b - 0.5) * 1.6;
    if (Math.hypot(x, z) > 310 !== far || Math.hypot(x, z) > 540 || taken(x, z, 5) || (x > 60 && e < 0.55)) continue;
    out.push({ x, z, w: 6 + c * 2.4, d: 6 + d * 2.6, h: e > 0.86 ? 9 : e > 0.42 ? 6.2 : 3.4, zinc: (a + d) % 1 > 0.66 });
  }
  return out;
}

const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export function buildCity({ s, dark }: Pick<Kit, "s" | "dark">, far = false): (t: number) => void {
  const rnd = seeded(7);
  const city = new THREE.Group();
  s.add(city);
  const mat = (light: number, night: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: dark ? night : light, roughness: 0.9, flatShading: true, ...o });
  const hex = (n: number) => "#" + n.toString(16).padStart(6, "0");
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, p: THREE.Object3D = city) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    p.add(o);
    return o;
  };
  /** A box standing on the ground (or `y` above it) over a footprint. */
  const block = ([x0, x1, z0, z1]: Rect, h: number, m: THREE.Material | THREE.Material[], y = 0) => mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), m, (x0 + x1) / 2, STREET + y + h / 2, (z0 + z1) / 2);
  const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number, each: (o: THREE.Object3D, i: number, c: THREE.Color) => void) => {
    const im = new THREE.InstancedMesh(g, m, Math.max(1, n)), o = new THREE.Object3D(), c = new THREE.Color();
    im.count = n;
    for (let i = 0; i < n; i++) {
      o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); c.setHex(0xffffff);
      each(o, i, c); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c);
    }
    im.computeBoundingSphere();
    city.add(im);
    return im;
  };
  const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d")!);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    return t;
  };
  /** A wall of windows, four bays by four floors to a tile; `strip` joins the bays into bands. Some are lit at night. */
  const facade = (wall: number, glass: number, strip = false) => {
    const paint = (lit: boolean) => canvas(256, 256, (g) => {
      g.fillStyle = lit ? "#000" : hex(wall); g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const on = (x * 5 + y * 7) % 9 < 2;
        if (lit && !on) continue;
        g.fillStyle = lit ? "#ffd08a" : hex(glass); g.fillRect(x * 64 + (strip ? 0 : 9), y * 64 + 16, strip ? 63 : 46, 34);
      }
    });
    const map = paint(false);
    return new THREE.MeshStandardMaterial({ map, roughness: 0.6, ...(dark ? { emissive: 0xffffff, emissiveMap: paint(true), emissiveIntensity: 0.4 } : {}) });
  };
  /** A building with windows: its texture laid in metres (a tile is 14.4 m wide, four floors high), a plain roof. */
  const building = (r: Rect, h: number, wall: THREE.Material, roof: THREE.Material, floors: number, y = 0) => {
    const o = block(r, h, [wall, wall, roof, roof, wall, wall], y), uv = o.geometry.getAttribute("uv"), w = r[1] - r[0], d = r[3] - r[2];
    for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4); if (f !== 2 && f !== 3) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round((f < 2 ? d : w) / 14.4)), (uv.getY(i) * floors) / 4); }
    return o;
  };
  const font = getComputedStyle(document.body).fontFamily;
  const sign = (w: number, h: number, px: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
    const ph = Math.round((px * h) / w), map = canvas(px, ph, (g) => { g.textBaseline = "middle"; draw(g, px, ph); });
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
    city.add(o);
    return o;
  };

  // The ground: earth, the lanes' grey, the paved compound, two fields.
  const ground = mesh(new THREE.PlaneGeometry(8000, 8000), dark ? new THREE.MeshBasicMaterial({ color: 0x17181e }) : mat(0xd6cfbf, 0), 0, STREET - 0.05, 0);
  ground.rotation.x = -Math.PI / 2;
  const paving = mat(0xd9d8d3, 0x24262d), grass = mat(0x9dae6c, 0x1c2a1c), asphalt = mat(0x6d7077, 0x1d1f25), walk = mat(0xc9c5bc, 0x2a2c33);
  block([-80, 33, -68, 30], 0.08, paving); block([-60, 33, 30, 80], 0.06, paving);
  block([-12, 34, 80, 203], 0.08, grass); block([4, 34, -284, -167], 0.08, grass);
  const dash = mat(0xf1efe8, 0x6a6d76), kerbs = mat(0xffffff, 0x777a83);

  // Jl. Kapten Tendean: two carriageways with a median, pavements, lane dashes, the black and white kerb, a zebra crossing.
  block([ROAD.x0, ROAD.x1, -900, 900], 0.1, asphalt);
  block([ROAD.x0 - 4, ROAD.x0, -900, 900], 0.22, walk); block([ROAD.x1, ROAD.x1 + 3, -900, 900], 0.22, walk);
  many(new THREE.BoxGeometry(0.16, 0.04, 3), dash, 120, (o, i) => o.position.set(i % 2 ? 39.2 : 51.6, STREET + 0.12, -360 + Math.floor(i / 2) * 12));
  many(new THREE.BoxGeometry(0.35, 0.3, 1.2), kerbs, 320, (o, i, c) => { o.position.set(i % 2 ? 42.6 : 48.6, STREET + 0.2, -96 + Math.floor(i / 2) * 1.25); if (Math.floor(i / 2) % 2) c.setHex(0x23252b); });
  many(new THREE.BoxGeometry(0.6, 0.04, 4), dash, 6, (o, i) => o.position.set(36.9 + i * 1.05, STREET + 0.12, 38));
  // The lanes between the houses, under everything paved.
  const lane = mat(0xb5b2aa, 0x202228);
  for (let i = -36; i <= 0; i += 6) mesh(new THREE.BoxGeometry(5, 0.06, 640), lane, i * 8.6, STREET - 0.01, 0);
  for (let j = -35; j <= 35; j += 5) mesh(new THREE.BoxGeometry(344, 0.06, 5), lane, -140, STREET - 0.015, j * 8.8);
  // Gatot Subroto behind the high-rises, with its planted median.
  GATSU.slice(1).forEach(([bx, bz], i) => {
    const [ax, az] = GATSU[i]!, len = Math.hypot(bx - ax, bz - az) + 12;
    for (const [w, y, m] of [[44, 0.09, asphalt], [5, 0.3, grass]] as const) mesh(new THREE.BoxGeometry(w, 0.1, len), m, (ax + bx) / 2, STREET + y, (az + bz) / 2).rotation.y = Math.atan2(bx - ax, bz - az);
  });

  // Decks: the busway's two lanes coming down west of the tower, and the cars' concrete flyover rising east of the station.
  const concrete = mat(0xb9b8b2, 0x363942), rail = mat(0x8d8f92, 0x4a4d57), piers: [number, number, number][] = [];
  type P3 = readonly [x: number, h: number, z: number];
  const deck = (path: readonly P3[], w: number) => path.slice(1).forEach((b, i) => {
    const a = path[i]!, from = new THREE.Vector3(a[0], STREET + a[1], a[2]), to = new THREE.Vector3(b[0], STREET + b[1], b[2]), len = from.distanceTo(to), g = new THREE.Group();
    g.position.copy(from).add(to).multiplyScalar(0.5);
    g.lookAt(to);
    city.add(g);
    mesh(new THREE.BoxGeometry(w, 0.9, len + 0.6), concrete, 0, -0.35, 0, g);
    mesh(new THREE.BoxGeometry(w - 1, 0.06, len + 0.6), asphalt, 0, 0.13, 0, g);
    for (const sd of [-1, 1]) { mesh(new THREE.BoxGeometry(0.3, 0.8, len + 0.6), concrete, sd * (w / 2 - 0.15), 0.45, 0, g); mesh(new THREE.BoxGeometry(0.1, 0.1, len + 0.6), rail, sd * (w / 2 - 0.15), 1.15, 0, g); }
    for (let d = 14; d < len; d += 28) { const t = d / len, h = a[1] + (b[1] - a[1]) * t; if (h > 3) piers.push([a[0] + (b[0] - a[0]) * t, h, a[2] + (b[2] - a[2]) * t]); }
  });
  const westbound: P3[] = [[44.5, 0, 12], [44.5, 10.4, -205], [46, 12, -239], [57, 14, -288]], eastbound: P3[] = [[57.5, 0, -30], [59.5, 14, -288]];
  deck(westbound, 5); deck(eastbound, 5); deck([[58.5, 14, -288], [62, 14, -900]], 10);
  deck([[50.5, 0, 61], [51, 2, 97], [54, 4.6, 125], [63.5, 7, 161], [69.5, 7.6, 195], [69.5, 7.6, 241], [61.5, 7.2, 281], [37, 6, 337], [18, 5, 400]], 9);
  many(new THREE.BoxGeometry(2, 1, 1.6), concrete, piers.length, (o, i) => { const [x, h, z] = piers[i]!; o.position.set(x, STREET + h / 2 - 0.4, z); o.scale.y = h - 0.8; });

  // Tegal Mampang station, on the ground between the carriageways: a dark frame, silver panels, the orange roof edge.
  {
    const frame = mat(0x23262d, 0x15171c), panel = mat(0xd3d8dc, 0x4a505a, { roughness: 0.5 }), orange = mat(0xd9693f, 0x8f452a), glass = mat(0x5d7078, 0x2a3440, dark ? { emissive: 0xffd08a, emissiveIntensity: 0.35 } : {});
    block([43.4, 48, 47, 101], 0.9, frame);
    block([43.8, 47.6, 47.4, 100.6], 1.7, glass, 0.9); block([43.7, 47.7, 47.2, 100.8], 2, panel, 2.6);
    many(new THREE.BoxGeometry(4.3, 3.8, 0.16), frame, 14, (o, i) => o.position.set(45.7, STREET + 2.8, 47.4 + i * 4.09));
    block([42.6, 48.8, 46, 102], 0.3, orange, 4.7).rotation.z = 0.05; block([42.9, 48.5, 46.4, 101.6], 0.12, panel, 5.05).rotation.z = 0.05;
    const board = sign(5, 1.1, 512, (g, w, h) => {
      g.fillStyle = "#1d1f26"; g.fillRect(0, 0, w, h); g.fillStyle = "#7b5cd6"; g.beginPath(); g.arc(56, h / 2, 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.textAlign = "center"; g.font = `700 32px ${font}`; g.fillText("13", 56, h / 2 + 2); g.textAlign = "left"; g.font = `700 52px ${font}`; g.fillText("Tegal Mampang", 108, h / 2 + 2);
    });
    board.position.set(45.7, STREET + 3.9, 46.9); board.rotation.y = Math.PI;
  }

  // The Trans building south of the tower, facing the road: a white grid with green glass, a round glass bay and a porch in the
  // middle, the top floor set back under a wide roof on columns, the letters, the mast before a lattice drum; its lower wing
  // on the tower's side and the annex behind.
  const roofGrey = mat(0xaeb0b0, 0x3a3d46), white = mat(0xe2e3e0, 0x565a63), lattice = mat(0xdadcd8, 0x9a9ea8);
  {
    const { trans, transEast, annex } = NEIGHBOURS, grid = facade(dark ? 0x3a3e47 : 0xdfe1df, dark ? 0x1d3a32 : 0x7fbf9f), [x0, x1, z0, z1] = trans.at, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, top = STREET + trans.h;
    const low = 21.7, W = z1 - z0, front = x1, y0 = top + 6.8, seam = mat(0x989c9e, 0x343841), unitM = mat(0xd9dcdc, 0x4b505a), bay = mat(0x6fb896, 0x1f4a3a, { roughness: 0.25, ...(dark ? { emissive: 0x2a6a52, emissiveIntensity: 0.4 } : {}) });
    building(trans.at, low, grid, roofGrey, 5); building([x0 + 2, x1 - 0.6, z0 + 5, z1 - 5], trans.h - low, grid, roofGrey, 1, low);
    building(transEast.at, transEast.h, grid, roofGrey, 5); building(annex.at, annex.h, facade(dark ? 0x3a3c44 : 0xe6e2d8, dark ? 0x202733 : 0x8aa7b0), roofGrey, 10);
    // The front: tall green shop windows between piers, the bay with its rings, the porch with cut corners on four posts.
    block([front, front + 0.3, z0 + 1.5, z1 - 1.5], 5.6, bay);
    many(new THREE.BoxGeometry(0.8, 6, 1.3), white, 8, (o, i) => o.position.set(front + 0.3, STREET + 3, z0 + 0.7 + (i * (W - 1.4)) / 7));
    mesh(new THREE.CylinderGeometry(2.6, 2.6, trans.h + 3, 20), bay, front, STREET + trans.h / 2 + 1.5, cz);
    many(new THREE.TorusGeometry(2.65, 0.08, 6, 20), white, 14, (o, i) => { o.position.set(front, STREET + 8 + i * 1.5, cz); o.rotation.x = Math.PI / 2; });
    const porch = mesh(new THREE.CylinderGeometry(12, 10.6, 1.5, 8).rotateY(Math.PI / 8), roofGrey, front + 4.5, STREET + 7.4, cz);
    porch.scale.x = 0.55;
    many(new THREE.CylinderGeometry(0.5, 0.5, 7, 10), white, 4, (o, i) => o.position.set(front + 7.5, STREET + 3.5, cz - 7.5 + i * 5));
    many(new THREE.CylinderGeometry(0.45, 0.45, 9, 8), white, 6, (o, i) => o.position.set(i < 4 ? front - 1.6 : x0 + 3, STREET + low + 4.4, [z0 + 2, z1 - 2, z0 + 11, z1 - 11, z0 + 3, z1 - 3][i]!));
    // The roof is a shallow tray, wider at its top edge than below, with its seams, parapet, cooling units and a green dome.
    const D = x1 - x0 + 8, B = W + 8, rx = cx + 1;
    mesh(new THREE.CylinderGeometry(1, 0.84, 2.4, 4, 1).rotateY(Math.PI / 4), mat(0xb4b7b8, 0x444852), rx, top + 5.6, cz).scale.set(D / Math.SQRT2, 1, B / Math.SQRT2);
    many(new THREE.BoxGeometry(D, 0.12, 0.14), seam, 13, (o, i) => o.position.set(rx, y0 + 0.05, cz - B / 2 + ((i + 0.5) * B) / 13));
    for (const sd of [-1, 1]) { mesh(new THREE.BoxGeometry(D, 0.7, 0.4), roofGrey, rx, y0 + 0.3, cz + (sd * B) / 2); mesh(new THREE.BoxGeometry(0.4, 0.7, B), roofGrey, rx + (sd * D) / 2, y0 + 0.3, cz); }
    many(new THREE.BoxGeometry(2, 1.5, 2.6), unitM, 14, (o, i) => o.position.set(cx - (i < 7 ? 10 : 15), y0 + 0.8, cz - 15 + (i % 7) * 5));
    many(new THREE.CylinderGeometry(0.7, 0.7, 0.12, 14), seam, 14, (o, i) => o.position.set(cx - (i < 7 ? 10 : 15), y0 + 1.6, cz - 15 + (i % 7) * 5));
    mesh(new THREE.BoxGeometry(0.8, 0.6, 33), unitM, cx - 12.5, y0 + 0.5, cz);
    mesh(new THREE.SphereGeometry(4.6, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), bay, front - 9, y0, cz + 9).scale.y = 0.55;
    const roof = y0, dx = front - 9;
    many(new THREE.BoxGeometry(0.2, 10, 0.2), lattice, 26, (o, i) => o.position.set(dx + Math.cos((i / 26) * Math.PI * 2) * 4, roof + 5, cz + Math.sin((i / 26) * Math.PI * 2) * 4));
    many(new THREE.TorusGeometry(4, 0.16, 6, 28), lattice, 5, (o, i) => { o.position.set(dx, roof + 0.4 + i * 2.35, cz); o.rotation.x = Math.PI / 2; });
    mesh(new THREE.CylinderGeometry(0.5, 0.75, 20, 4), lattice, front - 2.5, roof + 10, cz); mesh(new THREE.CylinderGeometry(0.12, 0.3, 9, 6), lattice, front - 2.5, roof + 24, cz);
    const letters = sign(24, 6, 1024, (g, w, h) => {
      g.fillStyle = dark ? "#c9ced6" : "#3a3d4c"; g.font = `900 210px ${font}`;
      const l = g.measureText("TR").width, r = g.measureText("NS").width, a = 170, x = (w - l - a - r) / 2, y = h / 2 + 8;
      g.fillText("TR", x, y); g.fillText("NS", x + l + a, y);
      const P = [[x + l + 8, 205], [x + l + a - 8, 205], [x + l + a / 2, 50]] as const, mid = [x + l + a / 2, 153] as const, cols = ["#f2c14e", "#e8573f", "#7b5cd6", "#3fae74", "#2e9bd6", "#ef8a3c"];
      P.forEach((p, i) => {
        const q = P[(i + 1) % 3]!, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
        [[p, m], [m, q]].forEach(([u, v], k) => { g.fillStyle = cols[i * 2 + k]!; g.beginPath(); g.moveTo(mid[0], mid[1]); g.lineTo(u![0], u![1]); g.lineTo(v![0], v![1]); g.fill(); });
      });
    });
    letters.position.set(front + 1.5, roof + 3.2, cz); letters.rotation.y = Math.PI / 2;
    // The frame that carries the letters; from behind only it shows.
    many(new THREE.BoxGeometry(0.14, 0.14, 21), seam, 2, (o, i) => o.position.set(front + 1.1, roof + 1.2 + i * 2.6, cz));
    many(new THREE.BoxGeometry(0.16, 4, 0.16), seam, 9, (o, i) => o.position.set(front + 1.1, roof + 2, cz - 10.4 + i * 2.6));
    // The name stone on the forecourt.
    block([front + 13, front + 13.5, z1 - 9, z1 - 3], 1.6, white);
    const stone = sign(5.4, 1, 512, (g, w, h) => {
      g.font = `800 64px ${font}`;
      const l = g.measureText("TRANS").width, x = (w - l - g.measureText("MEDIA").width) / 2;
      g.fillStyle = dark ? "#9db4ff" : "#1f3f9a"; g.fillText("TRANS", x, h / 2); g.fillStyle = "#2e86d6"; g.fillText("MEDIA", x + l, h / 2);
    });
    stone.position.set(front + 13.6, STREET + 0.95, z1 - 6); stone.rotation.y = Math.PI / 2;
  }

  // East: the grey office with a blue glass front, the orange one with its brown grid; low blocks under zinc around them.
  {
    const { datacomm, orange } = NEIGHBOURS;
    building(datacomm.at, datacomm.h, facade(dark ? 0x353942 : 0xb4b9be, dark ? 0x1d2c3c : 0x6f9fc0, true), roofGrey, 10);
    building(orange.at, orange.h, facade(dark ? 0x5a3c22 : 0xc98a45, dark ? 0x2a2320 : 0x6e5a48), mat(0x8f6233, 0x3a2a1c), 10);
    block([4, 20, 31, 44], 2.6, mat(0x4a4f58, 0x23262d), datacomm.h);
    const name = sign(10, 2, 512, (g, w, h) => { g.fillStyle = dark ? "#cfd4da" : "#eef0f2"; g.textAlign = "center"; g.font = `700 66px ${font}`; g.fillText("datacomm", w / 2, h / 2); });
    name.position.set(21.1, STREET + 34, 37.5); name.rotation.y = Math.PI / 2;
  }
  const zinc = [0xb7bcc0, 0xa3a9ad, 0xc6c4bb, 0x9fb0b4];
  for (const [i, [r, h]] of LOWBLOCKS.entries()) { block(r, h, white); block([r[0] - 0.5, r[1] + 0.5, r[2] - 0.5, r[3] + 0.5], 0.5, mat(zinc[i % 4]!, 0x33373f), h); }
  // The school's long red roofs and the mosque with its green dome.
  const tile = mat(0xb4552f, 0x4a2a1c);
  for (const r of [[-110, -62, -90, -80], [-72, -62, -80, -60]] as const) { block(r, 7, white); block([r[0] - 1, r[1] + 1, r[2] - 1, r[3] + 1], 1.2, tile, 7); }
  block([-124, -110, 39, 53], 7, white); mesh(new THREE.SphereGeometry(4.4, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x4f9a78, 0x24503c, { flatShading: false }), -117, STREET + 7, 46);
  mesh(new THREE.CylinderGeometry(0.8, 1, 17, 10), white, -109, STREET + 8.5, 38);

  // North, across the road: the high-rises.
  {
    const { ayala, gayanti, gayantiOffice, mercure } = NEIGHBOURS, flats = facade(dark ? 0x33373f : 0xdfe3e4, dark ? 0x1a2a34 : 0x6fa9b8), blue = facade(dark ? 0x1f2f40 : 0x7fb2d6, dark ? 0x152434 : 0x4d8dbd, true);
    block([82, 162, -84, 10], 14, white); building(ayala.at, ayala.h, flats, roofGrey, 33); building(gayanti.at, gayanti.h, flats, roofGrey, 33);
    building(gayantiOffice.at, gayantiOffice.h, blue, roofGrey, 20); building(mercure.at, mercure.h, blue, roofGrey, 31); block([80, 126, 34, 82], 12, white);
  }

  // The low houses.
  const H = [...houses(rnd), ...(far ? houses(seeded(11), true) : [])], unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const WALL = dark ? [0x2a2c33, 0x302f36, 0x2c3036, 0x34302f] : [0xf2ede2, 0xe8dfcf, 0xdfe7e4, 0xf0dcc8, 0xe9e8e6, 0xd8e2d2], TILE = dark ? [0x4a2a1e, 0x54301f, 0x45281f] : [0xc4603a, 0xb4552f, 0xd07a48, 0xa84c33, 0x9c5a3c];
  const hip = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0), plain = mat(0xffffff, 0xffffff);
  many(unit, plain, H.length, (o, i, c) => { const h = H[i]!; o.position.set(h.x, STREET, h.z); o.scale.set(h.w, h.h, h.d); c.setHex(WALL[i % WALL.length]!); });
  const tiled = H.filter((h) => !h.zinc), tin = H.filter((h) => h.zinc);
  many(hip, plain, tiled.length, (o, i, c) => { const h = tiled[i]!; o.position.set(h.x, STREET + h.h, h.z); o.scale.set(h.w * 1.1, 1.7 + (i % 5) * 0.18, h.d * 1.1); c.setHex(TILE[(i * 7) % TILE.length]!); });
  many(unit, plain, tin.length, (o, i, c) => { const h = tin[i]!; o.position.set(h.x, STREET + h.h, h.z); o.scale.set(h.w * 1.08, 0.25, h.d * 1.08); o.rotation.z = (i % 2 ? 1 : -1) * 0.09; c.setHex(dark ? 0x33373f : zinc[i % 4]!); });
  // Water tanks on the flat ones: orange and blue, as on every other roof here.
  many(new THREE.CylinderGeometry(0.55, 0.55, 1.3, 8), plain, Math.floor(tin.length / 2), (o, i, c) => { const h = tin[i * 2]!; o.position.set(h.x + 1.4, STREET + h.h + 1.1, h.z - 1.2); c.setHex(dark ? 0x3a4a60 : i % 3 ? 0xe58a3a : 0x3f7fc4); });
  // Doors, windows and a few awnings on the sides that face the office (east and north); some windows lit at night.
  const FRONT = H.flatMap((h, i) => {
    const out: { x: number; y: number; z: number; w: number; h: number; east: boolean; c: number }[] = [], pane = (n: number) => (dark ? (n % 7 < 2 ? 0xffd08a : 0x14161b) : 0x6d8892);
    const add = (east: boolean, along: number, y: number, w: number, hh: number, c: number) => out.push({ x: h.x + (east ? along : h.w / 2), z: h.z + (east ? h.d / 2 : along), y, w, h: hh, east, c });
    add(true, -h.w * 0.25, 1.1, 1, 2.2, dark ? 0x2a1f18 : [0x7a4a30, 0x4f6f8a, 0x8a8d90][i % 3]!);
    add(true, h.w * 0.2, 1.7, 1.5, 1.1, pane(i)); add(false, h.d * 0.22, 1.7, 1.4, 1.1, pane(i * 3 + 1));
    if (h.h > 6) { add(true, -h.w * 0.22, 4.7, 1.3, 1.2, pane(i * 5 + 2)); add(true, h.w * 0.22, 4.7, 1.3, 1.2, pane(i + 4)); add(false, 0, 4.7, 1.8, 1.2, pane(i * 2 + 3)); }
    if (h.h > 8) { add(true, 0, 7.4, 2.2, 1.1, pane(i + 1)); add(false, 0, 7.4, 1.8, 1.1, pane(i + 5)); }
    return out;
  });
  many(new THREE.BoxGeometry(1, 1, 0.12), dark ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : plain, FRONT.length, (o, i, c) => { const f = FRONT[i]!; o.position.set(f.x, STREET + f.y, f.z); o.scale.set(f.w, f.h, 1); if (!f.east) o.rotation.y = Math.PI / 2; c.setHex(f.c); });
  const AWN = H.filter((_, i) => i % 4 === 0);
  many(new THREE.BoxGeometry(1, 0.1, 1.5), plain, AWN.length, (o, i, c) => { const h = AWN[i]!; o.position.set(h.x, STREET + 2.7, h.z + h.d / 2 + 0.6); o.scale.x = h.w * 0.8; o.rotation.x = 0.22; c.setHex(dark ? 0x2a2e36 : [0x3f8f6a, 0xd05a3c, 0x4a7fb4, 0xe0b04a][i % 4]!); });

  // Trees: the broad dark ones along the road, palms on the forecourt, others between the houses.
  const TREES: [number, number, number][] = [], PALMS: [number, number][] = [[24, -14], [28, -20], [28, 14], [27, 22], [14, -24], [2, -24], [-10, -24]];
  for (let z = -300; z <= 320; z += 13) if (z < -14 || z > 14) { if (z < 44 || z > 104) TREES.push([33.5, z + rnd() * 4, 1 + rnd() * 0.5]); TREES.push([58 + rnd() * 3, z + (z < -20 ? 400 : 0), 0.9 + rnd() * 0.4]); }
  PALMS.push([-13, -26], [-13, -31], [-10, -62], [0, -62], [10, -62], [20, -62]);
  for (let i = 0; i < 260; i++) { const x = (rnd() - 0.55) * 560, z = (rnd() - 0.5) * 580; if (!taken(x, z, 3)) TREES.push([Math.round(x / 51.6) * 51.6, z, 0.7 + rnd() * 0.5]); }
  for (let i = 0; i < 26; i++) TREES.push([i % 2 ? 6 + rnd() * 24 : 2 + rnd() * 30, i % 2 ? 84 + rnd() * 116 : -280 + rnd() * 108, 0.7 + rnd() * 0.4]);
  const trunk = mat(0x7a5a3c, 0x33281f), leaf = mat(0x4b8a45, 0x1f3a26);
  many(new THREE.CylinderGeometry(0.35, 0.5, 4, 6), trunk, TREES.length, (o, i) => { const [x, z, k] = TREES[i]!; o.position.set(x, STREET + 2 * k, z); o.scale.setScalar(k); });
  many(new THREE.IcosahedronGeometry(3.2, 1), leaf, TREES.length * 2, (o, i, c) => {
    const [x, z, k] = TREES[i >> 1]!, up = i % 2;
    o.position.set(x + (up ? 0.9 : -0.6) * k, STREET + (up ? 7.2 : 5.6) * k, z + (up ? -0.8 : 0.7) * k); o.scale.set(k * (up ? 0.85 : 1.15), k * 0.7, k * (up ? 0.85 : 1.15)); o.rotation.y = i;
    c.setHex(i % 3 ? 0xffffff : 0xd8e6c0);
  });
  many(new THREE.CylinderGeometry(0.22, 0.34, 9, 6), trunk, PALMS.length, (o, i) => o.position.set(PALMS[i]![0], STREET + 4.5, PALMS[i]![1]));
  many(new THREE.ConeGeometry(0.55, 4.2, 4).rotateX(Math.PI / 2).translate(0, 0, 2), leaf, PALMS.length * 8, (o, i) => { const [x, z] = PALMS[i >> 3]!; o.position.set(x, STREET + 9.1, z); o.rotation.set(0.32, ((i % 8) / 8) * Math.PI * 2, 0, "YXZ"); o.scale.y = 0.25; });
  // Street lamps: white poles with an arm, lit at night.
  const pole = mat(0xe9ebec, 0x70747e), lamp = new THREE.MeshStandardMaterial({ color: 0xf4efe0, emissive: 0xffd9a0, emissiveIntensity: dark ? 2.4 : 0 });
  many(new THREE.CylinderGeometry(0.1, 0.16, 10, 6), pole, 22, (o, i) => o.position.set(35, STREET + 5, -300 + i * 28));
  many(new THREE.BoxGeometry(3, 0.12, 0.12), pole, 22, (o, i) => { o.position.set(36.4, STREET + 10.1, -300 + i * 28); o.rotation.z = 0.12; });
  many(new THREE.BoxGeometry(1, 0.14, 0.36), lamp, 22, (o, i) => o.position.set(37.7, STREET + 10.2, -300 + i * 28));

  // The skyline: Kuningan to the north and north-east, almost nothing to the south.
  for (let i = 0; i < 44; i++) {
    const a = (rnd() - 0.35) * 2.6, r = 430 + rnd() * 330, w = 20 + rnd() * 18, h = 60 + rnd() * 150;
    const glass = i % 3 === 0, m = glass ? facade(dark ? 0x1c2836 : 0x9fc4da, dark ? 0x141e2a : 0x7fb0cc, true) : facade(dark ? 0x23262d : 0xd3dadd, dark ? 0x171a20 : 0xa9bcc6);
    if (i < 12) building([Math.cos(a) * r - w / 2, Math.cos(a) * r + w / 2, Math.sin(a) * r - w / 2, Math.sin(a) * r + w / 2], h, m, roofGrey, Math.round(h / 4));
    else block([Math.cos(a) * r - w / 2, Math.cos(a) * r + w / 2, Math.sin(a) * r - w / 2, Math.sin(a) * r + w / 2], h, mat(0xc3d0d8, 0x1b1e26));
  }

  // Traffic: cars and motorbikes keep left on both carriageways, buses use the busway down to the station.
  const LANES = [[38, 1], [40.8, 1], [50.2, -1], [53, -1]] as const, PAINT = [0xf4f5f7, 0x2a2c34, 0xb4b8bc, 0xd8343a, 0x2e6f9f, 0xe8e2d4], CARS = 64, BIKES = 48, SPAN = 720;
  const car = many(new THREE.BoxGeometry(1.8, 0.8, 4.2), plain, CARS, (_o, i, c) => c.setHex(PAINT[(i * 5) % 6]!)), cabin = many(new THREE.BoxGeometry(1.6, 0.7, 2.3), mat(0x2a3440, 0x14171d), CARS, () => {});
  const bike = many(new THREE.BoxGeometry(0.5, 0.9, 1.7), plain, BIKES, (_o, i, c) => c.setHex([0x2a2c34, 0xb03a34, 0x2f5f9f][i % 3]!)), rider = many(new THREE.BoxGeometry(0.55, 0.9, 0.5), plain, BIKES, (_o, i, c) => c.setHex([0x3fae4a, 0x3a4a66, 0x54585f, 0x3fae4a][i % 4]!));
  for (const m of [car, cabin, bike, rider]) m.frustumCulled = false;
  const wrap = (z: number) => ((((z + SPAN / 2) % SPAN) + SPAN) % SPAN) - SPAN / 2, o = new THREE.Object3D();
  const place = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number) => { o.position.set(x, STREET + y, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); };
  const gap = Array.from({ length: CARS + BIKES }, () => rnd());
  const line = (path: readonly P3[]) => new THREE.CurvePath<THREE.Vector3>().curves.concat(path.slice(1).map((b, i) => new THREE.LineCurve3(new THREE.Vector3(...path[i]!), new THREE.Vector3(...b))));
  const ROUTES = [line([[41.9, 0, 104], [42.2, 0, 44], ...westbound, [57.5, 14, -560]]), line([[59.5, 14, -560], [59.5, 14, -288], [57.5, 0, -30], [49.4, 0, 30], [49.2, 0, 104]])].map((cs) => ({ cs, len: cs.reduce((n, c) => n + c.getLength(), 0) }));
  const BUS = 9, busBlue = mat(0x1f63b0, 0x1b4d7a), busWhite = mat(0xf4f5f7, 0xc9ced6), busGlass = mat(0x26323f, 0x26323f, dark ? { emissive: 0xffdf90, emissiveIntensity: 0.9 } : {});
  const buses = [0, 1, 2, 3].map((i) => {
    const g = new THREE.Group();
    city.add(g);
    mesh(new THREE.BoxGeometry(2.5, 2.2, 12), busBlue, 0, 1.5, 0, g); mesh(new THREE.BoxGeometry(2.55, 0.85, 11.6), busGlass, 0, 1.95, 0, g); mesh(new THREE.BoxGeometry(2.4, 0.3, 11.8), busWhite, 0, 2.72, 0, g);
    return { g, route: ROUTES[i % 2]!, at: i < 2 ? 0.2 : 0.7 };
  });
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  const point = (r: (typeof ROUTES)[number], d: number, out: THREE.Vector3) => {
    for (const c of r.cs) { const l = c.getLength(); if (d <= l) { c.getPoint(d / l, out); break; } d -= l; c.getPoint(1, out); }
    out.y += STREET + 0.15;
  };
  return (t) => {
    for (let i = 0; i < CARS; i++) {
      const [x, dir] = LANES[i % 4]!, n = Math.floor(i / 4), z = wrap(-SPAN / 2 + (n + gap[i]! * 0.5) * (SPAN / (CARS / 4)) + dir * t * (7 + (i % 4)));
      place(car, i, x, 0.75, z); place(cabin, i, x, 1.45, z - dir * 0.3);
    }
    for (let i = 0; i < BIKES; i++) {
      const left = i % 2, z = wrap((i / BIKES) * SPAN + gap[CARS + i]! * 9 + (left ? 1 : -1) * t * 9.5), x = (left ? 36.7 : 51.6) + (gap[CARS + i]! - 0.5) * 0.7;
      place(bike, i, x, 0.65, z); place(rider, i, x, 1.4, z);
    }
    for (const m of [car, cabin, bike, rider]) m.instanceMatrix.needsUpdate = true;
    for (const b of buses) {
      const d = (b.at * b.route.len + t * BUS) % (b.route.len - 1);
      point(b.route, d, p); point(b.route, d + 1, q);
      b.g.position.copy(p); b.g.lookAt(q);
    }
  };
}
