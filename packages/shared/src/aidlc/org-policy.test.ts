import { describe, expect, it } from "vitest";
import { BUILT_IN_PATHS, TEAM, TRIAL_AGENTS } from "./org-policy";
import { CONDITIONAL_AGENTS, DEFAULT_HIGH_RISK_PATHS } from "./run";

describe("the organisation's ground rules (Q12)", () => {
  it("the six built-in areas name exactly the engine's default careful paths, the AI's own settings file included", () => {
    expect([...BUILT_IN_PATHS].sort()).toEqual([...DEFAULT_HIGH_RISK_PATHS].sort());
    expect(BUILT_IN_PATHS).toContain(".aidlc/project.json");
  });
  it("the AI helpers tab shows six agents; only the three trial agents can be turned off, each a conditional agent", () => {
    expect(TEAM).toHaveLength(6);
    expect(TEAM).not.toContain("BusinessAnalyst");
    expect(TEAM).not.toContain("TestAutomation");
    for (const a of TRIAL_AGENTS) { expect(TEAM).toContain(a); expect(CONDITIONAL_AGENTS).toContain(a); }
  });
});
