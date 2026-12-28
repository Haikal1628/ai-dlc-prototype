import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FLOOR, TOWER, frontZ } from "../office-layout";
import { LETTERING, MARK, solid } from "./signs";
import { buildTowerTop } from "./tower-top";

const boxOf = (gs: THREE.BufferGeometry[]) => gs.reduce((b, g) => b.union(new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute)), new THREE.Box3());
/** How much of the sign's box its front covers. */
const filled = (gs: THREE.BufferGeometry[], w: number, h: number) => gs.reduce((sum, g) => {
  const p = g.getAttribute("position"), [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  // One group of faces for each letter.
  for (const front of g.groups.filter((x) => x.materialIndex === 0)) for (let i = front.start; i < front.start + front.count; i += 3) sum += new THREE.Triangle(a.fromBufferAttribute(p, i), b.fromBufferAttribute(p, i + 1), c.fromBufferAttribute(p, i + 2)).getArea();
  return sum;
}, 0) / 2 / (w * h);

describe("the tower's signs are the banks' own logos", () => {
  // Covered part: counted on the official pictures' own pixels.
  it.each([["lettering", LETTERING, 0.3828, [0xffb003, 0xffffff]], ["mark", MARK, 0.6592, [0xffca08, 0xfa9d1c, 0x9e9fa3, 0x636466, 0xf37022]]] as const)("the %s keeps its proportions, its holes and its colours", (_, sign, cover, colours) => {
    const wide = 10, high = (wide * sign.box.h) / sign.box.w, parts = sign.parts.map(([, d]) => solid(sign, d, wide, 0.3)), box = boxOf(parts);
    expect(sign.parts.map(([c]) => c)).toEqual(colours);
    for (const [is, asked] of [[box.min.x, 0], [box.min.y, 0], [box.max.x, wide], [box.max.y, high]] as const) expect(Math.abs(is - asked)).toBeLessThan(0.02);
    expect(Math.abs(filled(parts, wide, high) - cover)).toBeLessThan(0.01);
  });

  it("on the building nothing is stretched or slanted: the lettering is level and as long as it should be along the wall", () => {
    const s = new THREE.Scene(), skin = () => new THREE.MeshStandardMaterial();
    const top = buildTowerTop({ s, dark: false }, { glass: skin(), banded: skin(), grid: skin() });
    const signs: { colour: number; g: THREE.BufferGeometry }[] = [];
    s.traverse((x) => { if (x instanceof THREE.Mesh && Array.isArray(x.material)) signs.push({ colour: (x.material as THREE.MeshBasicMaterial[])[0]!.color.getHex(), g: x.geometry as THREE.BufferGeometry }); });
    const letters = signs.filter((x) => LETTERING.parts.some(([c]) => c === x.colour)).map((x) => x.g), box = boxOf(letters);
    const points = letters.flatMap((g) => { const p = g.getAttribute("position"); return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i)); });
    let long = 0;
    for (let x = box.min.x; x < box.max.x; x += 0.01) long += Math.hypot(0.01, frontZ(x + 0.01) - frontZ(x));
    expect(box.max.y - box.min.y).toBeCloseTo((12.75 * LETTERING.box.h) / LETTERING.box.w, 1);
    expect(Math.abs(long - 12.75)).toBeLessThan(0.45);
    // Both words stand on the same line, and every point is in front of the glass.
    for (const g of letters) expect(boxOf([g]).min.y).toBeCloseTo(box.min.y, 1);
    expect(Math.min(...points.map((p) => p.z - frontZ(p.x)))).toBeGreaterThan(0.1);
    // The mark: once on the column's front, once on its side to the road, both under its top.
    const marks = signs.filter((x) => x.colour === 0xf37022).map((x) => boxOf([x.g]));
    expect(marks).toHaveLength(2);
    expect(marks.filter((b) => b.min.z > FLOOR.z1)).toHaveLength(1);
    expect(marks.filter((b) => b.min.x > FLOOR.x1)).toHaveLength(1);
    for (const b of marks) expect(b.max.y).toBeLessThan(TOWER.column);
    top.dispose();
    expect(s.children).toHaveLength(0);
  });
});
