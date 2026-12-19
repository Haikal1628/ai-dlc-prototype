import { describe, expect, it } from "vitest";
import { roomLeft } from "./room-left";

const L = (ci: number, rework: number, replan: number, replanMax = 1) => ({ ci: { used: ci, max: 2 }, rework: { used: rework, max: 2 }, replan: { used: replan, max: replanMax } });

describe("Room left (PRD 0.95, Q18)", () => {
  it("what is left of each limit, in the PRD's order: test fixes, send-backs, re-plan", () => {
    expect(roomLeft(L(1, 0, 0))).toEqual([{ kind: "ci", left: 1, max: 2, out: false }, { kind: "rework", left: 2, max: 2, out: false }, { kind: "replan", left: 1, max: 1, out: false }]);
  });
  it("a limit used up is out (the line warns with its effect); never below 0", () => {
    expect(roomLeft(L(3, 2, 1)).map((x) => [x.kind, x.left, x.out])).toEqual([["ci", 0, true], ["rework", 0, true], ["replan", 0, true]]);
  });
  it("a light run has no re-plan to count", () => {
    expect(roomLeft(L(0, 0, 0, 0)).map((x) => x.kind)).toEqual(["ci", "rework"]);
  });
});
