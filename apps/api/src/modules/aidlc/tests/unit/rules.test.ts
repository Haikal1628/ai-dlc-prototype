import { describe, expect, it } from "bun:test";
import { POLICY } from "@starterkit/shared/aidlc/run";
import { engineSettings, repoPathProblem } from "../../rules";

describe("repoPathProblem", () => {
  const root = "/home/dev/ai-dlc-prototype";
  it("refuses this repository, a folder inside it, and a folder that contains it", () => {
    expect(repoPathProblem(root, root)).toMatch(/outside/);
    expect(repoPathProblem(`${root}/apps/api`, root)).toMatch(/outside/);
    expect(repoPathProblem(`${root}/.superpowers/scratch`, root)).toMatch(/outside/);
    expect(repoPathProblem("/home/dev", root)).toMatch(/outside/);
  });
  it("allows a project folder in the gitignored scratch area (AGENTS §1: target projects live there)", () => {
    expect(repoPathProblem(`${root}/.superpowers/scratch/tasks-app`, root)).toBeNull();
    expect(repoPathProblem(`${root}/.superpowers/scratch/../../apps`, root)).toMatch(/outside/);
  });
  it("allows a sibling folder whose name only starts the same", () => {
    expect(repoPathProblem("/home/dev/ai-dlc-prototype-target", root)).toBeNull();
    expect(repoPathProblem("/srv/aidlc/tasks", root)).toBeNull();
  });
});

describe("engineSettings: the project's triage settings as the engine reads them", () => {
  const base = { slaHours: 24, highRiskPaths: null, lightMaxFiles: null, lightMaxLines: null };
  it("the org policy and the repository's own high-risk list when the project sets nothing", () => {
    const s = engineSettings(base);
    expect(s.policy).toMatchObject({ version: "aidlc-policy-2", gateTimeoutMs: 24 * 3_600_000, lightMaxFiles: POLICY.lightMaxFiles, lightMaxLines: POLICY.lightMaxLines });
    expect(s.highRiskPaths).toBeUndefined();
  });
  it("the project's own limits and list win", () => {
    const s = engineSettings({ ...base, highRiskPaths: ["billing/"], lightMaxFiles: 5, lightMaxLines: 200 });
    expect(s.policy).toMatchObject({ lightMaxFiles: 5, lightMaxLines: 200 });
    expect(s.highRiskPaths).toEqual(["billing/"]);
  });
});
