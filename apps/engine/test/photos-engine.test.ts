// Attached pictures as files of the project (B8): the plan names them, a person approves that plan, and the engine copies
// them, byte for byte, before the Software Engineer starts. Whatever cannot be copied is refused before the approval.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readText } from "@starterkit/shared/aidlc/event-texts";
import { parseTitle } from "@starterkit/shared/aidlc/event-titles";
import { newRun, withBaseline, withPlanSummary, type RunState } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { photoProblem, placePhotos, readPhotos } from "../src/photos";
import { taskPrompt } from "../src/prompts";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

setDefaultTimeout(120_000);
const RINA = { person: "Rina", role: "Owner" as const }, DIMAS = { person: "Dimas", role: "Approver" as const };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with the shop's photo when they leave." };
/** Bytes that a text tool would break: a real PNG's first bytes, line ends and values that are no UTF-8. */
const png = (n: number) => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0xff, 0xfe, n, 0x0a, 0x0d, 0]);
const FILES = { "Foto toko.png": png(1), "layar.png": png(2) };
const TO = "src/img/toko.png", PHOTOS = [{ from: "Foto toko.png", to: TO }];
const summary = (photos: unknown) => ({ build: "A farewell.", criteria: ["AC-1 farewell names the person."], notIncluded: [], fields: ["frontend"], photos });

/** The run's attachments as the worker writes them, out of git's sight. */
function attach(wd: string, n: number, files: Record<string, Buffer> = FILES) {
  const rel = `.aidlc/runs/${n}/attachments/`, at = path.join(wd, rel);
  mkdirSync(at, { recursive: true });
  for (const [name, bytes] of Object.entries(files)) writeFileSync(path.join(at, name), bytes);
  writeFileSync(path.join(at, "INDEX.md"), `# Attached files\n\n${Object.entries(files).map(([name, b]) => `- ${name} (png, ${b.length} bytes): ${rel}${name}`).join("\n")}\n`);
}
async function project(name: string, script: StubScript, settings: Record<string, unknown> = {}) {
  const dir = await freshProject(name), f = path.join(dir, ".aidlc/project.json");
  writeFileSync(path.join(dir, ".git/info/exclude"), "/.aidlc/runs/*/attachments/\n");
  writeFileSync(path.join(dir, ".gitignore"), "src/local/\n");
  writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), ...settings }, null, 2));
  await git(dir, "add", "-A");
  await git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "settings");
  const stub = stubAgents(script), saw: (Buffer | null)[] = [];
  const builder = (i: AgentInput) => {
    const at = path.join(i.dir, TO);
    saw.push(existsSync(at) ? readFileSync(at) : null);
    return stub.builder(i);
  };
  const engine = new Engine({ dir, home: `${dir}-home`, agents: { ...stub, builder }, onPrepared: async (n, wd) => attach(wd, n) });
  return { dir, engine, saw };
}
const at = async (dir: string, ref: string, file: string) => {
  const p = Bun.spawn(["git", "show", `${ref}:${file}`], { cwd: dir, stdout: "pipe", stderr: "ignore" });
  const bytes = Buffer.from(await new Response(p.stdout).arrayBuffer());
  return (await p.exited) === 0 ? bytes : null;
};
/** The log screen has words for all of it, in both languages (event-texts.ts). */
const known = (text: string) => readText(text).every((p) => typeof p !== "string" || !p.trim());
const lines = (r: RunState, title: string) => r.log.filter((e) => e.title === title);

describe("a photo the approved plan names", () => {
  test("is shown at the approval, copied after it, committed as the attachment itself and merged", async () => {
    // The Software Engineer writes over it, as a text tool would.
    const { dir, engine, saw } = await project("photo-ok", { planSummary: summary(PHOTOS), builds: [{ [TO]: "not a picture\n" }] });
    const id = (await engine.submit(RINA, FULL.title, FULL.text)).id;
    let r = await engine.advance(id);
    expect(r.stage).toBe("g1");
    expect(r.planSummary?.photos).toEqual(PHOTOS);
    expect(await at(dir, `aidlc/run-${id}`, TO)).toBeNull();
    await engine.decideG1(id, RINA, "approve", "Fine.", r.baselineVersion!);
    r = await engine.advance(id);
    expect(r.stage).toBe("verified");
    expect(saw).toEqual([FILES["Foto toko.png"]]);
    expect(await at(dir, `aidlc/run-${id}`, TO)).toEqual(FILES["Foto toko.png"]);
    const events = (await engine.since(id, {})).events;
    expect(events.filter((e) => e.title === "Photos put in the project").map((e) => [e.actor, e.text])).toEqual([["Orchestrator", `As the approved plan says: Foto toko.png to ${TO}.`]]);
    expect([parseTitle("Photos put in the project")?.key, known(`As the approved plan says: Foto toko.png to ${TO}.`)]).toEqual(["photosPlaced", true]);
    expect(events.some((e) => e.kind === "edit" && e.file === TO)).toBe(false); // the engine's work, not the agent's
    expect(events.some((e) => e.kind === "edit" && e.file === "src/farewell.ts")).toBe(true);
    await engine.decideG2(id, DIMAS, "approve", "Seen");
    expect((await engine.advance(id)).stage).toBe("merged");
    expect(await at(dir, "main", TO)).toEqual(FILES["Foto toko.png"]);
    expect(await at(dir, "main", "src/img/layar.png")).toBeNull();
  });
  test("stays through a rework: there already, so not said twice", async () => {
    const { dir, engine, saw } = await project("photo-rework", { planSummary: summary(PHOTOS), qa: [{ verdict: "FAIL" }, { verdict: "PASS" }], builds: [{}, { "src/more.ts": "export const more = 1;\n" }] });
    const id = (await engine.submit(RINA, FULL.title, FULL.text)).id;
    const r = await engine.advance(id);
    await engine.decideG1(id, RINA, "approve", "Fine.", r.baselineVersion!);
    const done = await engine.advance(id);
    expect([done.stage, done.reworks]).toEqual(["verified", 1]);
    expect(saw).toHaveLength(2);
    expect((await engine.since(id, {})).events.filter((e) => e.title === "Photos put in the project")).toHaveLength(1);
    expect(await at(dir, `aidlc/run-${id}`, TO)).toEqual(FILES["Foto toko.png"]);
  });
  test("in another part of the app: the approval says so and opens it, also when tasks.md forgot it", async () => {
    const { engine, dir } = await project("photo-area", { planSummary: summary([{ from: "Foto toko.png", to: "lib/toko.png" }]) },
      { builderPaths: ["src/", "lib/", "test/"], areas: [{ id: "core", name: "Greetings", paths: ["src/", "test/"] }, { id: "lib", name: "Library", paths: ["lib/"] }] });
    const id = (await engine.submit(RINA, FULL.title, FULL.text, { area: "core" })).id;
    const r = await engine.advance(id);
    expect(r.alsoAreas?.map((a) => a.name)).toEqual(["Library"]);
    await engine.decideG1(id, RINA, "approve", "Fine.", r.baselineVersion!);
    expect((await engine.advance(id)).stage).toBe("verified");
    expect(await at(dir, `aidlc/run-${id}`, "lib/toko.png")).toEqual(FILES["Foto toko.png"]);
  });
});

describe("a plan whose photos cannot be put in the project is refused before a person reads it", () => {
  test.each([
    ["not attached", [{ from: "lain.png", to: TO }], "The plan puts the photo lain.png in the project, but no attached picture has that name."],
    ["outside the code", [{ from: "Foto toko.png", to: "docs/toko.png" }], "The plan puts the photo Foto toko.png where the Software Engineer may not write: docs/toko.png."],
    ["in the locked tests", [{ from: "Foto toko.png", to: "test/acceptance/toko.png" }], "The plan puts the photo Foto toko.png where the Software Engineer may not write: test/acceptance/toko.png."],
    ["git ignores it", [{ from: "Foto toko.png", to: "src/local/toko.png" }], "The plan puts the photo Foto toko.png where git ignores it in this project: src/local/toko.png."],
    ["a list that cannot be read", [{ from: "Foto toko.png", to: "../toko.png" }], "The plan lists photos, but plan-summary.json is not in its format, so they cannot be copied."],
  ])("%s", async (name, photos, reason) => {
    const { dir, engine, saw } = await project(`photo-no-${name.replaceAll(" ", "-")}`, { planSummary: summary(photos) });
    const id = (await engine.submit(RINA, FULL.title, FULL.text)).id;
    const r = await engine.advance(id);
    expect([r.stage, r.planSummary ?? null]).toEqual(["parked", null]);
    expect(lines(r, "Gate failed").map((e) => e.text)).toEqual([reason]);
    expect(known(reason)).toBe(true);
    expect(await at(dir, `aidlc/run-${id}`, `.aidlc/runs/${id}/plan-summary.json`)).toBeNull();
    expect(saw).toEqual([]);
  });
  test("no photos: a short form that does not pass is none, as before", async () => {
    for (const [n, planSummary] of [["empty", summary([])], ["other", { build: "x", photos: [] }]] as const) {
      const { engine } = await project(`photo-none-${n}`, { planSummary });
      const r = await engine.advance((await engine.submit(RINA, FULL.title, FULL.text)).id);
      expect([r.stage, r.planSummary?.photos]).toEqual(["g1", undefined]);
    }
  });
});

describe("where a photo is written", () => {
  const RULES = { builderPaths: ["src/"], lockedPaths: [] };
  test("never through a link, nor over a folder", async () => {
    const dir = await freshProject("photo-link"), out = await freshProject("photo-link-out");
    attach(dir, 1);
    symlinkSync(out, path.join(dir, "src/linked"), "junction");
    mkdirSync(path.join(dir, "src/folder.png"));
    for (const to of ["src/linked/a.png", "src/folder.png", "src/greet.ts/a.png"]) {
      const photos = [{ from: "Foto toko.png", to }];
      expect(await photoProblem(dir, ".aidlc/runs/1/", photos, RULES)).toBe(`The plan puts the photo Foto toko.png at a place that is not a plain file of the project: ${to}.`);
      expect(() => placePhotos(dir, readPhotos(dir, ".aidlc/runs/1/", photos))).toThrow("was not copied");
    }
    expect(existsSync(path.join(out, "a.png"))).toBe(false);
  });
  test("over an older picture, and not again when it is the same", async () => {
    const dir = await freshProject("photo-replace"), photos = [{ from: "Foto toko.png", to: "src/old.png" }];
    attach(dir, 1);
    writeFileSync(path.join(dir, "src/old.png"), png(9));
    expect(await photoProblem(dir, ".aidlc/runs/1/", photos, RULES)).toBeNull();
    const read = readPhotos(dir, ".aidlc/runs/1/", photos);
    expect(placePhotos(dir, read)).toHaveLength(1);
    expect(readFileSync(path.join(dir, "src/old.png"))).toEqual(FILES["Foto toko.png"]);
    expect(placePhotos(dir, read)).toEqual([]);
  });
});

describe("what the agents are told", () => {
  const PATHS = { builderPaths: ["src/"], lockedPaths: ["test/acceptance/"] };
  const base = newRun({ id: 1, title: FULL.title, text: FULL.text, requester: "Rina", at: 1 });
  const planned = withPlanSummary(withBaseline(base, "v1"), { build: "A farewell.", criteria: ["AC-1"], notIncluded: [], fields: [], photos: PHOTOS });
  const input = (dir: string, run: RunState): AgentInput => ({ run, dir, runDir: ".aidlc/runs/1/", attempt: 1, findings: [], ci: null });
  test("the System Analyst how to name one, only with an attached picture; on a replan the approved ones", async () => {
    const dir = await freshProject("photo-prompt-plan");
    expect(taskPrompt("planner", input(dir, base), PATHS)).not.toContain("plan-summary.json gets one more key");
    attach(dir, 1);
    const p = taskPrompt("planner", input(dir, base), PATHS);
    expect(p).toContain("plan-summary.json gets one more key");
    expect(p).toContain('"from" is exactly one of: Foto toko.png; layar.png.');
    const again = taskPrompt("planner", input(dir, { ...planned, replanning: true }), PATHS);
    expect(again).toContain(`- ${TO} (the attached Foto toko.png)`);
    expect(again).not.toContain("gets one more key");
  });
  test("the Software Engineer which are there, and that the others are for reading; a light run where to go for one", async () => {
    const dir = await freshProject("photo-prompt-build");
    attach(dir, 1);
    const full = taskPrompt("builder", input(dir, planned), PATHS);
    expect(full).toContain("## Photos already in the project");
    expect(full).toContain(`- ${TO} (the attached Foto toko.png)`);
    expect(full).toContain("any other attached picture cannot become a file");
    expect(full).not.toContain("move the request to the full path");
    const light = taskPrompt("builder", input(dir, { ...base, triage: { path: "light", risk: "Medium", rule: "x" } }), PATHS);
    expect(light).toContain("## The attached pictures are for reading only");
    expect(light).toContain("a Product Owner can move the request to the full path");
    attach(dir, 1, { "Foto toko.png": png(1) });
    expect(taskPrompt("builder", input(dir, planned), PATHS)).not.toContain("any other attached picture");
  });
  test("QA that they came from the request, the plan check that the plan holds them; the reviewers nothing", async () => {
    const dir = await freshProject("photo-prompt-qa");
    attach(dir, 1);
    expect(taskPrompt("qa", input(dir, planned), PATHS)).toContain("## Photos the approved plan put in the project");
    expect(taskPrompt("qa", input(dir, base), PATHS)).not.toContain("## Photos");
    expect(taskPrompt("planCheck", input(dir, planned), PATHS)).toContain(`"to": "${TO}"`);
    for (const role of ["architect", "security", "designer"] as const) expect(taskPrompt(role, input(dir, planned), PATHS)).not.toContain("## Photos");
  });
});
