import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CORNERS, deskSeat } from "../office-layout";
import type { Kit } from "./outside";
import { buildRings } from "./rings";

/** Where a dragged agent can be put down (PRD §12.12.7a): the rings and what lies under the pointer. */
const down = (x: number, z: number) => new THREE.Ray(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0));
describe("the rings of a drag", () => {
  const s = new THREE.Scene(), rings = buildRings({ s } as Kit), desk = deskSeat("qa");
  const shown = () => s.children.filter((m) => m.visible).length;

  it("nothing on the floor until someone is held up, and nothing after", () => {
    expect(shown()).toBe(0);
    rings.open(desk, () => "open");
    // Two sides at each table for two, one at the four other corners, and their desk.
    expect(shown()).toBe(9);
    rings.close();
    expect(shown()).toBe(0);
  });

  it("the free place within a metre of the pointer; a taken one, or the floor between, is nowhere to let go", () => {
    rings.open(desk, (at) => (at === "arcade" ? "taken" : at === "water" ? "closed" : "open"));
    const at = (c: keyof typeof CORNERS, n = 0) => CORNERS[c].spots[n]!;
    expect(rings.over(down(at("reading").x + 0.5, at("reading").z))).toBe("reading");
    expect(rings.over(down(at("pingpong", 1).x, at("pingpong", 1).z))).toBe("pingpong");
    expect(rings.over(down(desk.x, desk.z))).toBe("desk");
    expect(rings.over(down(at("arcade").x, at("arcade").z))).toBeNull();
    expect(rings.over(down(at("water").x, at("water").z))).toBeNull();
    expect(rings.over(down(3, 0.5))).toBeNull();
    expect(rings.over(new THREE.Ray(new THREE.Vector3(0, 5, 0), new THREE.Vector3(0, 1, 0)))).toBeNull();
  });
});
