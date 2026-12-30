import { describe, expect, it } from "vitest";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { validateAll } from "@starterkit/ui/lib/validate";
import { getT } from "./i18n";
import { agentRolesWith, agentSwitches, settingsBody, settingsSchema, settingsValues } from "./project-settings";

const project = (over: Partial<AidlcProjectDto> = {}): AidlcProjectDto => ({
  id: "01a28217-1011-7507-86f1-57993128176c", name: "Tasks app", repoPath: "tasks-app", slaHours: 24, live: false,
  killed: null, notLive: null, agentRoles: [], orgAgentsOff: [], setup: { state: "ready", error: null, reason: null, source: null, sentTo: null }, figma: { choice: "unasked", url: null, version: null, screens: 0, last: null, beforePlan: false }, archived: false,
  settings: { highRiskPaths: null, lightMaxFiles: null, lightMaxLines: null },
  defaults: { policyVersion: "1.0", highRiskPaths: ["src/payments/**"], lightMaxFiles: 3, lightMaxLines: 80 },
  liveApp: null, createdAt: "2026-12-01T00:00:00Z", ...over,
});
const t = getT("en");
const errors = (v: ReturnType<typeof settingsValues>) => validateAll(v, settingsSchema(t));

describe("project Settings tab (PRD 12.4): the project's own values beside the org's", () => {
  it("has no spend limit (PRD 1.27): no cap field, and saving never sends one", () => {
    const v = settingsValues(project());
    expect(Object.keys(v)).not.toContain("runCap");
    expect(Object.keys(v)).not.toContain("dayCap");
    expect(Object.keys(settingsSchema(t))).toEqual(["sla", "paths", "maxFiles", "maxLines"]);
  });

  it("a project on the org values shows every field empty (the org value is the placeholder)", () => {
    expect(settingsValues(project())).toEqual({ sla: "", paths: "", maxFiles: "", maxLines: "" });
  });

  it("a project's own values fill the fields; paths one per line", () => {
    expect(settingsValues(project({
      slaHours: 8,
      settings: { highRiskPaths: ["src/auth/**", "db/**"], lightMaxFiles: 5, lightMaxLines: 120 },
    }))).toEqual({ sla: "8", paths: "src/auth/**\ndb/**", maxFiles: "5", maxLines: "120" });
  });

  it("saving sends only what changed; an emptied field goes back to the org value (SLA to 24, the rest to null)", () => {
    const p = project({ slaHours: 8, settings: { highRiskPaths: ["db/**"], lightMaxFiles: 5, lightMaxLines: null } });
    const v = settingsValues(p);
    expect(settingsBody(v, p)).toEqual({});
    expect(settingsBody({ ...v, sla: "", paths: "", maxFiles: "" }, p)).toEqual({ slaHours: 24, highRiskPaths: null, lightMaxFiles: null });
    expect(settingsBody({ ...v, sla: "12", paths: " db/**\n\nsrc/pay/** \n", maxLines: "200" }, p))
      .toEqual({ slaHours: 12, highRiskPaths: ["db/**", "src/pay/**"], lightMaxLines: 200 });
  });

  it("checks the contract's ranges before the request, in words", () => {
    const ok = settingsValues(project());
    expect(errors(ok)).toEqual({});
    expect(errors({ ...ok, sla: "0" }).sla).toBe(t("settings.slaRange", { min: 1, max: 720 }));
    expect(errors({ ...ok, sla: "1.5" }).sla).toBe(t("settings.whole"));
    expect(errors({ ...ok, maxFiles: "0" }).maxFiles).toBe(t("settings.atLeastOne"));
    expect(errors({ ...ok, paths: "a\na" }).paths).toBe(t("settings.pathTwice"));
    expect(errors({ ...ok, paths: "x".repeat(201) }).paths).toBe(t("settings.pathLong", { max: 200 }));
    expect(errors({ ...ok, paths: Array.from({ length: 101 }, (_, i) => `p${i}`).join("\n") }).paths).toBe(t("settings.pathsMany", { max: 100 }));
  });
});

describe("project Settings tab: the AI team (the project's three agents, owner 22 Dec 2026)", () => {
  it("one switch per agent, in PROJECT_AGENTS order: the project's own choice, marked when the org turned it off", () => {
    expect(agentSwitches(project({ agentRoles: ["Security"], orgAgentsOff: ["Designer", "Security"] }))).toEqual([
      { agent: "Architect", on: false, orgOff: false },
      { agent: "Designer", on: false, orgOff: true },
      { agent: "Security", on: true, orgOff: true },
    ]);
  });
  it("a press sends the whole new choice, in order", () => {
    const p = project({ agentRoles: ["Security"] });
    expect(agentRolesWith(p, "Architect", true)).toEqual(["Architect", "Security"]);
    expect(agentRolesWith(p, "Security", false)).toEqual([]);
    expect(agentRolesWith(p, "Security", true)).toEqual(["Security"]);
  });
});
