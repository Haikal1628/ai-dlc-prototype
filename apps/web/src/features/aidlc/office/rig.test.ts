import { Box3, DynamicDrawUsage, Mesh, Vector3, type BufferAttribute } from "three";
import { describe, expect, it } from "vitest";
import { CAST, makeRig, pose, prepareRigs, type CastKey, type PoseState } from "./rig";
import { makeShapes } from "./shapes";

const STATES: PoseState[] = ["walk", "stand", "give", "console", "arcade", "coffeeStand", "foos", "pong", "brew", "reach", "yawn", "shrug", "type", "mouse", "talk", "coffee", "eat", "game", "film", "book", "stretch", "listen", "read", "sit"];

/** One office's shapes for all of them, as in the office: the hands are the slow part to make. */
const office = makeShapes();
const broken = (a: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) if (Number.isNaN(a[i])) return true; return false; };

describe("office rig (PRD §12.12.6)", () => {
  it("a pose is a pure function of time: the same moment draws the same body", () => {
    for (const st of STATES) expect(pose(st, 3.21, 1.37, { yaw: 0.2 })).toEqual(pose(st, 3.21, 1.37, { yaw: 0.2 }));
  });

  it("sitting puts the hips at chair height, standing at standing height", () => {
    expect(pose("type", 1, 0).hipY).toBeCloseTo(0.52);
    expect(pose("listen", 1, 0).hipY).toBeCloseTo(0.52);
    expect(pose("console", 1, 0).hipY).toBeCloseTo(0.98);
    expect(pose("walk", 1, 0).hipY).toBeGreaterThan(0.9);
  });

  it("only the speaker's mouth moves at the table; a listener's head turns to the yaw it is given", () => {
    const talking = [0.1, 0.4, 0.7, 1.0].map((t) => pose("talk", t, 0).mouth ?? 0);
    expect(Math.max(...talking)).toBeGreaterThan(0.1);
    expect(pose("listen", 2, 0, { yaw: 0.6 }).mouth ?? 0).toBe(0);
    expect(pose("listen", 2, 0, { yaw: 0.6 }).yaw).toBe(0.6);
  });

  it("the console keys move only while the checks run", () => {
    const wrists = (typing: boolean) => [0.05, 0.11, 0.17, 0.23].map((t) => pose("console", t, 0, { typing }).wr[1][1]);
    expect(new Set(wrists(false)).size).toBe(1);
    expect(new Set(wrists(true)).size).toBeGreaterThan(1);
  });

  it("at the corners: the bat comes through with the swing, the rods move only during a game, arms go up for a stretch", () => {
    expect(pose("pong", 1, 0, { swing: 1 }).wr[1][2]).toBeLessThan(pose("pong", 1, 0).wr[1][2] - 0.4);
    const rods = (swing: number) => new Set([0.05, 0.11, 0.17].map((t) => pose("foos", t, 0, { swing }).wr[1][2])).size;
    expect([rods(0), rods(1)]).toEqual([1, 3]);
    expect(pose("yawn", 1, 0, { since: 1.3 }).wr[1][1]).toBeGreaterThan(2);
    expect(pose("yawn", 1, 0, { since: 3 }).wr[1][1]).toBeCloseTo(pose("stand", 1, 0).wr[1][1]);
  });

  it("the hands stay on what they play with: the arcade's stick and buttons, the foosball handles outside the table", () => {
    for (const t of [0.1, 0.7, 1.9]) {
      const a = pose("arcade", t, 0, { typing: true }), f = pose("foos", t, 0, { swing: 1 });
      // Above the arcade's panel, 1.035 high, and never as low as its edge.
      for (const s of [-1, 1] as const) expect(a.wr[s][1]).toBeGreaterThan(1.13);
      // The table's side is 0.54 in front of a player, a fist reaches 0.1 past the wrist.
      for (const s of [-1, 1] as const) expect(f.wr[s][2]).toBeGreaterThan(-0.44);
    }
    expect(pose("arcade", 0.4, 0, { typing: true }).wr[-1]).not.toEqual(pose("arcade", 0.9, 0, { typing: true }).wr[-1]);
  });

  it("every member of the cast builds and takes every pose", () => {
    for (const k of Object.keys(CAST) as CastKey[]) {
      const r = makeRig(CAST[k], office);
      for (const st of STATES) expect(() => r.apply(pose(st, 0.5, 1))).not.toThrow();
    }
  });

  it("has the big round head of the clay look, five to six to a body, and no number of a pose breaks a shape", () => {
    for (const k of Object.keys(CAST) as CastKey[]) {
      const r = makeRig(CAST[k], office), head = new Box3(), all = new Box3();
      for (const st of STATES) {
        r.apply(pose(st, 0.5, 1));
        // Only the limbs change with a pose; the rest is looked at once.
        r.g.traverse((x) => { if (x instanceof Mesh && (st === STATES[0] || (x.geometry.getAttribute("position") as BufferAttribute).usage === DynamicDrawUsage)) for (const n of ["position", "normal"]) if (broken(x.geometry.getAttribute(n).array)) throw new Error(`${k}, ${st}: a ${n} is not a number`); });
      }
      r.apply(pose("stand", 0, 0)); r.g.updateMatrixWorld(true);
      r.head.traverse((x) => { if (x instanceof Mesh) { x.geometry.computeBoundingBox(); all.union(x.geometry.boundingBox!.clone().applyMatrix4(x.matrixWorld)); } });
      const face = r.head.getObjectByName("face") as Mesh; head.setFromBufferAttribute(face.geometry.getAttribute("position") as BufferAttribute).applyMatrix4(face.matrixWorld);
      const heads = all.max.y / (head.max.y - head.min.y);
      expect(heads, k).toBeGreaterThan(5); expect(heads, k).toBeLessThan(6);
    }
  });

  it("everybody can be made ahead, a turn each: the one made ahead is given out once, and a closed page stops it", async () => {
    const shapes = makeShapes(); let turns = 0;
    expect(await prepareRigs(shapes, async () => { turns++; return false; })).toBe(false);
    expect(turns).toBeGreaterThan(Object.keys(CAST).length);
    const t = performance.now(), first = makeRig(CAST.qa, shapes), quick = performance.now() - t;
    expect(quick).toBeLessThan(5);
    expect(makeRig(CAST.qa, shapes)).not.toBe(first);
    expect(await prepareRigs(makeShapes(), async () => true)).toBe(true);
  });

  it("the hands are where the pose puts them, whatever the trunk does", () => {
    const r = makeRig(CAST.owner, office), at = new Vector3();
    for (const st of STATES) {
      const J = pose(st, 0.5, 1); r.apply(J); r.g.updateMatrixWorld(true);
      for (const [s, hand] of [[1, r.hand], [-1, r.handL]] as const) expect(hand.getWorldPosition(at).distanceTo(new Vector3(...J.wr[s])), `${st} ${s}`).toBeLessThan(0.06);
    }
  });
});
