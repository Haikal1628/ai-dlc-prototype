import * as THREE from "three";

/**
 * Around the office (the approved v2 mockup's outside.js): the room is one corner of a floor high up a building, the floors
 * above it lifted off so the room shows. The rest of the building rises behind and to the left, other towers stand around,
 * the street lies far below. Nearly still: a few birds cross; at night some windows and the warning lights are lit.
 */
export interface Kit {
  s: THREE.Scene;
  M: (c: number, o?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
  E: (c: number, i?: number) => THREE.MeshStandardMaterial;
  rb: (w: number, h: number, d: number, r?: number) => THREE.BufferGeometry;
  put: (p: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx?: number, ry?: number, rz?: number) => THREE.Mesh;
  G: (x?: number, y?: number, z?: number, ry?: number, p?: THREE.Object3D) => THREE.Group;
  dark: boolean;
}

export function buildOutside({ s, M, E, rb, put, G, dark }: Kit): (t: number) => void {
  const C = dark
    ? { street: 0x15161b, roof: 0x3a3c44, parapet: 0x4a4c56, plain: 0x2c2f3a, body: [0x2a2d3a, 0x312f42, 0x283139, 0x34303a], glass: 0x1b2030, lit: 0xffd08a }
    : { street: 0x6a6d76, roof: 0xd9d2c6, parapet: 0xeee6da, plain: 0xe2dace, body: [0xe9e2d6, 0xd9c6e6, 0xc8dcd6, 0xe8c9b8], glass: 0x9fc3e0, lit: 0xbcd8ee };
  const LOW = -90, FLOOR = 4.4;
  const flat = (c: number) => M(c, { flatShading: true, roughness: 0.9 });
  const hex = (n: number) => "#" + n.toString(16).padStart(6, "0");
  // A facade texture: one floor high, three window bays and a slab line; at night some windows lit.
  const facade = (base: number, seed: number) => {
    const c = document.createElement("canvas");
    c.width = 192; c.height = 512;
    const g = c.getContext("2d")!;
    g.fillStyle = hex(base); g.fillRect(0, 0, 192, 512);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 3; x++) {
        const r = Math.sin((x + 1) * 12.99 + (y + 1) * 4.13 + seed * 78.2) * 43758.5;
        g.fillStyle = hex(dark && r - Math.floor(r) > 0.72 ? C.lit : C.glass);
        g.fillRect(10 + x * 62, y * 128 + 22, 50, 78);
      }
      g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(0, y * 128 + 120, 192, 8);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const POOL = [0, 1, 2, 3].map((i) => [0, 1, 2].map((j) => facade(C.body[i]!, i * 5 + j)));
  const faceMat = (i: number, w: number, h: number, j: number, y0: number) => {
    const t = POOL[i % 4]![j % 3]!.clone();
    t.needsUpdate = true;
    t.repeat.set(Math.max(1, Math.round(w / 3.6)), h / FLOOR / 4);
    t.offset.y = ((y0 + 0.55) / FLOOR / 4) % 1;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, ...(dark ? { emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 } : {}) });
  };
  // A box whose walls are facades; its floors line up with ours (the slab under the room sits at y −0.55).
  const block = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, i: number, roof = true, plain: number[] = []) => {
    const w = x1 - x0, d = z1 - z0, h = y1 - y0;
    const mats: THREE.Material[] = [faceMat(i, d, h, 0, y0), faceMat(i, d, h, 1, y0), roof ? flat(C.roof) : faceMat(i, w, h, 2, y0), flat(C.roof), faceMat(i, w, h, 1, y0), faceMat(i, w, h, 2, y0)];
    for (const f of plain) mats[f] = flat(C.plain);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.receiveShadow = true;
    s.add(m);
  };
  const roofKit = (x: number, z: number, w: number, d: number, top: number, i: number) => {
    const g = G(x, top, z);
    put(g, rb(w + 0.3, 0.5, d + 0.3, 0.04), flat(C.parapet), 0, 0.25, 0);
    put(g, rb(w * 0.3, 1.3, d * 0.3, 0.05), flat(C.parapet), (i % 2 ? 1 : -1) * w * 0.2, 0.65, -d * 0.2);
  };
  const street = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), M(C.street, { roughness: 1 }));
  street.rotation.x = -Math.PI / 2; street.position.y = LOW;
  s.add(street);
  // Our building: the floors below the room, and the parts beside and behind it going on up.
  const BX0 = -22, BZ0 = -17, X1 = 8.0, Z1 = 5.0, TOP = 6 * FLOOR - 0.55;
  block(BX0, X1, BZ0, Z1, LOW, -0.55, 0, false);
  block(BX0, X1 + 0.15, BZ0, -5.3, -0.55, TOP, 0, true, [4]);
  roofKit((BX0 + X1) / 2, (BZ0 - 5.3) / 2, X1 - BX0, -5.3 - BZ0, TOP, 0);
  block(BX0, -8.3, -5.3, Z1, -0.55, TOP, 0, true, [0]);
  // Other towers around, some taller than our floor with a warning light.
  const BLINK: THREE.Mesh[] = [];
  const tower = (x: number, z: number, w: number, d: number, top: number, i: number) => {
    block(x - w / 2, x + w / 2, z - d / 2, z + d / 2, LOW, top, i);
    roofKit(x, z, w, d, top, i);
    if (top > 14) {
      const g = G(x, top, z);
      put(g, new THREE.CylinderGeometry(0.05, 0.05, 3, 6), flat(0x3a3c44), 0, 1.5, 0);
      BLINK.push(put(g, new THREE.SphereGeometry(0.16, 10, 8), E(0xff4a3a, 3), 0, 3.05, 0));
    }
  };
  const TOWERS: [number, number, number, number, number, number][] = [
    [30, -26, 14, 14, 30, 1], [33, -4, 12, 12, -10, 2], [34, 16, 14, 12, 8, 3], [16, 26, 14, 12, -18, 2], [-6, 30, 16, 12, -6, 1], [-30, 28, 12, 14, 14, 3],
    [-40, 4, 12, 14, -24, 2], [-44, -24, 14, 14, 34, 1], [6, -40, 16, 12, 20, 3], [56, 6, 14, 14, 16, 0], [50, 34, 14, 14, -4, 1], [-18, -42, 14, 12, 4, 2],
  ];
  for (const a of TOWERS) tower(...a);
  // A few pigeons: body, head, beak, a fanned tail and two-part wings that flap and glide.
  const bm = (c: number) => M(c, { roughness: 0.85, side: THREE.DoubleSide });
  const shapeGeo = (pts: [number, number][]) => {
    const sh = new THREE.Shape();
    sh.moveTo(pts[0]![0], pts[0]![1]);
    for (const q of pts.slice(1)) sh.lineTo(q[0], q[1]);
    const g = new THREE.ShapeGeometry(sh);
    g.rotateX(Math.PI / 2);
    return g;
  };
  const COL = dark ? { body: 0x8d93a3, belly: 0xb9bdc8, wing: 0xa3a8b5, tip: 0x4a4e5a, head: 0x777d8c, neck: 0x5f9a86 } : { body: 0x8a8f9a, belly: 0xc9ccd3, wing: 0x9ea3ad, tip: 0x3a3d46, head: 0x6f7480, neck: 0x4f8f78 };
  const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, c: number, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, bm(c)); m.position.set(x, y, z); g.add(m); return m; };
  interface Bird { g: THREE.Group; wings: { root: THREE.Group; tipG: THREE.Group; sd: number }[]; i: number }
  const BIRDS: Bird[] = [];
  for (let i = 0; i < 4; i++) {
    const g = G(0, 8, 0);
    g.scale.setScalar(1.5);
    add(g, new THREE.SphereGeometry(0.07, 18, 12), COL.body).scale.set(2.1, 0.82, 0.9);
    add(g, new THREE.SphereGeometry(0.066, 18, 12), COL.belly, 0.01, -0.018, 0).scale.set(1.6, 0.7, 0.85);
    add(g, new THREE.SphereGeometry(0.045, 14, 10), COL.neck, 0.1, 0.022, 0);
    add(g, new THREE.SphereGeometry(0.04, 14, 10), COL.head, 0.14, 0.04, 0);
    add(g, new THREE.ConeGeometry(0.011, 0.04, 8), 0x3a3630, 0.185, 0.035, 0).rotation.z = -Math.PI / 2;
    for (const sd of [-1, 1]) add(g, new THREE.SphereGeometry(0.0075, 8, 6), 0x14120f, 0.16, 0.05, sd * 0.028);
    add(g, shapeGeo([[-0.1, 0.025], [-0.22, 0.06], [-0.24, 0], [-0.22, -0.06], [-0.1, -0.025]]), COL.wing, 0, 0.005, 0);
    add(g, shapeGeo([[-0.205, 0.055], [-0.24, 0.0], [-0.205, -0.055], [-0.225, 0]]), COL.tip, 0, 0.007, 0);
    const wings = [-1, 1].map((sd) => {
      const root = new THREE.Group();
      root.position.set(0.02, 0.025, sd * 0.045); root.rotation.x = -sd * 0.12;
      g.add(root);
      add(root, shapeGeo([[0.055, 0], [0.06, sd * 0.08], [0.05, sd * 0.17], [-0.05, sd * 0.17], [-0.075, sd * 0.08], [-0.07, 0]]), COL.wing);
      for (const [x0, x1] of [[-0.035, -0.022], [-0.058, -0.045]] as const) add(root, shapeGeo([[x1, sd * 0.02], [x1, sd * 0.15], [x0, sd * 0.15], [x0, sd * 0.02]]), COL.tip, 0, 0.002 * -sd, 0);
      const tipG = new THREE.Group();
      tipG.position.z = sd * 0.17;
      root.add(tipG);
      add(tipG, shapeGeo([[0.05, 0], [0.035, sd * 0.09], [-0.02, sd * 0.13], [-0.05, 0]]), COL.wing);
      for (let k = 0; k < 5; k++) {
        const L = 0.1 - k * 0.008, w = 0.012;
        const f = add(tipG, shapeGeo([[w, 0], [w * 0.6, sd * L], [0, sd * (L + 0.008)], [-w * 0.6, sd * L], [-w, 0]]), k < 2 ? COL.wing : COL.tip, 0.03 - k * 0.018, 0.001 * k, sd * 0.08);
        f.rotation.y = sd * (-0.35 + k * 0.17);
      }
      return { root, tipG, sd };
    });
    for (const sd of [-1, 1]) { const ft = add(g, new THREE.CylinderGeometry(0.006, 0.004, 0.05, 6), 0xc0605a, -0.07, -0.045, sd * 0.02); ft.rotation.z = Math.PI / 2 - 0.3; }
    BIRDS.push({ g, wings, i });
  }
  return function update(T: number) {
    for (const b of BIRDS) {
      const d = ((T * 2.2 + b.i * 1.7) % 120) - 60, ph = (T + b.i * 1.3) % 4.2, glide = ph > 2.6;
      b.g.position.set(d + 14 + b.i * 0.6, 7 + b.i * 0.45 + (glide ? -0.15 * (ph - 2.6) : 0.12 * Math.sin(T * 9 + b.i)), -d * 0.6 + 14 + b.i * 0.8);
      b.g.rotation.set(0, 0.54, glide ? 0.05 : 0.03 * Math.sin(T * 9));
      const w = T * 9 + b.i, f = glide ? 0.12 : 0.75 * Math.sin(w), f2 = glide ? 0.05 : 0.55 * Math.sin(w - 0.7);
      for (const x of b.wings) { x.root.rotation.x = x.sd * f; x.tipG.rotation.x = x.sd * f2; }
    }
    const on = Math.floor(T * 0.8) % 2 === 0;
    for (const l of BLINK) l.visible = dark ? on : true;
  };
}
