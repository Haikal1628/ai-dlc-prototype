import { describe, expect, it } from "vitest";
import { plainSteps } from "./plain";
import { askQuestion, buildReady, intakeDone, kill, newRun, steps, systemStop, triaged, type RunState } from "./run";

/**
 * A run that stops (parked, killed) shows on the stepper at the step it stopped at, never back at "Request": also when it
 * stopped while a question was open (the stage that asked it) or was killed while parked (the stage it was parked at).
 */
const T = 1_800_000_000_000;
const SARI = { person: "Sari", role: "Admin" } as const;
const building = (): RunState => ({ ...buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in a label", text: "Recieve.", requester: "Rina", at: T }), T), T), T, { cost: 0.1, ms: 1 }), stage: "building" });
const asked = () => askQuestion(building(), "Builder", { text: "Which label?", options: ["Receive", "Received"], blocking: true }, T);
const stoppedAt = (r: RunState) => steps(r).filter((s) => s.state === "stopped").map((s) => s.key);
/** The plain steps of the request lists, read from the same place: "build" for a run stopped in the Software Engineer's step. */
const plainAt = (r: RunState) => plainSteps(r).filter((s) => s.state === "stopped" || s.state === "ended").map((s) => s.key);

describe("steps: a stopped run stands where it stopped", () => {
  it("parked while a question was open: at the step that asked it", () => {
    const r = systemStop(asked(), "killSwitch", "Stop.", T + 1);
    expect(r).toMatchObject({ stage: "parked", from: "needsInput" });
    expect(stoppedAt(r)).toEqual(["building"]);
    expect(plainAt(r)).toEqual(["build"]);
  });

  it("killed while a question was open: at the step that asked it", () => {
    const r = kill(asked(), SARI, "Stop.", T + 1)!;
    expect(r.stage).toBe("killed");
    expect(stoppedAt(r)).toEqual(["building"]);
    expect(plainAt(r)).toEqual(["build"]);
  });

  it("killed while parked: at the step it was parked at", () => {
    const r = kill(systemStop(building(), "repoMissing", "Gone.", T + 1), SARI, "Stop.", T + 2)!;
    expect(r.stage).toBe("killed");
    expect(stoppedAt(r)).toEqual(["building"]);
    expect(plainAt(r)).toEqual(["build"]);
  });

  it("killed while parked with a question open: at the step that asked it", () => {
    const r = kill(systemStop(asked(), "repoMissing", "Gone.", T + 1), SARI, "Stop.", T + 2)!;
    expect(stoppedAt(r)).toEqual(["building"]);
    expect(plainAt(r)).toEqual(["build"]);
  });

  it("stopped in a deploy stage: the code is already in the app, so every plain step is done, not back at the request", () => {
    for (const from of ["staging", "g3", "releasing", "live"] as const) {
      for (const r of [systemStop({ ...building(), stage: from }, "repoMissing", "Gone.", T + 1), kill({ ...building(), stage: from }, SARI, "Stop.", T + 1) ?? { ...building(), stage: "killed" as const, from }]) {
        expect(plainSteps(r).every((s) => s.state === "done" || s.state === "skipped")).toBe(true);
      }
    }
  });
});
