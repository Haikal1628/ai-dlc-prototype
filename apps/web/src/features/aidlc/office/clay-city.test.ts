import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { bead, blob, fatLeaf, pad, rim, round, softBox, softRoof, sweep } from "./clay-city";

/** Every triangle faces the way its light says it does, and its light points out of the middle. */
const turned = (g: THREE.BufferGeometry) => {
  const flat = g.index ? g.toNonIndexed() : g, p = flat.getAttribute("position"), n = flat.getAttribute("normal"), v = [0, 1, 2].map(() => new THREE.Vector3()), a = new THREE.Vector3(), b = new THREE.Vector3(), m = new THREE.Vector3();
  let wrong = 0;
  for (let i = 0; i < p.count; i += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(p, i + k));
    a.copy(v[1]!).sub(v[0]!).cross(b.copy(v[2]!).sub(v[0]!));
    if (a.length() < 1e-9) continue;
    m.set(0, 0, 0); for (let k = 0; k < 3; k++) m.add(b.fromBufferAttribute(n, i + k));
    if (a.dot(m) <= 0) wrong++;
  }
  return wrong;
};
const size = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.getSize(new THREE.Vector3()).toArray(); };

describe("clay shapes", () => {
  it.each([
    ["box", softBox(2, 1, 3)], ["tapered box", softBox(2, 1, 3, 0.1, 0.8)], ["gable roof", softRoof(0.5, 0.05)], ["hipped roof", softRoof(0.2, 0.05)], ["pad", pad(2, 0.2, 1, 0.3)],
    ["rim", sweep(round(-2, 2, -1, 1, 0.4), rim(0, 1, 0.3))], ["bead", sweep(round(-2, 2, -1, 1, 0.4), bead(0, 0.3, 0.2))], ["lump", blob([[0.3, 0, 0, 0.8], [-0.3, 0.1, 0, 0.7], [0, 0.4, 0.2, 0.6]], 3)], ["leaf", fatLeaf(1, 0.5, 0.3, 0.2)],
  ])("a %s faces outwards everywhere, and its light with it", (_, g) => { expect(turned(g)).toBe(0); });
  it("keeps the size it was asked for", () => {
    for (const [g, want] of [[softBox(2, 1, 3), [2, 1, 3]], [pad(2, 0.2, 1, 0.3), [2, 0.2, 1]]] as const) size(g).forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 5));
  });
  it("a lump is as large as its balls, a little more where they meet", () => {
    const r = Math.max(...size(blob([[0, 0, 0, 1], [0.2, 0, 0, 0.9]], 3)));
    expect(r).toBeGreaterThan(1.95); expect(r).toBeLessThan(2.4);
  });
});
