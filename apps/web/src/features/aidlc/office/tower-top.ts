import * as THREE from "three";
import { cutAt, skinAt } from "../office-intro";
import { FLOOR, TOWER, frontZ, roofY } from "../office-layout";
import type { Kit } from "./outside";
import { strip } from "./shell";
import { LETTERING, MARK, solid, type Sign } from "./signs";
import { STILL, outdoor } from "./sky";
import { CAPS, SHADES, SIDES, ledges, shadeY, type Skins } from "./tower";

/**
 * The floors above ours and the outside of our own, only for the drone's way in (PRD §12.12.7a, the approved mockup tower7):
 * the curved roof, the bulge under the lettering on the sail side, the square column with its sign, the round end's helipad.
 * The back is after a photo of July 2025: white panels, a hollow of five floors. The two signs are the banks' own (`signs.ts`),
 * placed after photos of the building. Gone, and given back, once the drone has landed.
 */
export interface TowerTop {
  /** How it stands part way in (0 to 1): cut off from the top, then our own floor's outside goes. */
  show(p: number): void;
  dispose(): void;
}

type V3 = readonly [number, number, number];
/** A surface between two lines that run along the same steps, `u` from 0 to 1 along them. */
function ribbon(n: number, low: (i: number) => V3, high: (i: number) => V3): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = low(i), b = low(i + 1), c = high(i + 1), d = high(i), u = i / n, v = (i + 1) / n;
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(u, 0, v, 0, v, 1, u, 0, v, 1, u, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function buildTowerTop({ s, dark, mirror }: Pick<Kit, "s" | "dark" | "mirror">, skins: Skins): TowerTop {
  const { cx, cz, r, x0, x1, z1 } = FLOOR, { over, ours, roof, column } = TOWER;
  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0), clip = { clippingPlanes: [cut], side: THREE.DoubleSide as THREE.Side, clipShadows: true };
  const up = new THREE.Group(), own = new THREE.Group();
  s.add(up, own);
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.layers.set(STILL); up.add(o); return o; };
  const mat = (light: number, night: number) => outdoor(new THREE.MeshStandardMaterial({ color: dark ? night : light, roughness: 0.5, metalness: 0.2, envMapIntensity: 0.7, ...clip }), mirror);
  /** A copy leaves out what a material adds to its shader (sky.ts), so it is added again. */
  const again = (m: THREE.MeshStandardMaterial) => outdoor(m.clone(), mirror);

  // The sides go on up, to the roof and, round the column, to its top; the same again for our own floor, which fades.
  const above = { glass: again(skins.glass), banded: again(skins.banded), grid: again(skins.grid) }, around = { glass: again(skins.glass), banded: again(skins.banded), grid: again(skins.grid) };
  for (const m of Object.values(above)) m.setValues(clip);
  for (const m of Object.values(around)) m.transparent = true;
  for (const { line, skin } of SIDES) own.add(new THREE.Mesh(strip(line, ours, over), around[skin]));
  const [west, back, , front] = SIDES, along = Array.from({ length: 13 }, (_, i) => cx + ((x0 - cx) * i) / 12);
  put(strip(west!.line, over, roof), above.banded);
  // No light is on behind a sign: at night the windows would break up its shape.
  const unlit = again(above.glass), storey = (n: number) => ours + n * TOWER.floor, square = [[x0, -r], [x1, -r], [x1, z1], [x0, z1], [x0, -r]] as const;
  unlit.setValues({ ...clip, emissiveIntensity: 0 });
  put(strip(front!.line, over, storey(12)), above.glass);
  put(strip(front!.line, storey(12), storey(13)), unlit);
  put(strip(front!.line, storey(13), roofY), above.glass);
  // The back: a hollow of five floors that curves inwards, silver bands over the top four.
  {
    const [[x1b], [x0b]] = [back!.line[0]!, back!.line[1]!], a = x1b + 4.8, b = x1b + 14.4, deep = (x: number) => -r + 1.7 * Math.sin((Math.PI * (x - a)) / (b - a)) ** 0.7, bay = Array.from({ length: 13 }, (_, i) => { const x = a + ((b - a) * i) / 12; return [x, deep(Math.min(b - 1e-6, Math.max(a, x)))] as const; });
    for (const [u0, u1, y0, y1] of [[x1b, x0b, over, storey(2)], [x1b, a, storey(2), storey(7)], [b, x0b, storey(2), storey(7)], [x1b, x0b, storey(7), storey(9)]] as const) {
      const g = strip([[u0, -r], [u1, -r]], y0, y1), uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + u0 - x1b);
      put(g, above.grid);
    }
    put(strip(back!.line, storey(9), roof), above.banded);
    put(strip(bay, storey(2), storey(7)), above.banded);
    for (const y of [storey(2), storey(7)]) put(ribbon(12, (i) => [bay[i]![0], y, -r], (i) => [bay[i]![0], y, bay[i]![1]]), mat(0xc9d0d4, 0x3a4049));
  }
  put(strip(square, over, storey(16)), above.glass);
  put(strip(square, storey(16), column), unlit);
  // The sloping roof is glass as well, its panes laid by the metre; the column stands open at its top, a deck inside its glass.
  const lean = ribbon(12, (i) => [along[i]!, roofY(along[i]!), -r], (i) => [along[i]!, roofY(along[i]!), frontZ(along[i]!)]), lp = lean.getAttribute("position"), lu = lean.getAttribute("uv");
  for (let i = 0; i < lp.count; i++) lu.setXY(i, lp.getZ(i), lp.getX(i));
  put(lean, unlit);
  put(new THREE.PlaneGeometry(x1 - x0, z1 + r).rotateX(-Math.PI / 2), mat(0x7f8d96, 0x20262d), (x0 + x1) / 2, column - 1.1, (z1 - r) / 2);
  for (const { line, skin } of SIDES) if (CAPS[skin].length) {
    const square = skin === "glass" && line.length === 4, n = square ? 16 : 12;
    put(ledges(line, Array.from({ length: n }, (_, i) => CAPS[skin].map((y) => storey(i + 1) + y)).flat()), mat(0xe6ebee, 0x6b7584));
  }
  put(ledges(square.slice(0, 5), [column - 0.12], 0.2, 0.1), mat(0xe6ebee, 0x6b7584));

  // The round end's roof and the helipad over it.
  const grey = mat(0xcfd5db, 0x59606c), white = mat(0xf4f5f7, 0xf4f5f7);
  put(new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2), mat(0xc9d2d9, 0x22303a), cx, roof, cz);
  const hoop = new THREE.Shape().absarc(0, 0, r + 1.3, 0, Math.PI * 2, false);
  hoop.holes.push(new THREE.Path().absarc(0, 0, r + 0.85, 0, Math.PI * 2, true));
  put(new THREE.ExtrudeGeometry(hoop, { depth: 0.35, bevelEnabled: false, curveSegments: 36 }).rotateX(-Math.PI / 2), mat(0xdfe3e8, 0x59606c), cx, roof + 2.1, cz);
  const many = (g: THREE.BufferGeometry, m: THREE.Material, at: readonly V3[], to: THREE.Object3D = up) => {
    const o = new THREE.InstancedMesh(g, m, at.length), one = new THREE.Matrix4();
    at.forEach((p, i) => o.setMatrixAt(i, one.makeTranslation(...p)));
    to.add(o);
  };
  const round = (n: number, far: number, y: number) => Array.from({ length: n }, (_, i): V3 => [cx + Math.cos((i * 2 * Math.PI) / n) * far, y, cz + Math.sin((i * 2 * Math.PI) / n) * far]);
  many(new THREE.CylinderGeometry(0.12, 0.12, 2.1, 6), grey, round(10, r + 0.4, roof + 1.1));
  // Spokes carry the outer hoop, a net lies between them, and slanted struts hold the pad on the roof.
  const spread = (g: THREE.BufferGeometry, m: THREE.Material, n: number, set: (o: THREE.Object3D, t: number) => void) => { const o = new THREE.InstancedMesh(g, m, n), one = new THREE.Object3D(); for (let i = 0; i < n; i++) { one.rotation.set(0, 0, 0); set(one, (i * 2 * Math.PI) / n); one.updateMatrix(); o.setMatrixAt(i, one.matrix); } o.castShadow = o.receiveShadow = true; o.layers.set(STILL); up.add(o); };
  spread(new THREE.BoxGeometry(1.7, 0.14, 0.12), grey, 28, (o, t) => { o.position.set(cx + Math.cos(t) * (r + 0.2), roof + 2.24, cz + Math.sin(t) * (r + 0.2)); o.rotation.y = -t; });
  spread(new THREE.CylinderGeometry(0.09, 0.09, 2.9, 6), grey, 14, (o, t) => { o.position.set(cx + Math.cos(t) * (r - 0.3), roof + 1.05, cz + Math.sin(t) * (r - 0.3)); o.rotation.set(0, -t, -0.75, "YXZ"); });
  for (const far of [r - 0.1, r + 0.4]) put(new THREE.TorusGeometry(far, 0.035, 4, 48).rotateX(Math.PI / 2), grey, cx, roof + 2.26, cz);
  put(new THREE.CylinderGeometry(r - 1.6, r - 1.6, 2, 32), mat(0x6f7a82, 0x23282e), cx, roof + 1, cz);
  put(new THREE.CylinderGeometry(r - 0.55, r - 0.55, 0.36, 40), mat(0x4a4f58, 0x2b2f36), cx, roof + 2.28, cz);
  const ring = (a: number, b: number, m: THREE.Material) => put(new THREE.RingGeometry(a, b, 48).rotateX(-Math.PI / 2), m, cx, roof + 2.48, cz);
  ring(r - 1, r - 0.8, white); ring(2.7, 3.15, mat(0xf2c230, 0xf2c230));
  for (const [w, d, x] of [[0.55, 3.4, -1], [0.55, 3.4, 1], [1.6, 0.5, 0]] as const) put(new THREE.BoxGeometry(w, 0.03, d), white, cx + x, roof + 2.49, cz);
  many(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: dark ? 0xffd27a : 0xf0b429, toneMapped: !dark, clippingPlanes: [cut] }), round(16, r - 0.68, roof + 2.54));
  // Masts along the ridge, two with cross arms, and small dishes between them.
  for (const [x, h] of [[4.2, 7], [8.6, 8.5]] as const) for (let k = 0; k < 4; k++) put(new THREE.BoxGeometry(k % 2 ? 0.9 : 0.05, 0.05, k % 2 ? 0.05 : 0.9), grey, x, roofY(x) + h * (0.5 + k * 0.12), -4.6);
  const dish = new THREE.SphereGeometry(0.55, 12, 5, 0, Math.PI * 2, 0, 0.9).rotateX(-1);
  for (const x of [1.4, 6.4, 10.6]) put(dish, white, x, roofY(x) + 1.2, -4.4);
  for (const [x, z, h] of [[4.2, -4.6, 7], [8.6, -4.6, 8.5], [2, -2.5, 6], [5, -1, 8], [7.5, -3, 5], [9.5, -1.5, 7], [-1, -2, 4]] as const) put(new THREE.CylinderGeometry(0.08, 0.12, h, 5), mat(0x9aa2ab, 0x8a919c), x, roofY(x) + h / 2, z);

  // The column's sun shades go on up; the one at our own floor goes with its outside.
  const shade = mat(0xe3e9ee, 0x6b7684), ourShade = new THREE.MeshStandardMaterial({ color: dark ? 0x6b7684 : 0xe3e9ee, roughness: 0.4, metalness: 0.2, transparent: true });
  for (const { line, skin } of SIDES) if (CAPS[skin].length) own.add(new THREE.Mesh(ledges(line, CAPS[skin].map((y) => ours + y)), ourShade));
  for (const [w, d, x, z] of SHADES) {
    const g = new THREE.BoxGeometry(w, 0.14, d);
    many(g, shade, Array.from({ length: 12 }, (_, i): V3 => [x, shadeY(i + 14), z]));
    many(g.clone(), ourShade, [[x, shadeY(13), z]], own);
  }

  // The bulge on the sail side, widest at the round end, right under the lettering.
  const N = 18, from = -4.5, wide = 15.5, part = (i: number) => i / N, xAt = (i: number) => from + wide * part(i);
  /** A point `out` metres in front of the sail side at x. */
  const off = (x: number, out: number, y: number): V3 => { const k = (frontZ(x + 0.001) - frontZ(x)) / 0.001, n = Math.hypot(k, 1); return [x - (k / n) * out, y, frontZ(x) + out / n]; };
  const out = (i: number) => 2.8 * (1 - part(i)) ** 0.75 + 0.06, low = (i: number) => 23.5 + 9 * part(i) ** 1.3, high = (i: number) => 46 + 3 * part(i);
  // A copied material copies its cutting plane too: this one is cut by the same.
  const bulge = again(above.glass);
  bulge.setValues(clip);
  // By day its glass is a shade lighter than the wall's.
  if (!dark) bulge.setValues({ emissive: 0xffffff, emissiveMap: skins.glass.map, emissiveIntensity: 0.14 });
  const sail = ribbon(N, (i) => off(xAt(i), out(i), low(i)), (i) => off(xAt(i), out(i), high(i))), at = sail.getAttribute("position"), uv = sail.getAttribute("uv");
  // Its floors line up with the wall's: the same map, by the metre.
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i), at.getY(i));
  put(sail, bulge);
  const edge = mat(0x1f5268, 0x0b1418);
  put(ribbon(N, (i) => off(xAt(i), out(i) + 0.02, low(i)), (i) => off(xAt(i), out(i) + 0.02, low(i) + 1.1)), edge);
  put(ribbon(N, (i) => off(xAt(i), 0, low(i)), (i) => off(xAt(i), out(i), low(i))), edge);
  put(ribbon(N, (i) => off(xAt(i), 0, high(i)), (i) => off(xAt(i), out(i), high(i))), mat(0x9fd8e6, 0x2f6272));
  put(ribbon(1, (i) => off(from, i * out(0), low(0)), (i) => off(from, i * out(0), high(0))), mat(0x1f5a70, 0x10262e));

  // The two signs, solid and a little off the glass, in their owners' colours whatever the light. `at` puts a point of the sign
  // (along it, up, and out from the wall) on the building.
  const hang = (sign: Sign, wide: number, at: (u: number, v: number, out: number) => V3) => {
    for (const [colour, outline] of sign.parts) {
      const g = solid(sign, outline, wide, 0.3), p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) p.setXYZ(i, ...at(p.getX(i), p.getY(i), p.getZ(i) + 0.15));
      const paint = (k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(k), toneMapped: false, fog: false, ...clip });
      up.add(new THREE.Mesh(g, [paint(1), paint(dark ? 0.2 : 0.35)]));
    }
  };
  // The lettering lies level along the curved wall, within one storey, measured on its face: no letter is stretched or slanted.
  const long = 12.75, end = 12.6, face: { x: number; far: number }[] = [{ x: end, far: long }];
  for (let last = face[0]!; last.far > 0; face.push(last)) {
    const x = last.x - 0.1, [ax, , az] = off(last.x, 0.45, 0), [bx, , bz] = off(x, 0.45, 0);
    last = { x, far: last.far - Math.hypot(ax - bx, az - bz) };
  }
  const wallX = (u: number) => {
    const i = Math.max(1, face.findIndex((p) => p.far <= u)), a = face[i - 1]!, b = face[i]!;
    return a.x + ((b.x - a.x) * (a.far - u)) / (a.far - b.far);
  };
  hang(LETTERING, long, (u, v, o) => off(wallX(u), o, storey(12) + 1.15 + v));
  // The mark, high on the column's front and on its side to the road.
  const across = 4.55, top = column - 1.3 - (across * MARK.box.h) / MARK.box.w;
  hang(MARK, across, (u, v, o) => [(x0 + x1 - across) / 2 + u, top + v, z1 + o]);
  hang(MARK, across, (u, v, o) => [x1 + o, top + v, (z1 - r + across) / 2 - u]);

  return {
    show(p) {
      cut.constant = cutAt(p);
      up.visible = cut.constant > over;
      const solid = skinAt(p);
      own.visible = solid > 0;
      for (const m of [...Object.values(around), ourShade]) { m.opacity = solid; m.depthWrite = solid > 0.98; }
    },
    dispose() {
      const materials = new Set<THREE.Material>();
      for (const g of [up, own]) {
        g.traverse((x) => { if (!(x instanceof THREE.Mesh)) return; (x.geometry as THREE.BufferGeometry).dispose(); if (x instanceof THREE.InstancedMesh) x.dispose(); for (const m of [x.material].flat() as THREE.Material[]) materials.add(m); });
        g.removeFromParent();
      }
      // The pictures on the glass are the tower's below, which stays.
      for (const m of materials) m.dispose();
    },
  };
}
