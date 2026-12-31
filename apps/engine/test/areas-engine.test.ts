import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { newRun, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { Engine } from "../src/engine";
import { createAppFixture, createFixture } from "../src/fixture";
import { git } from "../src/git";
import { readProject } from "../src/project";
import { taskPrompt } from "../src/prompts";
import { stubAgents, type StubScript } from "../src/stub";
import { SCRATCH, track } from "./helpers";

/**
 * Areas (engine contract 0.79 section 3, pesanan B3): a request names one part of the app; the Software Engineer writes
 * only there and in the shared folders. Through the real engine, git, CI and gate, with stub agents (no model, no cost).
 */
setDefaultTimeout(300_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const LIGHT = { title: "Fix typo in the empty list label", text: "The empty list label has a typo that users notice." };
const AREAS = [{ id: "api", name: "Task API", paths: ["api/"] }, { id: "screens", name: "Task screens", paths: ["ui/"] }];
const LABELS = 'export const EMPTY = "No tasks yet";\nexport const DONE = "Done";\nexport const OPEN = "Open";\nexport const ARCHIVED = "Archived";\n';
let n = 0;

/** The tasks app with areas on main: api/ and ui/ are parts, shared/ is shared code, test/ belongs to no part. */
async function project(name: string, settings: Record<string, unknown> = { areas: AREAS, sharedPaths: ["shared/"] }) {
  const dir = track(path.join(SCRATCH, `${name}-${process.pid}-${n++}`));
  rmSync(dir, { recursive: true, force: true });
  rmSync(`${dir}-home`, { recursive: true, force: true });
  await createAppFixture(dir);
  await setSettings(dir, settings);
  return dir;
}
async function setSettings(dir: string, settings: Record<string, unknown>) {
  const file = path.join(dir, ".aidlc/project.json");
  await git(dir, "checkout", "-q", "main");
  writeFileSync(file, `${JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), ...settings }, null, 2)}\n`);
  await git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "settings", "--allow-empty");
}
const engineOf = (dir: string, script: StubScript) => new Engine({ dir, home: `${dir}-home`, agents: stubAgents(script) });
const titles = async (e: Engine, id: number) => (await e.since(id, {})).events.map((x) => x.title);

describe("settings: areas and shared folders (contract 3.1)", () => {
  test("no areas: one implicit area, the whole app, and nothing changes", async () => {
    const dir = await project("areas-none", {});
    const cfg = await readProject(dir);
    expect([cfg.areas, cfg.sharedPaths]).toEqual([[], []]);
    const engine = engineOf(dir, { good: { "ui/labels.ts": LABELS, "api/extra.ts": "export const extra = 1;\n" } });
    const r = await engine.advance((await engine.submit(RINA, LIGHT.title, LIGHT.text)).id);
    expect([r.stage, r.area ?? null]).toEqual(["verified", null]);
  });
  test("areas and shared folders are read from main", async () => {
    const cfg = await readProject(await project("areas-read"));
    expect(cfg.areas).toEqual(AREAS);
    expect(cfg.sharedPaths).toEqual(["shared/"]);
  });
  test("each refusal: a shared path, a bad id, a duplicate id, a shared folder inside an area", async () => {
    const bad: [string, Record<string, unknown>, RegExp][] = [
      ["overlap", { areas: [AREAS[0], { id: "auth", name: "Sign in", paths: ["api/auth/"] }] }, /share a folder/],
      ["id", { areas: [{ id: "Task API", name: "Task API", paths: ["api/"] }] }, /lower-case letters, digits and dashes/],
      ["duplicate", { areas: [AREAS[0], { ...AREAS[1], id: "api" }] }, /same id: api/],
      ["shared", { areas: AREAS, sharedPaths: ["api/auth/"] }, /shared folder sits inside/],
    ];
    for (const [name, settings, why] of bad) {
      const e = await readProject(await project(`areas-bad-${name}`, settings)).catch((x: Error) => x);
      expect(e, name).toBeInstanceOf(Error);
      expect((e as Error).message, name).toMatch(/\.aidlc\/project\.json/);
      expect((e as Error).message, name).toMatch(why);
    }
  });
  test("an area may have folders that came after the project was made (PRD 19.3 M-2)", async () => {
    expect((await readProject(await project("areas-later", { areas: [{ id: "docs", name: "Docs", paths: ["docs/"] }] }))).areas[0]!.paths).toEqual(["docs/"]);
  });
});

describe("a run's area (contract 3.2)", () => {
  test("resolved against main at run start and kept on the request snapshot", async () => {
    const dir = await project("areas-start");
    const engine = engineOf(dir, { good: { "ui/labels.ts": LABELS } });
    const run = await engine.submit(RINA, LIGHT.title, LIGHT.text, { area: "screens" });
    expect(run.area).toEqual(AREAS[1]!);
    const r = await engine.advance(run.id);
    expect(r.stage).toBe("verified");
    const snap = (await engine.since(run.id, {})).events.find((x) => x.title === "Request snapshot taken")!;
    expect(snap.area).toEqual(AREAS[1]!);
  });
  test("an area the settings do not hold refuses the run", async () => {
    const dir = await project("areas-unknown");
    const engine = engineOf(dir, {});
    await expect(engine.submit(RINA, LIGHT.title, LIGHT.text, { area: "billing" })).rejects.toThrow("The area billing is not in this project's settings.");
    expect(await engine.runs()).toEqual([]);
    // "app" is the whole app, never an area to look up
    expect((await engine.submit(RINA, LIGHT.title, LIGHT.text, { area: "app" })).area).toBeUndefined();
  });
  test("a run the app created with an area that is gone is refused at its start, with the reason in its log", async () => {
    const dir = await project("areas-gone");
    const engine = engineOf(dir, {});
    const first = await engine.submit(RINA, LIGHT.title, LIGHT.text, { area: "screens" });
    // the app's own record of a request: the area id only, its branch still to create
    const { FileRunStore } = await import("../src/store");
    const { requestRecord } = await import("@starterkit/shared/aidlc/store");
    const made = requestRecord({ id: first.id + 1, ...LIGHT, requester: "Rina", at: Date.now(), area: "billing" });
    await new FileRunStore(path.join(`${dir}-home`, "runs")).create({ ...made.record, attempts: {} } as never, made.events);
    const r = await engine.advance(first.id + 1);
    expect([r.stage, r.closed]).toEqual(["rejected", true]);
    expect(r.log.at(-1)).toMatchObject({ title: "Area not found", text: "The area billing is not in this project's settings." });
    expect((await git(dir, "branch", "--list", `aidlc/run-${first.id + 1}`)).out.trim()).toBe("");
  });
  test("the run keeps its start folders when the settings change before the Software Engineer works", async () => {
    const dir = await project("areas-kept");
    const engine = engineOf(dir, { good: { "ui/labels.ts": LABELS } });
    const run = await engine.submit(RINA, LIGHT.title, LIGHT.text, { area: "screens" });
    await setSettings(dir, { areas: [AREAS[0], { id: "screens", name: "Task screens", paths: ["shared/"] }], sharedPaths: [] });
    const r = await engine.advance(run.id);
    expect(r.stage).toBe("verified");
    expect(r.area).toEqual(AREAS[1]!);
  });
});

describe("the gate and a run's area (contract 3.3)", () => {
  test("inside its area: passes", async () => {
    const dir = await project("areas-inside");
    const engine = engineOf(dir, { good: { "ui/labels.ts": LABELS } });
    const r = await engine.advance((await engine.submit(RINA, LIGHT.title, LIGHT.text, { area: "screens" })).id);
    expect([r.stage, r.reworks]).toEqual(["verified", 0]);
    expect(await titles(engine, r.id)).not.toContain("Touches shared code");
  });
  test("in another area: refused with the area's name, counted as a rework, and the Software Engineer is told why", async () => {
    const dir = await project("areas-other");
    const seen: string[][] = [];
    const stub = stubAgents({ good: { "ui/labels.ts": LABELS }, builds: [{ "api/extra.ts": "export const extra = 1;\n" }, {}] });
    const agents = { ...stub, builder: (i: AgentInput) => { seen.push(i.findings); return stub.builder(i); } };
    const engine = new Engine({ dir, home: `${dir}-home`, agents });
    const r = await engine.advance((await engine.submit(RINA, LIGHT.title, LIGHT.text, { area: "screens" })).id);
    const why = "The change touches the area Task API, which this request is not for: api/extra.ts.";
    expect([r.stage, r.reworks, r.totals.reworks]).toEqual(["verified", 1, 1]);
    expect(r.log.find((e) => e.title === "Change outside the area")?.text).toBe(why);
    expect(seen).toEqual([[], [why]]);
    expect((await git(dir, "ls-files", "api/extra.ts")).out.trim()).toBe("");
  });
  test("in no area and not shared: refused the same way, naming the request's own area", async () => {
    const dir = await project("areas-nowhere");
    const engine = engineOf(dir, { good: { "ui/labels.ts": LABELS }, builds: [{ "test/extra.test.ts": 'import { test } from "bun:test";\ntest("x", () => {});\n' }, {}] });
    const r = await engine.advance((await engine.submit(RINA, LIGHT.title, LIGHT.text, { area: "screens" })).id);
    expect(r.log.find((e) => e.title === "Change outside the area")?.text).toBe("The change is outside the area Task screens, which this request is for: test/extra.test.ts.");
    expect([r.stage, r.reworks]).toEqual(["verified", 1]);
  });
  test("in the shared folders: allowed, said once with the files, and a light run moves to the full path", async () => {
    const dir = await project("areas-shared");
    const types = `${readFileSync(path.join(dir, "shared/types.ts"), "utf8")}\nexport const ARCHIVE_AFTER_DAYS = 30;\n`;
    const engine = engineOf(dir, { good: { "ui/labels.ts": LABELS, "shared/types.ts": types } });
    const id = (await engine.submit(RINA, LIGHT.title, LIGHT.text, { area: "screens" })).id;
    let r: RunState = await engine.load(id);
    for (let i = 0; i < 12 && r.stage !== "planning"; i++) r = (await engine.step(id)).run;
    expect(r.stage).toBe("planning");
    expect(r.triage).toMatchObject({ path: "full", rule: "Rerouted after the Software Engineer: The diff touches shared code (shared/types.ts)." });
    const shared = r.log.filter((e) => e.title === "Touches shared code");
    expect(shared.map((e) => e.text)).toEqual(["This change also writes shared code: shared/types.ts."]);
    expect(r.area).toEqual(AREAS[1]!);
  });
  test("a request for the whole app writes anywhere the builder may, shared code included, with no event", async () => {
    const dir = await project("areas-app");
    const types = `${readFileSync(path.join(dir, "shared/types.ts"), "utf8")}\nexport const ARCHIVE_AFTER_DAYS = 30;\n`;
    const engine = engineOf(dir, { good: { "ui/labels.ts": LABELS, "api/extra.ts": "export const extra = 1;\n", "shared/types.ts": types } });
    const r = await engine.advance((await engine.submit(RINA, LIGHT.title, LIGHT.text)).id);
    expect(r.stage).toBe("verified");
    expect(await titles(engine, r.id)).not.toContain("Touches shared code");
  });
});

describe("prompts: the area (contract 3.4)", () => {
  const paths = { builderPaths: ["api/", "ui/", "shared/", "test/"], lockedPaths: ["test/acceptance/"], sharedPaths: ["shared/"] };
  const input = (area?: (typeof AREAS)[number]): AgentInput => ({
    run: { ...newRun({ id: 7, ...LIGHT, requester: "Rina", at: 0, ...(area ? { area: area.id } : {}) }), ...(area ? { area } : {}) }, dir: "/tmp/x", runDir: ".aidlc/runs/7/", attempt: 1, findings: [], ci: null,
  });
  test("the System Analyst and the Software Engineer get the area's name and folders and the shared folders", () => {
    for (const role of ["planner", "builder"] as const) {
      const p = taskPrompt(role, input(AREAS[1]), paths);
      expect(p, role).toContain("Task screens");
      expect(p, role).toContain("ui/");
      expect(p, role).toMatch(/Shared folders[^\n]*shared\//);
    }
    expect(taskPrompt("planner", input(AREAS[1]), paths)).toMatch(/In tasks\.md, list every file outside the area/);
    // A replan skips G1, so it can open nothing: it is told only what the approval already covers.
    const again = taskPrompt("planner", { ...input(AREAS[1]), run: { ...input(AREAS[1]).run, replanning: true, alsoAreas: [AREAS[0]!] } }, paths);
    expect(again).toContain("the other areas the approval covers (Task API: api/)");
    expect(again).not.toMatch(/list every file outside the area/);
    expect(taskPrompt("builder", input(AREAS[1]), paths)).toMatch(/never widen/i);
  });
  test("a request for the whole app, and the other roles, get no area block", () => {
    expect(taskPrompt("builder", input(), paths)).not.toMatch(/This request is for the area/);
    expect(taskPrompt("qa", input(AREAS[1]), paths)).not.toMatch(/This request is for the area/);
  });
});

describe("a plan that also changes another area (PRD 1.10, Q53)", () => {
  const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
  const TWO = { builderPaths: ["src/", "lib/", "test/"], areas: [{ id: "core", name: "Greetings", paths: ["src/", "test/"] }, { id: "money", name: "Money", paths: ["lib/"] }] };
  const start = async (name: string, script: StubScript) => {
    const dir = track(path.join(SCRATCH, `${name}-${process.pid}-${n++}`));
    await createFixture(dir);
    await setSettings(dir, TWO);
    const engine = engineOf(dir, script);
    const id = (await engine.submit(RINA, FULL.title, FULL.text, { area: "core" })).id;
    return { engine, id, atG1: await engine.advance(id) };
  };
  const both = { builds: [{ "lib/money.ts": "export const CENTS = 100;\n" }] };
  test("approved at G1, the Software Engineer writes there too", async () => {
    const { engine, id, atG1 } = await start("areas-also", { ...both, plannedFiles: ["src/farewell.ts", "lib/money.ts"] });
    expect([atG1.stage, atG1.alsoAreas, atG1.namedAreas]).toEqual(["g1", [{ id: "money", name: "Money", paths: ["lib/"] }], undefined]);
    expect(await titles(engine, id)).toContain("Plan changes another part");
    await engine.decideG1(id, RINA, "approve", "");
    const r = await engine.advance(id);
    expect([r.stage, r.reworks]).toEqual(["verified", 0]);
  });
  test("an area the plan only says to leave alone is not opened, and a write there is refused", async () => {
    const { engine, id, atG1 } = await start("areas-leave-alone", { ...both, plannedFiles: ["src/farewell.ts"], leaveAlone: ["lib/money.ts"] });
    expect([atG1.stage, atG1.alsoAreas ?? [], atG1.namedAreas]).toEqual(["g1", [], ["Money"]]);
    expect(await titles(engine, id)).not.toContain("Plan changes another part");
    await engine.decideG1(id, RINA, "approve", "");
    await engine.advance(id);
    expect(await titles(engine, id)).toContain("Change outside the area");
  });
  test("an area the plan did not name stays refused", async () => {
    const { engine, id, atG1 } = await start("areas-not-also", { ...both, plannedFiles: ["src/farewell.ts"] });
    expect(atG1.alsoAreas ?? []).toEqual([]);
    await engine.decideG1(id, RINA, "approve", "");
    await engine.advance(id);
    expect(await titles(engine, id)).toContain("Change outside the area");
  });
});
