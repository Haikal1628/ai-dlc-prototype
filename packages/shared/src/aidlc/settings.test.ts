import { describe, expect, it } from "vitest";
import { DEFAULT_SLA_HOURS, PATHS_MAX, PATH_MAX_LENGTH, SLA_RANGE } from "./settings";
import { CreateAidlcProjectBody, UpdateAidlcProjectBody } from "../contracts/aidlc";

describe("AI-DLC project settings limits (PRD 12.4 Settings)", () => {
  it("the SLA default and range; a new project's body leaves the deadline to the organisation's ground rules (Q12)", () => {
    expect(DEFAULT_SLA_HOURS).toBe(24);
    expect(SLA_RANGE).toEqual({ min: 1, max: 720 });
    expect(CreateAidlcProjectBody.parse({ name: "A", repoPath: "a" }).slaHours).toBeUndefined();
    expect(UpdateAidlcProjectBody.safeParse({ slaHours: SLA_RANGE.max + 1 }).success).toBe(false);
    expect(UpdateAidlcProjectBody.safeParse({ slaHours: SLA_RANGE.min }).success).toBe(true);
  });
  it("high-risk paths: at most 100, each at most 200 characters, as the contract checks", () => {
    expect(PATHS_MAX).toBe(100);
    expect(PATH_MAX_LENGTH).toBe(200);
    for (const bad of ["../x", "a/../b", "./x", "/src/", "C:\\x", "src\\pay"]) expect(UpdateAidlcProjectBody.safeParse({ highRiskPaths: [bad] }).success, bad).toBe(false);
    for (const good of ["src/pay/", "auth", ".github/", "package.json", "a..b/c"]) expect(UpdateAidlcProjectBody.safeParse({ highRiskPaths: [good] }).success, good).toBe(true);
    expect(UpdateAidlcProjectBody.safeParse({ highRiskPaths: Array.from({ length: PATHS_MAX + 1 }, (_, i) => `p${i}`) }).success).toBe(false);
    expect(UpdateAidlcProjectBody.safeParse({ highRiskPaths: ["x".repeat(PATH_MAX_LENGTH + 1)] }).success).toBe(false);
  });
});
