import { describe, expect, it } from "bun:test";
import { aheadOf, aheadOfNew, laneOf, nextInLine, type SlotRun, WHOLE_APP } from "../../rules";

const run = (number: number, lane: string, o: Partial<SlotRun> = {}): SlotRun => ({ id: `r${number}`, number, lane, stage: "building", queuedAt: null, ...o });
const queued = (number: number, lane: string, at: number) => run(number, lane, { stage: "intake", queuedAt: at });

describe("who a run waits for (Q53)", () => {
  it("the run working in its part, while another part's run holds nothing up", () => {
    const shop = run(13, "shop"), pay = run(12, "pay"), me = queued(15, "pay", 5), runs = [shop, pay, me];
    expect(aheadOf(me, { shop: "r13", pay: "r12" }, runs)?.number).toBe(12);
    expect(aheadOf(pay, { shop: "r13", pay: "r12" }, runs)).toBeNull();
  });
  it("a whole-app run waits for the runs that work; a later part run waits behind it", () => {
    const pay = run(12, "pay"), whole = queued(16, WHOLE_APP, 5), late = queued(17, "shop", 6), runs = [pay, whole, late];
    expect(aheadOf(whole, { pay: "r12" }, runs)?.number).toBe(12);
    expect(aheadOf(late, { pay: "r12" }, runs)?.number).toBe(16);
  });
  it("a run at a gate or parked holds nothing, and nobody waits for it", () => {
    const gate = run(12, "pay", { stage: "g1" }), me = queued(15, "pay", 5);
    expect(aheadOf(me, { pay: "r12" }, [gate, me])).toBeNull();
    expect(aheadOf(gate, {}, [gate, me])).toBeNull();
  });
  it("only the first in line is next", () => {
    const a = queued(15, "pay", 5), b = queued(17, "pay", 6), other = queued(14, "shop", 1), runs = [run(12, "pay"), a, b, other];
    expect([a, b, other].map((x) => nextInLine(x, runs))).toEqual([true, false, true]);
    const whole = queued(16, WHOLE_APP, 7), late = queued(18, "shop", 8), all = [...runs, whole, late];
    expect([whole, late].map((x) => nextInLine(x, all))).toEqual([true, false]);
  });
  it("never itself, also when its own turn is still written down", () => {
    const me = queued(15, "pay", 5);
    expect(aheadOf(me, { pay: "r15" }, [me])).toBeNull();
  });
});

describe("what a request sent now would wait for", () => {
  it("nothing in a free part, the holder in a busy one", () => {
    const runs = [run(12, "pay")];
    expect(aheadOfNew("shop", { pay: "r12" }, runs)).toBeNull();
    expect(aheadOfNew("pay", { pay: "r12" }, runs)?.number).toBe(12);
    expect(aheadOfNew(WHOLE_APP, { pay: "r12" }, runs)?.number).toBe(12);
  });
  it("a run just sent there counts before the worker gives it the turn", () => {
    expect(aheadOfNew("pay", {}, [run(12, "pay", { stage: "intake" })])?.number).toBe(12);
  });
});

describe("a plan that also changes another part (PRD 1.10)", () => {
  const also = { areaId: "pay", alsoAreas: [{ id: "shop" }], log: [] };
  it("works as the whole app once its plan is approved, and in its own part while the plan is rewritten", () => {
    expect(laneOf({ ...also, stage: "building" }, ["pay", "shop"])).toBe(WHOLE_APP);
    expect(laneOf({ ...also, stage: "planning" }, ["pay", "shop"])).toBe("pay");
    expect(laneOf({ ...also, alsoAreas: [], stage: "building" }, ["pay", "shop"])).toBe("pay");
  });
  it("so it waits for the request at work in the other part", () => {
    const me = run(14, WHOLE_APP), other = run(13, "shop");
    expect(aheadOf(me, { shop: "r13" }, [me, other])?.number).toBe(13);
  });
});
