import { describe, expect, it } from "bun:test";
import { repoPathProblem } from "../../rules";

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
