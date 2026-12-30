import * as THREE from "three";
import { bead, pad, rim, round, softBox, softRoof, sweep } from "./clay-city";
import { facade, roofTop, unit, walls, windowed, type Skin } from "./facade";
import { hipped } from "./garden";
import { Heap } from "./heap";
import { STREET, seeded, type Rect, type Town } from "./town";

/**
 * The buildings round the tower that have a place and a look of their own (PRD §12.12.7a), after photos of 2022 to 2025 and
 * satellite pictures up to July 2025: the Trans building with its white roof shells and the lattice ring, the annex with its
 * dishes, Datacomm and the orange office, the two high-rises across the road, and between those a concrete base that was
 * never finished, plants growing on it. Then the shops and warehouses, the school, and the skyline.
 */
export const NEIGHBOURS = {
  trans: { at: [-66, -23, -60, -18], h: 26 }, transEast: { at: [-66, -32, -18, 3], h: 21 }, annex: { at: [-96, -77, -53, -1], h: 36 },
  datacomm: { at: [3, 21, 30, 45], h: 38 }, orange: { at: [0, 20, 53, 75], h: 41 }, arcade: { at: [23, 30.6, 31, 44], h: 12 },
  gayanti: { at: [98, 134, -80, -50], h: 118 }, mercure: { at: [86, 122, 40, 76], h: 108 }, base: { at: [77, 148, -46, 33], h: 13 },
} as const satisfies Record<string, { at: Rect; h: number }>;
/** Shops, workshops and warehouses under zinc: footprint and height. */
export const LOWBLOCKS: readonly (readonly [Rect, number])[] = [
  [[-6, 4, 84, 92], 5], [[-26, -14, 46, 72], 6], [[-34, -16, 80, 90], 7], [[-54, -34, 34, 58], 6], [[-52, -36, 66, 90], 8], [[-58, -42, 98, 114], 5],
  [[12, 30, -103, -88], 6], [[-20, -4, -110, -92], 5], [[8, 28, -122, -107], 7], [[-24, 0, -134, -114], 5], [[6, 26, -158, -130], 5],
  [[70, 170, -212, -186], 9], [[180, 260, -160, -100], 8], [[70, 150, -250, -218], 8], [[150, 200, -80, -40], 7],
];

/** The walls of windows, one look for each building; the last three are the skyline's. */
const skins = (c: Town["c"]) => {
  const of = (kind: Skin["kind"], wall: number, glass: number, lit = 2): Skin => ({ kind, wall: c(wall), glass: c(glass), lit });
  return {
    grid: of("punched", 0xffffff, 0x6fc9a5), cream: of("punched", 0xffefd2, 0x7cc0dc), bay: of("curtain", 0xeaf6f0, 0x6fd0aa, 5),
    panels: of("band", 0xd5dee6, 0x6a9fc9), blue: of("curtain", 0xb9d8ec, 0x5aa5e0, 3), rust: of("band", 0xf5a04a, 0x5d6b85), low: of("band", 0xb7a48f, 0x5f7f9a),
    flats: of("punched", 0xf7f5f0, 0x7fb4d4, 3), office: of("band", 0xe3eef5, 0x4f9bd0), far1: of("curtain", 0xc9e2f0, 0x8fc4e4), far2: of("punched", 0xf0ece6, 0x9fc6dc), far3: of("band", 0xdfe3ea, 0x8fb2cc),
  };
};

/** Letters or a name on a wall, drawn on a clear sheet. */
export function sign(town: Town, w: number, h: number, px: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.Mesh {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = px; c.height = Math.round((px * h) / w);
  g.textBaseline = "middle"; draw(g, px, c.height);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false }));
  town.root.add(o);
  return o;
}

export function buildNeighbours(town: Town): void {
  const { dark, c, clay, glaze, many } = town, skin = skins(c), Y = STREET, body = new Heap(), glass = new Heap();
  const font = getComputedStyle(document.body).fontFamily, white = c(0xffffff), grey = c(0xc9d3da), steel = c(0xdfe6eb), pane = c(0x6fb6d8, 0x8f7a58), roof = c(0xb9cfdd);
  const post = (x: number, z: number, y: number, h: number, r: number, col: number) => body.add(new THREE.CapsuleGeometry(r, Math.max(0.01, h - 2 * r), 3, 10), { x, y: y + h / 2, z, c: col });
  const tube = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; town.root.add(o); };

  // The Trans building, its lower wing and the annex: a white grid with green glass, a fat band at every floor.
  {
    const { trans, transEast, annex } = NEIGHBOURS, [x0, x1, z0, z1] = trans.at, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, low = 21.7, front = x1, top = Y + trans.h, y0 = top + 6.8;
    const grid = facade(town, skin.grid), cream = facade(town, skin.cream);
    walls(town, trans.at, low, grid, 5); walls(town, [x0 + 2, x1 - 0.6, z0 + 5, z1 - 5], trans.h - low, grid, 1, { y: low });
    walls(town, transEast.at, transEast.h, grid, 5); walls(town, annex.at, annex.h, cream, 10);
    const floors = ([a0, a1, b0, b1]: Rect, h: number, n: number, col: number) => { for (let f = 1; f <= n; f++) body.add(sweep(round(a0, a1, b0, b1, 0.9), bead(0, 0.6, 0.45)), { y: Y + (h * f) / n - 0.45, c: col }); };
    floors(trans.at, low, 5, white); floors(transEast.at, transEast.h, 5, white); floors(annex.at, annex.h, 10, c(0xffefd2));
    body.add(pad(x1 - x0, 0.4, z1 - z0, 0.9), { x: cx, y: Y + low - 0.2, z: cz, c: roof });
    roofTop(town, body, transEast.at, transEast.h, 0xffffff, 31); roofTop(town, body, annex.at, annex.h, 0xffefd2, 32, false);
    // The annex's roof carries the station's dishes, all turned to the same part of the sky.
    for (let i = 0; i < 8; i++) {
      const r = 1.9 + (i % 3) * 0.5, x = annex.at[0] + 5 + (i % 2) * 8.5, z = annex.at[2] + 6 + Math.floor(i / 2) * 12.5 + (i % 2) * 3, y = Y + annex.h + 1.6 + r * 0.3, tilt = { rx: 0.5, ry: 0.5 };
      const bowl = [[0, -0.42], [0.5, -0.32], [0.86, -0.02], [1, 0.3], [0.94, 0.36], [0.8, 0.1], [0.46, -0.16], [0, -0.24]].map(([a, b]) => new THREE.Vector2(a! * r, b! * r));
      post(x, z, Y + annex.h, 2, 0.3, grey); body.add(new THREE.LatheGeometry(bowl, 20), { x, y, z, ...tilt, c: white }).add(new THREE.CapsuleGeometry(0.13, r * 0.8, 3, 8).translate(0, r * 0.35, 0), { x, y, z, ...tilt, c: c(0xf26a5c) });
    }

    // Its front: green shop windows between piers, the round glass bay, the dark porch on four posts.
    const bay = facade(town, skin.bay), half = new THREE.CylinderGeometry(2.6, 2.6, trans.h + 3, 28, 1, true), ru = half.getAttribute("uv");
    for (let i = 0; i < ru.count; i++) ru.setXY(i, ru.getX(i) * 2, ru.getY(i) * 2);
    tube(half, bay, front, Y + trans.h / 2 + 1.5, cz); walls(town, [front - 1, front + 0.3, z0 + 1.5, z1 - 1.5], 5.6, bay, 1, { bay: 3, r: 0.2 });
    for (let i = 0; i < 6; i++) { const z = z0 + 0.9 + (i * (z1 - z0 - 1.8)) / 5; body.box(front - 0.2, front + 0.9, Y, Y + 6, z - 0.75, z + 0.75, white, 0.3); }
    for (let i = 0; i < 6; i++) body.add(new THREE.TorusGeometry(2.66, 0.26, 7, 24).rotateX(Math.PI / 2), { x: front, y: Y + 8.6 + i * 3.6, z: cz, c: white });
    body.add(new THREE.SphereGeometry(1, 28, 14), { x: front + 3.6, y: Y + 6.9, z: cz, sx: 6.6, sy: 1.1, sz: 9.6, c: c(0x7b8fa8) });
    for (let i = 0; i < 4; i++) post(front + 7.6, cz - 6.6 + i * 4.4, Y, 6.6, 0.5, white);
    for (const [x, z] of [[front - 1.6, z0 + 2], [front - 1.6, z1 - 2], [front - 1.6, z0 + 11], [front - 1.6, z1 - 11], [x0 + 3, z0 + 3], [x0 + 3, z1 - 3]] as const) post(x, z, Y + low - 0.4, 11, 0.65, white);

    // The roof (satellite, 2023): a blue-grey deck, and at both ends white shells that curve in towards the ring.
    const D = x1 - x0 + 6, B = z1 - z0 + 6, rx = cx + 1, shell = c(0xfffaf0);
    body.add(pad(D, 1.4, B, 1.6), { x: rx, y: y0 - 1.4, z: cz, c: roof }).add(sweep(round(rx - D / 2, rx + D / 2, cz - B / 2, cz + B / 2, 1.6), rim(-1.2, 2, 0.8)), { y: y0, c: white });
    for (const sd of [-1, 1]) {
      body.add(new THREE.CapsuleGeometry(1, 6, 8, 20).rotateZ(Math.PI / 2), { x: rx - 5.6, y: y0, z: cz + sd * (B / 2 - 4.4), sx: (D - 13) / 8, sy: 1.9, sz: 3.3, c: shell });
      for (let i = 0; i < 2; i++) body.add(new THREE.SphereGeometry(1, 22, 12), { x: rx + D / 2 - 6.6, y: y0, z: cz + sd * (B / 2 - 5.2 - i * 6.6), sx: 5.4, sy: 2.4, sz: 3.7, c: shell });
    }
    // Machines: a row of big cooling units, a fat air duct, blue tanks, a lift house.
    for (let i = 0; i < 8; i++) unit(body, cx - (i < 4 ? 9.4 : 14.4), y0, cz - 12 + (i % 4) * 7.6, c, 1.9);
    body.box(cx - 3.8, cx - 1.8, y0, y0 + 1.8, cz - 12, cz + 6, steel, 0.5).box(cx - 2.6, cx + 5, y0, y0 + 1.6, cz + 4.2, cz + 6, steel, 0.5);
    for (let i = 0; i < 3; i++) body.add(new THREE.CapsuleGeometry(1.15, 1, 5, 16), { x: cx + 2.8, y: y0 + 1.6, z: cz - 8 + i * 2.9, c: c(0x5f9eea) });
    body.box(cx + 4.4, cx + 9, y0, y0 + 3.2, cz - 2.5, cz + 2.8, white, 0.5);

    // The lattice ring and the mast before it.
    const dx = front - 9;
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; post(dx + Math.cos(a) * 4, cz + Math.sin(a) * 4, y0, 10, 0.24, white); }
    for (let i = 0; i < 4; i++) body.add(new THREE.TorusGeometry(4, 0.3, 7, 32).rotateX(Math.PI / 2), { x: dx, y: y0 + 0.7 + i * 2.9, z: cz, c: white });
    for (let i = 0; i < 5; i++) post(front - 2.5, cz, y0 + i * 5.4, 6, 0.62 - i * 0.09, i % 2 ? c(0xf26a5c) : white);

    const letters = sign(town, 24, 6, 1024, (g, w, h) => {
      g.fillStyle = dark ? "#c9ced6" : "#3a3d4c"; g.font = `900 210px ${font}`;
      const l = g.measureText("TR").width, r = g.measureText("NS").width, a = 170, x = (w - l - a - r) / 2, y = h / 2 + 8;
      g.fillText("TR", x, y); g.fillText("NS", x + l + a, y);
      const P = [[x + l + 8, 205], [x + l + a - 8, 205], [x + l + a / 2, 50]] as const, mid = [x + l + a / 2, 153] as const, cols = ["#f2c14e", "#e8573f", "#7b5cd6", "#3fae74", "#2e9bd6", "#ef8a3c"];
      P.forEach((p, i) => {
        const q = P[(i + 1) % 3]!, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
        [[p, m], [m, q]].forEach(([u, v], k) => { g.fillStyle = cols[i * 2 + k]!; g.beginPath(); g.moveTo(mid[0], mid[1]); g.lineTo(u![0], u![1]); g.lineTo(v![0], v![1]); g.fill(); });
      });
    });
    letters.position.set(front + 3.2, y0 + 3.2, cz); letters.rotation.y = Math.PI / 2;
    // The frame that carries the letters; from behind only it shows.
    for (const y of [1.2, 3.8]) body.add(new THREE.CapsuleGeometry(0.17, 21, 3, 8).rotateX(Math.PI / 2), { x: front + 2.8, y: y0 + y, z: cz, c: grey });
    for (let i = 0; i < 5; i++) post(front + 2.8, cz - 10.4 + i * 5.2, y0 - 0.6, 5, 0.17, grey);
    // The name stone on the forecourt.
    body.box(front + 12.8, front + 13.55, Y, Y + 1.8, z1 - 9.2, z1 - 2.8, white, 0.25);
    const stone = sign(town, 5.4, 1, 512, (g, w, h) => {
      g.font = `800 64px ${font}`;
      const l = g.measureText("TRANS").width, x = (w - l - g.measureText("MEDIA").width) / 2;
      g.fillStyle = dark ? "#9db4ff" : "#1f3f9a"; g.fillText("TRANS", x, h / 2); g.fillStyle = "#2e86d6"; g.fillText("MEDIA", x + l, h / 2);
    });
    stone.position.set(front + 13.6, Y + 0.95, z1 - 6); stone.rotation.y = Math.PI / 2;
  }

  // East: Datacomm in grey panels with a blue glass front, the orange office with dark glass between its panels, and at the
  // road the low one with a stone arch.
  {
    const { datacomm, orange, arcade } = NEIGHBOURS, [dx0, dx1, dz0, dz1] = datacomm.at, [ox0, ox1, oz0, oz1] = orange.at, amber = c(0xffa94d), sand = c(0xf0dcb8);
    walls(town, datacomm.at, datacomm.h, facade(town, skin.panels), 10); walls(town, [dx0 + 3, dx1 + 0.7, dz0 + 4, dz1 + 0.8], datacomm.h - 5, facade(town, skin.blue), 9);
    body.box(dx0 - 0.4, dx0 + 2.4, Y, Y + datacomm.h + 1.2, dz0 - 0.4, dz0 + 3, white, 0.5).box(dx1 - 2, dx1 + 0.45, Y, Y + datacomm.h + 1.2, dz0 - 0.4, dz0 + 3.4, white, 0.5);
    roofTop(town, body, datacomm.at, datacomm.h, 0xe3eaef, 41); body.box(5, 19, Y + datacomm.h, Y + datacomm.h + 2.8, 32, 42, c(0x9fb2c4), 0.6);
    walls(town, orange.at, orange.h, facade(town, skin.rust), 10);
    for (const x of [ox0, (ox0 + ox1) / 2 - 1, ox1 - 2]) for (const z of [oz0 - 0.5, oz1 - 0.3]) body.box(x, x + 2, Y, Y + orange.h + 3, z, z + 0.8, amber);
    for (const z of [oz0, (oz0 + oz1) / 2 - 1.2, oz1 - 2.4]) for (const x of [ox0 - 0.5, ox1 - 0.3]) body.box(x, x + 0.8, Y, Y + orange.h + 3, z, z + 2.4, amber);
    roofTop(town, body, orange.at, orange.h, 0xffa94d, 42);
    // The open frame over its roof.
    for (let i = 0; i < 5; i++) body.box(ox0 + 0.8 + i * 4.3, ox0 + 1.5 + i * 4.3, Y + orange.h + 2.4, Y + orange.h + 3.1, oz0, oz0 + 7, amber);
    const name = sign(town, 10, 2, 512, (g, w, h) => { g.fillStyle = dark ? "#cfd4da" : "#f4f6f7"; g.textAlign = "center"; g.font = `700 66px ${font}`; g.fillText("datacomm", w / 2, h / 2); });
    name.position.set(dx1 + 0.8, Y + 35.4, 38.4); name.rotation.y = Math.PI / 2;
    walls(town, arcade.at, arcade.h, facade(town, skin.low), 3); roofTop(town, body, arcade.at, arcade.h, 0xc9b49a, 43);
    const mid = (arcade.at[2] + arcade.at[3]) / 2, x = arcade.at[1] + 0.2;
    body.add(new THREE.TorusGeometry(3.7, 0.6, 10, 20, Math.PI).rotateY(Math.PI / 2), { x, y: Y + arcade.h - 1.4, z: mid, c: sand }); for (const sd of [-1, 1]) post(x, mid + sd * 3.7, Y, arcade.h - 0.8, 0.6, sand);
  }

  // North, across the road: the flats with their balconies, the round-ended office tower, and the base nobody finished.
  {
    const { gayanti, mercure, base } = NEIGHBOURS, [gx0, gx1, gz0, gz1] = gayanti.at, [mx0, mx1, mz0, mz1] = mercure.at, r = (mx1 - mx0) / 2, mx = (mx0 + mx1) / 2;
    const flats = facade(town, skin.flats), office = facade(town, skin.office), fat = c(0xfffaf2);
    walls(town, gayanti.at, gayanti.h, flats, 33); roofTop(town, body, gayanti.at, gayanti.h, 0xf7f5f0, 51);
    for (const [x, z] of [[gx0 + 8, gz0 - 0.8], [gx1 - 14, gz1 - 1], [gx0 - 1, gz0 + 10]] as const) body.box(x, x + (x < gx0 ? 1.4 : 6), Y, Y + gayanti.h + 5, z, z + (x < gx0 ? 10 : 1.8), c(0xd8e6ee), 0.4);
    many(softBox(1.7, 1.3, 5.6, 0.35), clay, 32 * 2, (o, i, k) => { o.position.set(gx0 - 0.75, Y + 6 + Math.floor(i / 2) * 3.576, gz0 + 5 + (i % 2) * 19); k.setHex(fat); });
    many(softBox(6.6, 1.3, 1.7, 0.35), clay, 32 * 3, (o, i, k) => { o.position.set(gx0 + 5 + (i % 3) * 12, Y + 6 + Math.floor(i / 3) * 3.576, gz1 + 0.75); k.setHex(fat); });
    const end = new THREE.CylinderGeometry(r, r, mercure.h, 36, 1, true, -Math.PI / 2, Math.PI), eu = end.getAttribute("uv");
    for (let i = 0; i < eu.count; i++) eu.setXY(i, (eu.getX(i) * Math.round((Math.PI * r) / 3.6)) / 4, (eu.getY(i) * 28) / 4);
    walls(town, [mx0, mx1, mz0, mz1 - r], mercure.h, office, 28, { r: 0.2 }); tube(end, office, mx, Y + mercure.h / 2, mz1 - r);
    // Its outline from above, half a circle at the far end: a fat ring at every other floor and a fat rim on the roof.
    const big = round(mx0, mx1, mz0, mz1, r, 12), line = [...big.slice(0, 13), ...round(mx0, mx1, mz0, mz1, 1).slice(5, 15), ...big.slice(39, 52)];
    for (let f = 2; f < 28; f += 2) body.add(sweep(line, bead(0, 0.9, 0.6)), { y: Y + (f * mercure.h) / 28 - 0.45, c: white });
    body.add(sweep(line, rim(-0.4, 2, 0.9)), { y: Y + mercure.h, c: white }).add(new THREE.CylinderGeometry(r - 0.2, r - 0.2, 0.4, 36, 1, false, -Math.PI / 2, Math.PI), { x: mx, y: Y + mercure.h, z: mz1 - r, c: roof }).add(pad(mx1 - mx0 - 0.4, 0.4, mz1 - r - mz0, 0.4), { x: mx, y: Y + mercure.h - 0.2, z: (mz0 + mz1 - r) / 2, c: roof }).box(mx - 5, mx + 5, Y + mercure.h, Y + mercure.h + 4, mz0 + 4, mz0 + 12, white, 0.6);
    for (let i = 0; i < 4; i++) unit(body, mx - 9 + i * 6, Y + mercure.h + 0.2, mz1 - r + 4, c, 2);

    // Floors on fat columns, open to the weather, with holes for lifts and stairs.
    const [bx0, bx1, bz0, bz1] = base.at, raw = c(0xdcd3c4), wet = c(0xc4b9a8), hole = c(0x8a8071);
    for (const y of [4.2, 8.6, base.h]) body.add(pad(bx1 - bx0, 0.8, bz1 - bz0, 1.2), { x: (bx0 + bx1) / 2, y: Y + y - 0.8, z: (bz0 + bz1) / 2, c: y === base.h ? raw : wet });
    body.box(bx0 + 7, bx1 - 1, Y, Y + base.h - 0.6, bz0 + 7, bz1 - 7, hole);
    for (let x = bx0 + 1.4; x < bx1; x += 8.6) for (let z = bz0 + 1.4; z < bz1; z += 8.4) if (x < bx0 + 8 || z < bz0 + 8 || z > bz1 - 8) body.add(new THREE.CylinderGeometry(0.62, 0.62, base.h - 0.4, 10), { x, y: Y + base.h / 2 - 0.2, z, c: raw });
    for (const [x, z, w, d] of [[98, -30, 5, 8], [92, 8, 9, 6], [112, -8, 12, 9], [126, -28, 7, 7], [132, 12, 8, 11], [86, -14, 3, 4], [86, 20, 3, 4], [104, 22, 5, 3]] as const) body.add(pad(w, 0.1, d, 0.6), { x: x + w / 2, y: Y + base.h - 0.02, z: z + d / 2, c: hole });
    const rnd = seeded(71);
    for (let i = 0; i < 18; i++) { const x = bx0 + 2 + rnd() * (bx1 - bx0 - 4), z = bz0 + 2 + rnd() * (bz1 - bz0 - 4); post(x, z, Y + base.h - 0.6, 1.8 + rnd() * 1.4, 0.45, raw); }
    for (const z of [bz0 + 12, bz0 + 26, bz0 + 44, bz0 + 58]) body.box(bx0 - 7, bx0 + 0.2, Y + base.h - 5.2, Y + base.h - 4.4, z, z + 0.8, raw).box(bx0 - 7, bx0 - 6.2, Y, Y + base.h - 4.5, z, z + 0.8, raw);
    body.box(bx0 - 7, bx0 - 6.2, Y + base.h - 5.2, Y + base.h - 4.4, bz0 + 12, bz0 + 58.8, raw);
  }

  // Shops, workshops and warehouses: plump walls, thick roofs in two slopes, round-cornered doors.
  const SHEET = [0xb8dcec, 0xf6cfa0, 0xcfe8d8, 0xd9e2ea, 0xf5b8a4] as const;
  for (const [i, [[x0, x1, z0, z1], h]] of LOWBLOCKS.entries()) {
    const across = x1 - x0 < z1 - z0, w = across ? x1 - x0 : z1 - z0, long = across ? z1 - z0 : x1 - x0, spans = Math.max(1, Math.round(w / 16)), part = w / spans;
    body.box(x0, x1, Y, Y + h, z0, z1, c([0xfff3dc, 0xffe6cc, 0xeef2ee][i % 3]!), 0.4);
    for (let k = 0; k < spans; k++) { const mid = (across ? x0 : z0) + (k + 0.5) * part; body.add(softRoof(0.5, 0.03), { x: across ? mid : (x0 + x1) / 2, y: Y + h - 0.3, z: across ? (z0 + z1) / 2 : mid, ry: across ? Math.PI / 2 : 0, sx: long + 1.4, sy: part * 0.2 + 0.6, sz: part + 1.1, c: c(SHEET[(i + k) % SHEET.length]!) }); }
    for (let k = 0; k < 2; k++) { const z = z0 + ((k + 0.5) * (z1 - z0)) / 2, x = x0 + ((k + 0.5) * (x1 - x0)) / 2; body.box(x1 - 0.1, x1 + 0.12, Y, Y + Math.min(3.6, h - 1), z - 1.6, z + 1.6, c([0x8fa6bd, 0x7fb4d8][k]!), 0.1); glass.box(x - 1.6, x + 1.6, Y + h * 0.42, Y + h * 0.74, z1 - 0.1, z1 + 0.1, pane, 0.09); }
  }
  // The school's long red roofs and the small mosque with its green dome.
  for (const r of [[-110, -62, -104, -94], [-72, -62, -94, -89.5]] as const) { body.box(r[0], r[1], Y, Y + 7, r[2], r[3], c(0xfff0d8), 0.4); hipped(body, [r[0] - 1, r[1] + 1, r[2] - 1, r[3] + 1], Y + 6.7, 3, c(0xee7a52)); }
  body.box(-124, -110, Y, Y + 7, 39, 53, white, 0.5).add(new THREE.SphereGeometry(4.6, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), { x: -117, y: Y + 6.9, z: 46, sy: 1.12, c: c(0x5fc79a) }); post(-109, 38, Y, 17, 1.1, white); body.add(new THREE.SphereGeometry(1.5, 14, 10), { x: -109, y: Y + 17, z: 38, c: c(0x5fc79a) });

  // The skyline: Kuningan to the north and north-east, almost nothing to the south; three walls between them all.
  {
    const rnd = seeded(29), own = [skin.far1, skin.far2, skin.far3], walled = own.map((k) => facade(town, k)), heaps = own.map(() => new Heap());
    for (let i = 0; i < 46; i++) {
      const a = (rnd() - 0.35) * 2.6, far = 430 + rnd() * 360, w = 20 + rnd() * 18, d = 18 + rnd() * 16, h = 60 + rnd() ** 1.6 * 190, x = Math.cos(a) * far, z = Math.sin(a) * far, step = rnd() > 0.5 ? h * (0.72 + rnd() * 0.18) : h;
      const tower = (ww: number, dd: number, y0: number, y1: number) => { heaps[i % 3]!.add(windowed(round(-ww / 2, ww / 2, -dd / 2, dd / 2, 3, 2), y1 - y0, Math.round((y1 - y0) / 4), 3.6), { x, y: Y + y0, z, ry: i }); body.add(pad(ww + 1, 3, dd + 1, 3), { x, y: Y + y1 - 1.5, z, ry: i, c: own[i % 3]!.wall }); };
      tower(w, d, 0, step); if (step < h) tower(w * 0.7, d * 0.7, step, h);
    }
    heaps.forEach((h, i) => { walled[i]!.vertexColors = true; h.into(town.root, walled[i]!, false); });
  }
  body.into(town.root, clay); glass.into(town.root, glaze, false);
}
