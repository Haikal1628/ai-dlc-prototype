import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { turnOf, type RunState } from "@starterkit/shared/aidlc/run";

describe("who See the work shows as live", () => {
  it("a stage's own agent works without a `turn` on the run (the first real run, 23 Dec 2026)", () => {
    expect(turnOf({ stage: "planning", triage: { path: "full" } } as RunState)).toBe("Planner");
  });
  it("the sheet asks turnOf, not the raw field", () => {
    expect(readFileSync(new URL("./components/work-dialog.tsx", import.meta.url), "utf8")).toContain("turnOf(run) === actor");
  });
});
