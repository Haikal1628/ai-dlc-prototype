import { describe, expect, it } from "vitest";
import { CAST, makeRig, pose, type CastKey, type PoseState } from "./rig";
import { makeShapes } from "./shapes";

const STATES: PoseState[] = ["walk", "stand", "give", "console", "coffeeStand", "foos", "pong", "brew", "reach", "yawn", "shrug", "type", "mouse", "talk", "coffee", "eat", "game", "film", "book", "stretch", "listen", "read", "sit"];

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

  it("every member of the cast builds and takes every pose", () => {
    for (const k of Object.keys(CAST) as CastKey[]) {
      const r = makeRig(CAST[k], makeShapes());
      for (const st of STATES) expect(() => r.apply(pose(st, 0.5, 1))).not.toThrow();
      expect(r.g.children.length).toBeGreaterThan(10);
    }
  });
});
