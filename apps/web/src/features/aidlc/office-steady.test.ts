import { describe, expect, it } from "vitest";
import { limits, steps } from "@starterkit/shared/aidlc/run";
import { ruledBy } from "@starterkit/shared/aidlc/org-policy";
import { networkFrom, type RunNetwork } from "./run-network";
import { officeOf, restScene } from "./office-model";
import { sameFrom, whileDrawn, type OfficeFrom } from "./office-steady";
import { atCi, building, firstDrawn, logOf } from "./office-story.test-util";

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
  it("a plan whose design is still being drawn: the UI/UX Designer works and nobody is asked; once drawn, the Product Owner is", () => {
    const run = firstDrawn(), at = (drawing: boolean) => {
      const f = whileDrawn({ ...drawn({ run, log: logOf(run) }), drawing } as OfficeFrom) as { steps: ReturnType<typeof steps>; limits: ReturnType<typeof limits>; net: RunNetwork };
      const s = officeOf(f.steps, networkFrom(f.net, f.steps, f.limits));
      return [s.stage, s.turn, s.who.designer.doing];
    };
    expect([at(true), at(false)]).toEqual([["planning", null, "work"], ["g1", "owner", "wait"]]);
    expect(sameFrom({ ...drawn(), drawing: true } as OfficeFrom, drawn())).toBe(false);
  });
  it("the resting office is the same each time, and not a run", () => {
    expect(sameFrom({ scene: restScene() }, { scene: restScene() })).toBe(true);
    expect(sameFrom({ scene: restScene() }, drawn())).toBe(false);
  });
});
