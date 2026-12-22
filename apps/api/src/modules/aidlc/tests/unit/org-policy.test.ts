// Q12, Q35, Q36: the organisation's ground rules over the built-in POLICY, as pure rules.
import { describe, expect, it } from "bun:test";
import { POLICY } from "@starterkit/shared/aidlc/run";
import { codingToolOf } from "../../admin-settings";
import { agentsFor, areasFor, type OrgPolicy, policyFor } from "../../org-policy";
import { POLICY_VERSION } from "../../rules";

const org = (o: Partial<OrgPolicy> = {}): OrgPolicy => ({
  version: 3, ci: 1, rework: 0, replan: 0, lightMaxFiles: 5, lightMaxLines: 50, slaHours: 8, extraAreas: [], agentsOff: [], createdAt: new Date(), createdBy: null, ...o,
});
const project = { slaHours: 24, lightMaxFiles: null, lightMaxLines: null };

describe("policyFor", () => {
  it("no version: the built-in rules under the app's policy name, with the project's deadline", () => {
    expect(policyFor(project, null)).toEqual({ ...POLICY, version: POLICY_VERSION, gateTimeoutMs: 24 * 3_600_000 });
  });
  it("a version's numbers over the built-in ones, named org-<n>; the project's own light-path size wins over both", () => {
    expect(policyFor(project, org())).toMatchObject({ version: "org-3", ci: 1, rework: 0, replan: 0, lightMaxFiles: 5, lightMaxLines: 50 });
    expect(policyFor({ ...project, lightMaxFiles: 2, lightMaxLines: 20 }, org())).toMatchObject({ lightMaxFiles: 2, lightMaxLines: 20 });
    // The organisation's deadline is only a new project's default: a run keeps its project's own.
    expect(policyFor(project, org()).gateTimeoutMs).toBe(24 * 3_600_000);
  });
});

describe("agentsFor", () => {
  it("an agent an Admin turned off is never called, whatever the project asks; one left on follows the project", () => {
    expect(agentsFor(["Architect", "Security"], org({ agentsOff: ["Security"] }))).toEqual(["Architect"]);
    expect(agentsFor(["Architect"], org({ agentsOff: [] }))).toEqual(["Architect"]);
    expect(agentsFor([], org({ agentsOff: [] }))).toEqual([]);
    expect(agentsFor(["Designer"], null)).toEqual(["Designer"]);
  });
});

describe("areasFor", () => {
  const repo = ["auth", "billing/"];
  it("the project's own list wins; with no extra area the engine reads the repository's list itself", () => {
    expect(areasFor(["web/"], org({ extraAreas: [{ name: "Reports", paths: ["reports/"] }] }), repo)).toEqual(["web/"]);
    expect(areasFor(null, null, repo)).toBeUndefined();
    expect(areasFor(null, org(), repo)).toBeUndefined();
  });
  it("extra areas are added to the repository's list, never replace it, and the AI's own settings file stays in", () => {
    const out = areasFor(null, org({ extraAreas: [{ name: "Reports", paths: ["reports/", "auth"] }] }), repo);
    expect(out).toEqual(["auth", "billing/", "reports/", ".aidlc/project.json"]);
  });
});

describe("codingToolOf", () => {
  it("reads the AI coding tool's version from the newest labelled step, then the run's models; none: null", () => {
    const record = (log: { model?: string }[], models: Record<string, string> = {}) => ({ run: { log, models } });
    expect(codingToolOf(record([{ model: "sonnet via Claude Code 2.1.300, Read" }, { model: "sonnet via Claude Code 2.1.348, Read,Glob" }]))).toBe("2.1.348");
    expect(codingToolOf(record([{}], { Builder: "claude-opus-5-5 via Claude Code 2.2.0, Read,Write" }))).toBe("2.2.0");
    expect(codingToolOf(record([{ model: "stub" }], { Planner: "not recorded" }))).toBeNull();
    expect(codingToolOf(null)).toBeNull();
  });
});
