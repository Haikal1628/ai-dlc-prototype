import { describe, expect, it } from "vitest";
import { decisionDue, dueTime, noDeadline } from "./due";
import type { ParkCause } from "./run";

const T = 1_800_000_000_000, H = 3_600_000;
const run = (parkCause: ParkCause | null = null) => ({ at: T, parkCause });

describe("how long a decision may wait (PRD 4.4, decision 16)", () => {
  it("a plan, a question and a final approval come due after the project's hours, and pause the request after as many again", () => {
    for (const gate of ["g1", "answer", "g2"] as const) expect(decisionDue(run(), gate, 8)).toEqual({ at: T + 8 * H, pauses: T + 16 * H });
    expect([dueTime(run(), 24), dueTime(run(), 24, 2)]).toEqual([T + 24 * H, T + 48 * H]);
  });
  it("a paused request comes due too, and stays paused", () => {
    expect(decisionDue(run("ciLimit"), "parked", 24)).toEqual({ at: T + 24 * H, pauses: null });
  });
  it("nothing counts down to a release, or for a request a person stopped", () => {
    expect(decisionDue(run(), "g3", 24)).toBeNull();
    expect(decisionDue(run("stopped"), "parked", 24)).toBeNull();
    expect([noDeadline(run(), "g3"), noDeadline(run("stopped"), "parked"), noDeadline(run("ciLimit"), "parked"), noDeadline(run(), "g1")]).toEqual([true, true, false, false]);
  });
});
