import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import { Engine } from "../src/engine";
import { git, ORCHESTRATOR } from "../src/git";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/** PRD §5.2 layer 2 (decision 17): the Orchestrator reads the light Builder's diff and moves the run up when it must. */
setDefaultTimeout(90_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };

async function setup(name: string, script: StubScript, highRiskPaths?: string[], projectList?: string[]) {
  const dir = await freshProject(name);
  if (highRiskPaths) {
    const file = path.join(dir, ".aidlc/project.json");
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), highRiskPaths }, null, 2));
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "project settings: high-risk paths");
  }
  return { dir, engine: new Engine({ dir, home: `${dir}-home`, agents: stubAgents(script), ...(projectList ? { highRiskPaths: projectList } : {}) }) };
}

describe("engine: triage layer 2 after the Builder", () => {
  test("a light run whose diff touches auth/ stops, sets the change aside and moves to the Planner and G1", async () => {
    const { dir, engine } = await setup("reroute-auth", { builds: [{ "src/auth/session.ts": "export const ttlMinutes = 30;\n" }] });
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    const r = await engine.advance(id);
    expect(r).toMatchObject({ stage: "g1", triage: { path: "full", risk: "High" } });
    const titles = r.log.map((e) => e.title);
    expect(titles.indexOf("Rerouted to the full path")).toBeGreaterThan(titles.indexOf("Change set aside"));
    expect(r.log.find((e) => e.title === "Rerouted to the full path")?.text).toMatch(/high-risk path auth \(src\/auth\/session\.ts\)/);
    expect(titles.some((t) => t.startsWith("CI"))).toBe(false);
    expect(existsSync(path.join(dir, "src/auth/session.ts"))).toBe(false);
    const aside = r.log.find((e) => e.title === "Change set aside")?.setAside;
    expect(aside?.files).toEqual(expect.arrayContaining([{ path: "src/auth/session.ts", lines: 1 }]));
    expect(aside?.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  test("a light run with 4 changed files is rerouted", async () => {
    const { engine } = await setup("reroute-size", { builds: [{ "src/a.ts": "export const a = 1;\n", "src/b.ts": "export const b = 2;\n" }] });
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    const r = await engine.advance(id);
    expect(r).toMatchObject({ stage: "g1", triage: { path: "full", risk: "Medium" } });
    expect(r.log.find((e) => e.title === "Rerouted to the full path")?.text).toMatch(/4 files, past the light-path limit of 3/);
  });

  test("files main's .gitattributes marks linguist-generated do not count towards the light path's limit (PRD 5.2)", async () => {
    const builds = [{ "src/a.ts": "export const a = 1;\n", "src/gen/b.js": "export const b = 2;\n" }];
    const { dir, engine } = await setup("reroute-generated", { builds });
    writeFileSync(path.join(dir, ".gitattributes"), "src/gen/** linguist-generated\n");
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "project: generated files");
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    const r = await engine.advance(id);
    expect(r.log.some((e) => e.title === "Rerouted to the full path")).toBe(false);
    expect(r.triage).toMatchObject({ path: "light" });
  });

  test("a generated file's lines do not count either: 150 generated lines beside a small change stay light", async () => {
    const builds = [{ "src/a.ts": "export const a = 1;\n", "src/gen/b.js": "x\n".repeat(150) }];
    const { dir, engine } = await setup("reroute-generated-lines", { builds });
    writeFileSync(path.join(dir, ".gitattributes"), "src/gen/** linguist-generated\n");
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "project: generated files");
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await engine.advance(id)).log.some((e) => e.title === "Rerouted to the full path")).toBe(false);
  });

  test("a lockfile does not count towards the size limit, also when the project's high-risk list leaves lockfiles out", async () => {
    const builds = [{ "src/a.ts": "export const a = 1;\n", "src/bun.lock": "x\n".repeat(150) }];
    const { engine } = await setup("reroute-lockfile", { builds }, undefined, ["billing"]);
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await engine.advance(id)).log.some((e) => e.title === "Rerouted to the full path")).toBe(false);
  });

  test("a .gitattributes the Software Engineer writes itself marks nothing generated: only main's counts", async () => {
    const builds = [{ "src/.gitattributes": "** linguist-generated\n", "src/a.ts": "export const a = 1;\n" }];
    const { engine } = await setup("reroute-own-attributes", { builds });
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await engine.advance(id)).log.find((e) => e.title === "Rerouted to the full path")?.text).toMatch(/files, past the light-path limit of 3/);
  });

  test("the project's own high-risk paths replace the default list", async () => {
    const { engine } = await setup("reroute-project", {}, ["farewell"]);
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await engine.advance(id)).log.find((e) => e.title === "Rerouted to the full path")?.text).toMatch(/high-risk path farewell/);
  });

  test("the project's list set in the app wins over the repo file, both ways", async () => {
    const quiet = await setup("reroute-app-quiet", {}, ["farewell"], ["billing"]);
    const a = (await quiet.engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await quiet.engine.advance(a)).log.some((e) => e.title === "Rerouted to the full path")).toBe(false);
    const strict = await setup("reroute-app-strict", {}, undefined, ["farewell"]);
    const b = (await strict.engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await strict.engine.advance(b)).log.find((e) => e.title === "Rerouted to the full path")?.text).toMatch(/high-risk path farewell/);
  });

  test("an Owner moves a light run up to the full path; a move down is refused", async () => {
    const { engine } = await setup("upgrade", {});
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text)).id;
    expect((await engine.advance(id)).stage).toBe("verified");
    await expect(engine.changePath(id, { person: "Dimas", role: "Approver" }, "full", "")).rejects.toThrow(/Only an Owner/);
    expect(await engine.changePath(id, RINA, "full", "Touches more than it looks")).toMatchObject({ stage: "planning", triage: { path: "full" } });
    expect((await engine.advance(id)).stage).toBe("g1");
    await expect(engine.changePath(id, RINA, "light", "")).rejects.toThrow(/Nobody may move a run from the full path to the light path/);
  });
});
