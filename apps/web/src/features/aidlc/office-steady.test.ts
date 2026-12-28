import { describe, expect, it } from "vitest";
import { limits, steps } from "@starterkit/shared/aidlc/run";
import { ruledBy } from "@starterkit/shared/aidlc/org-policy";
import { restScene } from "./office-model";
import { sameFrom, type OfficeFrom } from "./office-steady";
import { atCi, building, logOf } from "./office-story.test-util";

describe("what makes the office read its run again", () => {
  const run = building(), log = logOf(run);
  /** As the run page makes it at every tick of its clock: new objects around the same run and events. */
  const drawn = (o: { run?: typeof run; log?: typeof log; mine?: boolean; applying?: "lock" } = {}): OfficeFrom => {
    const r = { ...(o.run ?? run) }, policy = ruledBy({ ci: 2, rework: 2, replan: 1 });
    return { steps: steps(r), limits: limits(r, policy), net: { run: r, log: [...(o.log ?? log)], mine: !!o.mine, recorded: false, policy, newest: true }, applying: o.applying ?? null, builderLabel: null };
  };
  it("the page drawn again by its clock: nothing", () => { expect(sameFrom(drawn(), drawn())).toBe(true); });
  it("another run, one more event, a turn that became the viewer's, a decision on its way: each of them", () => {
    const next = atCi();
    expect([sameFrom(drawn(), drawn({ run: next, log: logOf(next) })), sameFrom(drawn(), drawn({ log: log.slice(0, -1) })), sameFrom(drawn(), drawn({ mine: true })), sameFrom(drawn(), drawn({ applying: "lock" }))]).toEqual([false, false, false, false]);
  });
  it("the resting office is the same each time, and not a run", () => {
    expect(sameFrom({ scene: restScene() }, { scene: restScene() })).toBe(true);
    expect(sameFrom({ scene: restScene() }, drawn())).toBe(false);
  });
});
