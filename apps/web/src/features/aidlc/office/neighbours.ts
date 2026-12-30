import * as THREE from "three";
import { facade, roofTop, unit, walls, type Roofs, type Skin } from "./facade";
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
export const skins = (dark: boolean) => ({
  grid: { wall: dark ? 0x2a2d34 : 0xe2e3df, glass: dark ? 0x12241f : 0x4f8f78, kind: "punched", px: 512, seed: 11 },
  cream: { wall: dark ? 0x2b2b30 : 0xe3ded2, glass: dark ? 0x141b22 : 0x51707c, kind: "punched", px: 512, seed: 12 },
  bay: { wall: dark ? 0x23282c : 0xc9d2cc, glass: dark ? 0x163a2e : 0x58a586, kind: "curtain", seed: 13, lit: 5 },
  panels: { wall: dark ? 0x26292f : 0xb9bec2, glass: dark ? 0x121a22 : 0x4d6a7c, kind: "band", seed: 21 },
  blue: { wall: dark ? 0x20262d : 0x9fb0ba, glass: dark ? 0x132230 : 0x4b83a8, kind: "curtain", seed: 22, lit: 3 },
  rust: { wall: dark ? 0x3a2512 : 0xc0803c, glass: dark ? 0x15120f : 0x3c4248, kind: "band", seed: 23 },
  low: { wall: dark ? 0x24221f : 0x6f675c, glass: dark ? 0x10151b : 0x2f3f4c, kind: "band", seed: 24 },
  flats: { wall: dark ? 0x25282e : 0xd6d8d6, glass: dark ? 0x141c24 : 0x54707e, kind: "punched", seed: 31, lit: 3 },
  office: { wall: dark ? 0x1c242e : 0xb4c3cc, glass: dark ? 0x101a24 : 0x4a7894, kind: "band", seed: 32 },
  far1: { wall: dark ? 0x1a222c : 0xaec4d0, glass: dark ? 0x121a24 : 0x6f9bb4, kind: "curtain", px: 128, seed: 61 },
  far2: { wall: dark ? 0x20232a : 0xd0d5d6, glass: dark ? 0x14181f : 0x7d95a2, kind: "punched", px: 128, seed: 62 },
  far3: { wall: dark ? 0x1e2128 : 0xbfc3c4, glass: dark ? 0x12161d : 0x5f7683, kind: "band", px: 128, seed: 63 },
}) satisfies Record<string, Skin>;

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
  const { dark, c, of } = town, skin = skins(dark), Y = STREET, parts: Roofs = { deck: new Heap(), body: new Heap(), metal: new Heap() }, { deck, body, metal } = parts, zinc = new Heap(), tiles = new Heap(), concrete = new Heap(), glass = new Heap();
  const font = getComputedStyle(document.body).fontFamily, white = c(0xe9e9e5), grey = c(0xb9bcbc), pale = c(0xcfd2d2), ink = dark ? 0x0c1014 : 0x28343c;

  // The Trans building, its lower wing and the annex: a white grid with green glass, every bay between real piers.
  {
    const { trans, transEast, annex } = NEIGHBOURS, [x0, x1, z0, z1] = trans.at, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, low = 21.7, front = x1, top = Y + trans.h, y0 = top + 6.8;
    const grid = facade(town, skin.grid), cream = facade(town, skin.cream);
    walls(town, trans.at, low, grid, 5); walls(town, [x0 + 2, x1 - 0.6, z0 + 5, z1 - 5], trans.h - low, grid, 1, { y: low });
    walls(town, transEast.at, transEast.h, grid, 5); walls(town, annex.at, annex.h, cream, 10);
    deck.box(x0, x1, Y + low - 0.2, Y + low + 0.05, z0, z1, c(0xa6aaac));
    // Piers and floor bands standing out of the walls, so the sun draws them.
    const ribs = ([a0, a1, b0, b1]: Rect, h: number, floors: number, col: number) => {
      const nz = Math.round((b1 - b0) / 3.6), nx = Math.round((a1 - a0) / 3.6);
      for (let i = 0; i <= nz; i++) { const z = b0 + ((b1 - b0) * i) / nz; for (const x of [a0, a1]) body.box(x - 0.16, x + 0.16, Y, Y + h, z - 0.2, z + 0.2, col); }
      for (let i = 0; i <= nx; i++) { const x = a0 + ((a1 - a0) * i) / nx; for (const z of [b0, b1]) body.box(x - 0.2, x + 0.2, Y, Y + h, z - 0.16, z + 0.16, col); }
      for (let f = 1; f <= floors; f++) body.box(a0 - 0.1, a1 + 0.1, Y + (h * f) / floors - 0.22, Y + (h * f) / floors + 0.1, b0 - 0.1, b1 + 0.1, col);
    };
    ribs(trans.at, low, 5, white); ribs(transEast.at, transEast.h, 5, white); ribs(annex.at, annex.h, 10, c(0xe6e1d5));
    roofTop(town, parts, transEast.at, transEast.h, 0xdadbd7, 31); roofTop(town, parts, annex.at, annex.h, 0xe0dbcf, 32, false);
    // The annex's roof carries the station's dishes, a dozen of them turned to the same part of the sky.
    const bowl = new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, 0.95).rotateX(Math.PI).translate(0, 1, 0);
    for (let i = 0; i < 12; i++) { const r = 1.3 + (i % 3) * 0.5, x = annex.at[0] + 4.4 + (i % 2) * 8.5 + (i % 3) * 0.8, z = annex.at[2] + 4 + Math.floor(i / 2) * 8.4 + (i % 2) * 2, y = Y + annex.h; metal.box(x - 0.1, x + 0.1, y, y + 1.2, z - 0.1, z + 0.1, c(0x8c9094)); body.add(bowl, { x, y: y + 1.1, z, rx: 0.5, ry: 0.5, sx: r, sy: r, sz: r, c: white }, true); metal.add(new THREE.CylinderGeometry(0.03, 0.03, r * 0.9, 4), { x: x + 0.24 * r, y: y + 1.2 + r * 0.55, z: z + 0.42 * r, rx: 0.5, ry: 0.5, c: c(0x8c9094) }); }
    bowl.dispose();

    // Its front: green shop windows between piers, the round glass bay, the dark porch on four posts.
    const bay = facade(town, skin.bay), round = new THREE.CylinderGeometry(2.6, 2.6, trans.h + 3, 28, 1, true), ru = round.getAttribute("uv");
    for (let i = 0; i < ru.count; i++) ru.setXY(i, ru.getX(i) * 2, ru.getY(i) * 2);
    town.mesh(round, bay, front, Y + trans.h / 2 + 1.5, cz); walls(town, [front, front + 0.3, z0 + 1.5, z1 - 1.5], 5.6, bay, 1, { bay: 3 });
    for (let i = 0; i < 8; i++) { const z = z0 + 0.7 + (i * (z1 - z0 - 1.4)) / 7; body.box(front - 0.1, front + 0.7, Y, Y + 6, z - 0.65, z + 0.65, white, 0.8); }
    for (let i = 0; i < 14; i++) metal.add(new THREE.TorusGeometry(2.66, 0.08, 5, 24).rotateX(Math.PI / 2), { x: front, y: Y + 8 + i * 1.5, z: cz, c: white });
    metal.add(new THREE.SphereGeometry(1, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2), { x: front + 3.6, y: Y + 6.9, z: cz, sx: 6.4, sy: 1.5, sz: 9.4, c: c(0x5b6872) });
    metal.add(new THREE.CylinderGeometry(1, 0.96, 1, 28), { x: front + 3.6, y: Y + 6.7, z: cz, sx: 6.5, sy: 0.6, sz: 9.6, c: c(0x7a868e) });
    for (let i = 0; i < 4; i++) metal.add(new THREE.CylinderGeometry(0.36, 0.4, 6.6, 12), { x: front + 7.6, y: Y + 3.3, z: cz - 7.2 + i * 4.8, c: white });
    for (const [x, z] of [[front - 1.6, z0 + 2], [front - 1.6, z1 - 2], [front - 1.6, z0 + 11], [front - 1.6, z1 - 11], [x0 + 3, z0 + 3], [x0 + 3, z1 - 3]] as const) body.add(new THREE.CylinderGeometry(0.45, 0.45, 9, 12), { x, y: Y + low + 4.4, z, c: white });

    // The roof (satellite, 2023): a blue-grey deck of machines, and at both ends white shells that curve in towards the ring.
    const D = x1 - x0 + 6, B = z1 - z0 + 6, rx = cx + 1, blue = c(0x7d8a94), shell = c(0xf1eee8);
    body.box(rx - D / 2, rx + D / 2, y0 - 1.3, y0 - 0.1, cz - B / 2, cz + B / 2, c(0xd3d5d3)); deck.box(rx - D / 2 + 0.4, rx + D / 2 - 0.4, y0 - 0.1, y0, cz - B / 2 + 0.4, cz + B / 2 - 0.4, blue);
    for (const [a0, a1, b0, b1] of [[rx - D / 2, rx + D / 2, cz - B / 2, cz - B / 2 + 0.4], [rx - D / 2, rx + D / 2, cz + B / 2 - 0.4, cz + B / 2], [rx - D / 2, rx - D / 2 + 0.4, cz - B / 2, cz + B / 2], [rx + D / 2 - 0.4, rx + D / 2, cz - B / 2, cz + B / 2]] as const) body.box(a0, a1, y0 - 0.2, y0 + 0.75, b0, b1, white);
    const vault = (wide: number, long: number, tall: number) => { const n = 10, arc = Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (i / n); return new THREE.Vector2(-Math.cos(a) * (wide / 2), Math.sin(a) ** 0.8 * tall); }); return new THREE.ExtrudeGeometry(new THREE.Shape(arc), { depth: long, bevelEnabled: false }).translate(0, 0, -long / 2); };
    for (const sd of [-1, 1]) {
      body.add(vault(6.6, D - 13, 1.5), { x: rx - 5.6, y: y0, z: cz + sd * (B / 2 - 4.2), ry: Math.PI / 2, c: shell });
      for (let i = 0; i < 2; i++) body.add(new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), { x: rx + D / 2 - 6.6, y: y0, z: cz + sd * (B / 2 - 5.2 - i * 6.6), sx: 5.6, sy: 1.9, sz: 4.3, c: shell });
    }
    // Machines: cooling units in rows with their pipes, air ducts, blue tanks, a lift house, walkways.
    for (let i = 0; i < 14; i++) unit(parts, cx - (i < 7 ? 10 : 14.5), y0, cz - 13 + (i % 7) * 4.4, c, 1.15);
    for (const x of [cx - 12.2, cx - 8]) metal.box(x - 0.14, x + 0.14, y0 + 0.4, y0 + 0.66, cz - 14.6, cz + 14.6, c(0xc3c7c9));
    metal.box(cx - 3.4, cx - 2, y0 + 0.5, y0 + 1.7, cz - 12, cz + 6, c(0xc9cdcf)).box(cx - 2, cx + 5, y0 + 0.5, y0 + 1.5, cz + 4.6, cz + 6, c(0xc9cdcf));
    for (let i = 0; i < 7; i++) metal.box(cx - 3.5, cx - 1.9, y0 + 0.45, y0 + 1.75, cz - 11 + i * 2.6, cz - 10.85 + i * 2.6, c(0x9aa0a4));
    for (let i = 0; i < 3; i++) { metal.add(new THREE.CylinderGeometry(1.15, 1.15, 2, 18), { x: cx + 2.8, y: y0 + 1.3, z: cz - 8 + i * 2.7, c: c(0x3f74b8) }); metal.box(cx + 1.6, cx + 4, y0, y0 + 0.3, cz - 9.2 + i * 2.7, cz - 6.8 + i * 2.7, grey); }
    body.box(cx + 4, cx + 9, y0, y0 + 3, cz - 2.5, cz + 2.8, c(0xdcdcd8)); deck.box(cx + 3.8, cx + 9.2, y0 + 3, y0 + 3.15, cz - 2.7, cz + 3, c(0xa2a7aa)); glass.box(cx + 4.6, cx + 5.6, y0, y0 + 2.1, cz + 2.8, cz + 2.85, ink);
    for (let i = 0; i < 9; i++) deck.box(cx - 17.5 + i * 2, cx - 16 + i * 2, y0, y0 + 0.08, cz + 10.4, cz + 11.4, c(0xc9c9c2));

    // The lattice ring and the mast before it.
    const dx = front - 9, bars = c(0xe3e4e0, 0x70747c);
    town.many(new THREE.BoxGeometry(0.18, 10, 0.18), of("plain"), 30, (o, i, k) => { const a = (i / 30) * Math.PI * 2; o.position.set(dx + Math.cos(a) * 4, y0 + 5, cz + Math.sin(a) * 4); o.rotation.y = -a; k.setHex(bars); });
    town.many(new THREE.TorusGeometry(4, 0.15, 6, 32).rotateX(Math.PI / 2), of("plain"), 6, (o, i, k) => { o.position.set(dx, y0 + 0.4 + i * 1.9, cz); k.setHex(bars); });
    town.many(new THREE.BoxGeometry(0.08, 0.08, 2.8), of("plain"), 60, (o, i, k) => { const a = ((i + 0.5) / 15) * Math.PI * 2, f = Math.floor(i / 15); o.position.set(dx + Math.cos(a) * 3.98, y0 + 1.35 + f * 1.9, cz + Math.sin(a) * 3.98); o.rotation.set((i % 2 ? 1 : -1) * 0.85, -a, 0, "YXZ"); k.setHex(bars); });
    const mast = (x: number, z: number, y: number, h: number, w: number) => { for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) metal.add(new THREE.CylinderGeometry(0.05, 0.08, h, 5), { x: x + (u * w) / 2, y: y + h / 2, z: z + (v * w) / 2, c: bars }); for (let i = 0; i < h / w; i++) for (const sd of [0, 1, 2, 3]) metal.add(new THREE.BoxGeometry(w * 1.38, 0.05, 0.05), { x: x + [0, w / 2, 0, -w / 2][sd]!, y: y + (i + 0.5) * w, z: z + [w / 2, 0, -w / 2, 0][sd]!, ry: (sd * Math.PI) / 2, rz: 0.76, c: bars }); };
    mast(front - 2.5, cz, y0, 19, 1.1); metal.add(new THREE.CylinderGeometry(0.06, 0.2, 9, 6), { x: front - 2.5, y: y0 + 23.4, z: cz, c: bars });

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
    for (const y of [1.2, 3.8]) metal.box(front + 2.7, front + 2.84, y0 + y, y0 + y + 0.14, cz - 10.5, cz + 10.5, grey);
    for (let i = 0; i < 9; i++) metal.box(front + 2.7, front + 2.86, y0, y0 + 4, cz - 10.48 + i * 2.6, cz - 10.32 + i * 2.6, grey);
    // The name stone on the forecourt.
    body.box(front + 13, front + 13.5, Y, Y + 1.6, z1 - 9, z1 - 3, white);
    const stone = sign(town, 5.4, 1, 512, (g, w, h) => {
      g.font = `800 64px ${font}`;
      const l = g.measureText("TRANS").width, x = (w - l - g.measureText("MEDIA").width) / 2;
      g.fillStyle = dark ? "#9db4ff" : "#1f3f9a"; g.fillText("TRANS", x, h / 2); g.fillStyle = "#2e86d6"; g.fillText("MEDIA", x + l, h / 2);
    });
    stone.position.set(front + 13.6, Y + 0.95, z1 - 6); stone.rotation.y = Math.PI / 2;
  }

  // East: Datacomm in grey panels with a blue glass front, the orange office with dark glass between its panels, and at the
  // road the low one in dark glass with a stone arch.
  {
    const { datacomm, orange, arcade } = NEIGHBOURS;
    const panels = facade(town, skin.panels), blue = facade(town, skin.blue);
    const rust = facade(town, skin.rust);
    const [dx0, dx1, dz0, dz1] = datacomm.at, [ox0, ox1, oz0, oz1] = orange.at, amber = c(0xc4833c);
    walls(town, datacomm.at, datacomm.h, panels, 10); walls(town, [dx0 + 3, dx1 + 0.7, dz0 + 4, dz1 + 0.8], datacomm.h - 5, blue, 9);
    body.box(dx0 - 0.3, dx0 + 2.4, Y, Y + datacomm.h + 1.2, dz0 - 0.3, dz0 + 3, c(0xcfd2d3)).box(dx1 - 2, dx1 + 0.35, Y, Y + datacomm.h + 1.2, dz0 - 0.3, dz0 + 3.4, c(0xcfd2d3));
    for (let f = 1; f < 10; f++) { metal.box(dx0 - 0.25, dx0, Y + f * 3.8 - 0.1, Y + f * 3.8 + 0.1, dz0, dz1, pale); if (f < 9) unit(parts, dx0 - 0.9, Y + f * 3.8, dz1 - 3, c, 0.62); }
    roofTop(town, parts, datacomm.at, datacomm.h, 0xc3c7c9, 41); body.box(5, 19, Y + datacomm.h, Y + datacomm.h + 2.6, 32, 42, c(0x767c84)); deck.box(4.8, 19.2, Y + datacomm.h + 2.6, Y + datacomm.h + 2.8, 31.8, 42.2, c(0x8d9296));
    walls(town, orange.at, orange.h, rust, 10);
    for (const x of [ox0, (ox0 + ox1) / 2 - 1, ox1 - 2]) for (const z of [oz0 - 0.35, oz1]) body.box(x, x + 2, Y, Y + orange.h + 3, z, z + 0.35, amber);
    for (const z of [oz0, (oz0 + oz1) / 2 - 1.2, oz1 - 2.4]) for (const x of [ox0 - 0.35, ox1]) body.box(x, x + 0.35, Y, Y + orange.h + 3, z, z + 2.4, amber);
    roofTop(town, parts, orange.at, orange.h, 0xb87a38, 42);
    // The open frame over its roof.
    for (let i = 0; i < 9; i++) body.box(ox0 + 1 + i * 2.2, ox0 + 1.3 + i * 2.2, Y + orange.h + 2.6, Y + orange.h + 3, oz0, oz0 + 7, amber);
    metal.add(new THREE.CylinderGeometry(0.05, 0.12, 9, 6), { x: ox1 - 3, y: Y + orange.h + 5, z: oz1 - 3, c: pale });
    const name = sign(town, 10, 2, 512, (g, w, h) => { g.fillStyle = dark ? "#cfd4da" : "#f4f6f7"; g.textAlign = "center"; g.font = `700 66px ${font}`; g.fillText("datacomm", w / 2, h / 2); });
    name.position.set(dx1 + 0.8, Y + 35.4, 38.4); name.rotation.y = Math.PI / 2;
    const low = facade(town, skin.low);
    walls(town, arcade.at, arcade.h, low, 3); roofTop(town, parts, arcade.at, arcade.h, 0x857c6e, 43);
    const mid = (arcade.at[2] + arcade.at[3]) / 2, arch = new THREE.Shape().absarc(0, 0, 4.2, 0, Math.PI, false); arch.holes.push(new THREE.Path().absarc(0, 0, 0.7, 0, Math.PI * 2, true));
    body.add(new THREE.ExtrudeGeometry(arch, { depth: 0.6, bevelEnabled: false, curveSegments: 20 }), { x: arcade.at[1], y: Y + arcade.h - 1, z: mid, ry: Math.PI / 2, c: c(0xa89a80) }); body.box(arcade.at[1], arcade.at[1] + 0.6, Y, Y + arcade.h - 1, mid - 4.2, mid - 3.2, c(0xa89a80)).box(arcade.at[1], arcade.at[1] + 0.6, Y, Y + arcade.h - 1, mid + 3.2, mid + 4.2, c(0xa89a80));
    metal.add(new THREE.CylinderGeometry(0.66, 0.66, 0.1, 20).rotateZ(Math.PI / 2), { x: arcade.at[1] + 0.62, y: Y + arcade.h - 1, z: mid, c: white });
  }

  // North, across the road: the flats with their balconies, the round-ended office tower, and the base nobody finished.
  {
    const { gayanti, mercure, base } = NEIGHBOURS, [gx0, gx1, gz0, gz1] = gayanti.at, [mx0, mx1, mz0, mz1] = mercure.at, r = (mx1 - mx0) / 2;
    const flats = facade(town, skin.flats), office = facade(town, skin.office);
    walls(town, gayanti.at, gayanti.h, flats, 33); roofTop(town, parts, gayanti.at, gayanti.h, 0xcdcfcd, 51);
    for (const [x, z] of [[gx0 + 8, gz0 - 0.8], [gx1 - 14, gz1 - 1], [gx0 - 1, gz0 + 10]] as const) body.box(x, x + (x < gx0 ? 1.4 : 6), Y, Y + gayanti.h + 5, z, z + (x < gx0 ? 10 : 1.8), c(0xc3c6c6));
    town.many(new THREE.BoxGeometry(1.5, 1.1, 5.4), of("plaster"), 32 * 2, (o, i, k) => { o.position.set(gx0 - 0.75, Y + 6 + Math.floor(i / 2) * 3.576, gz0 + 5 + (i % 2) * 19); k.setHex(c(0xe4e5e2)); });
    town.many(new THREE.BoxGeometry(6.4, 1.1, 1.5), of("plaster"), 32 * 3, (o, i, k) => { o.position.set(gx0 + 5 + (i % 3) * 12, Y + 6 + Math.floor(i / 3) * 3.576, gz1 + 0.75); k.setHex(c(0xe4e5e2)); });
    const end = new THREE.CylinderGeometry(r, r, mercure.h, 36, 1, true, -Math.PI / 2, Math.PI), eu = end.getAttribute("uv");
    for (let i = 0; i < eu.count; i++) eu.setXY(i, (eu.getX(i) * Math.round((Math.PI * r) / 3.6)) / 4, (eu.getY(i) * 28) / 4);
    walls(town, [mx0, mx1, mz0, mz1 - r], mercure.h, office, 28); town.mesh(end, office, (mx0 + mx1) / 2, Y + mercure.h / 2, mz1 - r);
    roofTop(town, parts, [mx0, mx1, mz0, mz1 - r], mercure.h, 0xb9c4ca, 52); deck.add(new THREE.CylinderGeometry(r, r, 0.4, 36, 1, false, -Math.PI / 2, Math.PI), { x: (mx0 + mx1) / 2, y: Y + mercure.h, z: mz1 - r, c: c(0xa9acae) });
    for (let f = 1; f < 28; f += 1) metal.add(new THREE.CylinderGeometry(r + 0.35, r + 0.35, 0.22, 36, 1, true, -Math.PI / 2, Math.PI), { x: (mx0 + mx1) / 2, y: Y + (f * mercure.h) / 28, z: mz1 - r, c: pale });

    // Floors on columns, open to the weather: stained slabs with holes for lifts and stairs, starter bars, green at the edges.
    const [bx0, bx1, bz0, bz1] = base.at, raw = c(0xa39c8f), wet = c(0x7c766b);
    for (const y of [4.2, 8.6, base.h]) concrete.box(bx0, bx1, Y + y - 0.45, Y + y, bz0, bz1, y === base.h ? raw : wet);
    concrete.box(bx0 + 7, bx1 - 1, Y, Y + base.h - 0.5, bz0 + 7, bz1 - 7, c(0x3a3732));
    for (let x = bx0 + 1; x < bx1; x += 8.6) for (let z = bz0 + 1; z < bz1; z += 8.4) if (x < bx0 + 8 || z < bz0 + 8 || z > bz1 - 8) concrete.box(x - 0.4, x + 0.4, Y, Y + base.h, z - 0.4, z + 0.4, raw, 0.7);
    const rnd = seeded(71);
    for (const [x, z, w, d] of [[98, -30, 5, 8], [92, 8, 9, 6], [112, -8, 12, 9], [126, -28, 7, 7], [132, 12, 8, 11], [86, -14, 3, 4], [86, 20, 3, 4], [104, 22, 5, 3]] as const) concrete.box(x, x + w, Y + base.h - 0.1, Y + base.h + 0.02, z, z + d, c(0x2e2c29));
    for (let i = 0; i < 26; i++) { const x = bx0 + 2 + rnd() * (bx1 - bx0 - 4), z = bz0 + 2 + rnd() * (bz1 - bz0 - 4); concrete.box(x - 0.35, x + 0.35, Y + base.h, Y + base.h + 0.8 + rnd() * 1.6, z - 0.35, z + 0.35, raw); }
    for (const z of [bz0 + 12, bz0 + 26, bz0 + 44, bz0 + 58]) concrete.box(bx0 - 7, bx0, Y + base.h - 5, Y + base.h - 4.5, z, z + 0.5, raw).box(bx0 - 7, bx0 - 6.5, Y, Y + base.h - 4.5, z, z + 0.5, raw); concrete.box(bx0 - 7, bx0 - 6.5, Y + base.h - 5, Y + base.h - 4.5, bz0 + 12, bz0 + 58.5, raw);
  }

  // Shops, workshops and warehouses: walls with grime, roofs of metal sheet in two slopes, roller doors.
  const SHEET = [0xb9bdbf, 0xa7abac, 0xcac7bd, 0x9dabb0, 0xd9dbdb, 0x8d8a84] as const;
  for (const [i, [[x0, x1, z0, z1], h]] of LOWBLOCKS.entries()) {
    const across = x1 - x0 < z1 - z0, w = across ? x1 - x0 : z1 - z0, spans = Math.max(1, Math.round(w / 16)), part = w / spans, lean = 0.16, col = c([0xe4e0d6, 0xdcd6c8, 0xd5d8d6][i % 3]!);
    body.box(x0, x1, Y, Y + h, z0, z1, col, 0.65);
    for (let k = 0; k < spans; k++) for (const sd of [-1, 1]) {
      const half = part / 2 + 0.4, mid = (across ? x0 : z0) + (k + 0.5) * part, g = new THREE.BoxGeometry(half / Math.cos(lean), 0.1, (across ? z1 - z0 : x1 - x0) + 1);
      const uv = g.getAttribute("uv"), n = g.getAttribute("normal"), p = g.getAttribute("position"); for (let j = 0; j < uv.count; j++) if (Math.abs(n.getY(j)) > 0.5) uv.setXY(j, p.getZ(j), p.getX(j));
      zinc.add(g, { x: across ? mid + (sd * half) / 2 : (x0 + x1) / 2, y: Y + h + 0.08 + (half * Math.tan(lean)) / 2, z: across ? (z0 + z1) / 2 : mid - (sd * half) / 2, ry: across ? 0 : Math.PI / 2, rz: -sd * lean, c: c(SHEET[(i + k) % SHEET.length]!) });
    }
    for (let k = 0; k < 3; k++) { const z = z0 + ((k + 0.5) * (z1 - z0)) / 3, x = x0 + ((k + 0.5) * (x1 - x0)) / 3; metal.box(x1, x1 + 0.06, Y, Y + Math.min(3.4, h - 1), z - 1.4, z + 1.4, c([0x8d9498, 0x6f8494, 0xa39b8c][k]!), 0.7).box(x - 1.3, x + 1.3, Y + h * 0.45, Y + h * 0.72, z1, z1 + 0.05, ink); }
  }
  // The school's long red roofs and the small mosque with its green dome.
  for (const r of [[-110, -62, -104, -94], [-72, -62, -94, -89.5]] as const) { body.box(r[0], r[1], Y, Y + 7, r[2], r[3], c(0xe8dfd0), 0.7); hipped(tiles, [r[0] - 1, r[1] + 1, r[2] - 1, r[3] + 1], Y + 7, 2.6, c(0xb8583a, 0x2a1410)); }
  body.box(-124, -110, Y, Y + 7, 39, 53, white, 0.75); metal.add(new THREE.SphereGeometry(4.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), { x: -117, y: Y + 7, z: 46, sy: 1.1, c: c(0x4f9a78) }); body.add(new THREE.CylinderGeometry(0.8, 1, 17, 12), { x: -109, y: Y + 8.5, z: 38, c: white });

  // The skyline: Kuningan to the north and north-east, almost nothing to the south; three walls between them all.
  {
    const rnd = seeded(29), walled = [facade(town, skin.far1), facade(town, skin.far2), facade(town, skin.far3)], heaps = walled.map(() => new Heap());
    for (let i = 0; i < 46; i++) {
      const a = (rnd() - 0.35) * 2.6, far = 430 + rnd() * 360, w = 20 + rnd() * 18, d = 18 + rnd() * 16, h = 60 + rnd() ** 1.6 * 190, x = Math.cos(a) * far, z = Math.sin(a) * far, to = heaps[i % 3]!, step = rnd() > 0.5 ? h * (0.72 + rnd() * 0.18) : h;
      const tower = (ww: number, dd: number, y0: number, y1: number) => { const g = new THREE.BoxGeometry(ww, y1 - y0, dd), uv = g.getAttribute("uv"), n = g.getAttribute("normal"); for (let j = 0; j < uv.count; j++) uv.setXY(j, Math.abs(n.getY(j)) > 0.5 ? 0.01 : uv.getX(j) * Math.round((Math.abs(n.getX(j)) > 0.5 ? dd : ww) / 14.4), Math.abs(n.getY(j)) > 0.5 ? 0.01 : uv.getY(j) * Math.round((y1 - y0) / 16)); to.add(g, { x, y: Y + (y0 + y1) / 2, z, ry: i }); };
      tower(w, d, 0, step); if (step < h) tower(w * 0.7, d * 0.7, step, h);
      metal.add(new THREE.CylinderGeometry(0.2, 0.5, 12, 5), { x, y: Y + h + 6, z, c: grey });
    }
    heaps.forEach((h, i) => { walled[i]!.vertexColors = true; h.into(town.root, walled[i]!, false); });
  }

  for (const [h, m] of [[deck, "deck"], [body, "plaster"], [metal, "metal"], [zinc, "zinc"], [tiles, "tiles"], [concrete, "concrete"], [glass, "metal"]] as const) h.into(town.root, of(m));
}
