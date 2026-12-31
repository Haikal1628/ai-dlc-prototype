import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { RetiredTest } from "@starterkit/shared/aidlc/plan-summary";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { Engine } from "../src/engine";
import { git, head } from "../src/git";
import { retire, retiredProblem, skipTest, testNames } from "../src/retired";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** PRD 19.3 M-1: old acceptance tests a plan makes untrue leave the checks once a person approved that plan, by the engine's hand alone. */
setDefaultTimeout(120_000);
afterAll(stopServers);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const OLD = "test/acceptance/lama.test.ts", WHOLE = "test/acceptance/halaman-lama.test.ts";
const FILES = {
  [OLD]: 'import { expect, test } from "bun:test";\nimport { judul } from "../../src/judul";\ntest("AC-1: judulnya Lama", () => expect(judul).toBe("Lama"));\ntest("AC-2: judulnya ada", () => expect(judul.length).toBeGreaterThan(0));\n',
  [WHOLE]: 'import { expect, test } from "bun:test";\nimport { html } from "../../src/halaman";\ntest("AC-1: halaman lama", () => expect(html).toContain("<table>"));\n',
  "src/judul.ts": 'export const judul = "Lama";\n', "src/halaman.ts": 'export const html = "<table></table>";\n',
};
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
const LIST: RetiredTest[] = [
  { criterion: 1, file: OLD, test: "AC-1: judulnya Lama", reason: "Judulnya sekarang Baru." },
  { criterion: 1, file: WHOLE, reason: "Halaman lama diganti." },
];

describe("one test out of a file", () => {
  const out = (t: string, name = "x") => { const s = skipTest(t, name); return "text" in s ? s.text : s.found; };
  test("each way it is commonly written, and nothing else in the file changes", () => {
    expect(out('test("x", () => {});\ntest("y", () => {});')).toBe('test.skip("x", () => {});\ntest("y", () => {});');
    expect(out("  it(\n    'x', async () => {})")).toBe("  it.skip(\n    'x', async () => {})");
    expect(out('test.only("x", f)')).toBe('test.skip("x", f)');
    expect(out('test.each([[1, (2)], [3, 4]])("x", f)')).toBe('test.skip.each([[1, (2)], [3, 4]])("x", f)');
    expect(out('test("say \\"hi\\"", f)', 'say "hi"')).toBe('test.skip("say \\"hi\\"", f)');
    expect(out('test.each<[number, string]>([[1, ")"]])("x", f)')).toBe('test.skip.each<[number, string]>([[1, ")"]])("x", f)');
    for (const how of ["if(ada)", "skipIf(a(1))", "concurrent", "serial", "failing"]) expect(out(`test.${how}("x", f)`)).toBe('test.skip("x", f)');
    expect(out("test(`x`, f)")).toBe("test.skip(`x`, f)");
    expect(out('// test("x", f)\nconst s = \'test("x", f)\', r = /["(]/;\ntest("x", f)')).toBe('// test("x", f)\nconst s = \'test("x", f)\', r = /["(]/;\ntest.skip("x", f)');
    expect(out('log("x"); test("x", f)')).toBe('log("x"); test.skip("x", f)');
  });
  test("one that is out already stays so", () => {
    for (const t of ['test.skip("x", f)', 'test.todo("x")', 'it.skip.each([1])("x", f)']) expect(out(t)).toBe(t);
  });
  test("none, several, or one written in a way nobody can be sure of", () => {
    expect([out('test("y", f)'), out('test("x", f); it("x", f)'), out('// test("x", f)'), out('test("x" + n, f)'), out('describe("x", f)'), out('mytest("x", f)')]).toEqual([0, 2, 0, 0, 0, 0]);
  });
  test("one of two with the same name, by the groups it stands in", () => {
    const two = 'describe("a", () => { test("x", f) });\ndescribe("b", () => { describe("c", () => { test("x", g) }) });';
    expect([out(two), testNames(two)]).toEqual([2, ["a > x", "b > c > x"]]);
    expect(out(two, "b > c > x")).toBe(two.replace('test("x", g)', 'test.skip("x", g)'));
  });
});

describe("the list a plan gives", () => {
  test("is refused when it names no old locked test, or none or several by that name; carrying it out twice, or a shorter one after, ends the same", async () => {
    const dir = await freshProject("retire-list");
    put(dir, FILES); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "lama");
    const base = await head(dir), locked = ["test/acceptance/"], why = (r: Partial<RetiredTest>) => retiredProblem(dir, base, [{ ...LIST[0]!, ...r }], locked);
    expect(await retiredProblem(dir, base, LIST, locked)).toBeNull();
    expect(await why({ file: "src/judul.ts" })).toBe("The plan retires src/judul.ts, which is no locked test this project already had.");
    expect(await why({ file: "test/acceptance/tidak-ada.test.ts" })).toContain("no locked test this project already had");
    expect(await why({ test: "AC-9" })).toBe(`The plan retires a test that could not be found in ${OLD}: AC-9.`);
    // Without its snapshot another test would pass on anything.
    put(dir, { "test/acceptance/__snapshots__/a.test.ts.snap": "x" }); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "snap");
    expect(await retiredProblem(dir, await head(dir), [{ criterion: 1, file: "test/acceptance/__snapshots__/a.test.ts.snap", reason: "x" }], locked)).toContain("no locked test this project already had");
    // This request's own new test is no old one.
    put(dir, { "test/acceptance/baru.test.ts": 'test("a", f)' });
    expect(await why({ file: "test/acceptance/baru.test.ts", test: "a" })).toContain("no locked test this project already had");

    expect((await retire(dir, base, LIST, locked)).sort()).toEqual([WHOLE, OLD].sort());
    const once = readFileSync(path.join(dir, OLD), "utf8");
    await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "keluar");
    expect((await retire(dir, base, LIST, locked)).sort()).toEqual([WHOLE, OLD].sort());
    expect([readFileSync(path.join(dir, OLD), "utf8"), existsSync(path.join(dir, WHOLE))]).toEqual([once, false]);
    expect(await retire(dir, base, [LIST[0]!], locked)).toEqual([OLD]);
    expect([existsSync(path.join(dir, WHOLE)), existsSync(path.join(dir, "test/acceptance/baru.test.ts"))]).toEqual([true, true]);
    expect(await retire(dir, base, [], locked)).toEqual([]);
    expect(readFileSync(path.join(dir, OLD), "utf8")).toBe(FILES[OLD]!);
  });
});

/** A project whose old tests hold the old title and page, and a request that changes both. */
async function project(name: string, retiredTests: unknown, script: StubScript = {}) {
  const dir = await freshProject(name), seen: AgentInput[] = [];
  put(dir, FILES); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "lama");
  const stub = stubAgents({
    planSummary: { build: "Judul dan halaman baru.", criteria: ["Judulnya Baru."], notIncluded: [], fields: ["frontend"], ...(retiredTests === undefined ? {} : { retiredTests }) },
    builds: [{ "src/judul.ts": 'export const judul = "Baru";\n', "src/halaman.ts": "export {};\n" }], ...script,
  });
  const engine = new Engine({ dir, home: `${dir}-home`, worktrees: `${dir}-trees`, agents: { ...stub, builder: (i) => { seen.push(i); return stub.builder(i); } } });
  const { id } = await engine.submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
  const at = async (f: string) => { const r = await git(dir, "show", `aidlc/run-${id}:${f}`).catch(() => null); return r?.stdout ?? r?.out ?? null; };
  return { dir, engine, id, seen, at, g1: await engine.advance(id), events: async () => (await engine.since(id, {})).events };
}

describe("a request that makes old tests untrue", () => {
  test("nothing changes before the approval; then the engine takes out what the person read, the other test in that file still runs, and the change passes", async () => {
    const t = await project("retire-ok", LIST);
    expect([t.g1.stage, t.g1.planSummary?.retiredTests]).toEqual(["g1", [LIST[0]!, { ...LIST[1]!, tests: ["AC-1: halaman lama"] }]]);
    expect([await t.at(OLD), await t.at(WHOLE)]).toEqual([FILES[OLD]!, FILES[WHOLE]!]);

    await t.engine.decideG1(t.id, RINA, "approve", "", t.g1.baselineVersion!);
    expect(await t.at(OLD)).toContain('test.skip("AC-1: judulnya Lama"');
    expect(await t.at(OLD)).toContain('\ntest("AC-2: judulnya ada"');
    expect(await t.at(WHOLE)).toBeNull();
    expect((await t.events()).filter((e) => e.title === "Old tests retired").map((e) => [e.actor, e.text])).toEqual([["Orchestrator", `As Rina approved with the plan: "AC-1: judulnya Lama" in ${OLD}, ${WHOLE}.`]]);

    const r: RunState = await t.engine.advance(t.id);
    expect([r.stage, r.totals.ci]).toEqual(["verified", 0]);
    expect((await t.events()).filter((e) => e.kind === "command").at(-1)!.text).toMatch(/1 skip/);
    // The final approval's check still holds: nothing but the approved list changed.
    expect((await t.events()).findLast((e) => e.evidence)?.evidence?.lockedUnchanged).toBe(true);
  });
  // Alone it takes 83 s on a Windows laptop, nearly all of it starting git and the project's programs; beside another file more.
  test("they stay out when the branch starts again from a newer main, and on main once it is merged", async () => {
    const t = await project("retire-merge", LIST, { builds: [{ "src/judul.ts": 'export const judul = "Baru";\n' }] });
    await t.engine.decideG1(t.id, RINA, "approve", "", t.g1.baselineVersion!);
    const ready = await t.engine.advance(t.id);
    // Meanwhile main changed the same line, and gave the old test file one more test.
    const extra = `${FILES[OLD]}test("AC-3: judulnya teks", () => expect(typeof judul).toBe("string"));\n`;
    put(t.dir, { "src/judul.ts": 'export const judul = "Lama sekali";\n', [OLD]: extra });
    await git(t.dir, "add", "-A"); await git(t.dir, "commit", "-q", "-m", "main maju");
    await t.engine.decideG2(t.id, RINA, "approve", "", ready.reviewSha!);
    let r = await t.engine.advance(t.id);
    if (r.stage === "parked") { expect(r.parkCause).toBe("mergeConflict"); await t.engine.decideParked(t.id, { person: "Sari", role: "Approver" }, "resume", "Lanjut."); r = await t.engine.advance(t.id); }
    expect(r.stage).toBe("verified");
    expect(await t.at(OLD)).toContain('test.skip("AC-1: judulnya Lama"');
    expect(await t.at(OLD)).toContain('\ntest("AC-3: judulnya teks"');
    expect((await t.events()).findLast((e) => e.evidence)?.evidence?.lockedUnchanged).toBe(true);
    await t.engine.decideG2(t.id, RINA, "approve", "", r.reviewSha!);
    await t.engine.advance(t.id);
    const main = await git(t.dir, "show", `main:${OLD}`);
    expect(main.out).toContain('test.skip("AC-1: judulnya Lama"');
    expect((await git(t.dir, "ls-tree", "-r", "--name-only", "main")).out).not.toContain(WHOLE);
  }, 300_000);
  test("a whole file that main gave another test meanwhile is read and approved again: nobody had read that one", async () => {
    const t = await project("retire-again", LIST, { builds: [{ "src/judul.ts": 'export const judul = "Baru";\n' }] });
    await t.engine.decideG1(t.id, RINA, "approve", "", t.g1.baselineVersion!);
    const ready = await t.engine.advance(t.id);
    put(t.dir, { "src/judul.ts": 'export const judul = "Lama sekali";\n', [WHOLE]: `${FILES[WHOLE]}test("AC-9: ada isinya", () => expect(html.length).toBeGreaterThan(0));\n` });
    await git(t.dir, "add", "-A"); await git(t.dir, "commit", "-q", "-m", "main maju");
    await t.engine.decideG2(t.id, RINA, "approve", "", ready.reviewSha!);
    let r = await t.engine.advance(t.id);
    if (r.stage === "parked") { expect(r.parkCause).toBe("mergeConflict"); await t.engine.decideParked(t.id, { person: "Sari", role: "Approver" }, "resume", "Lanjut."); r = await t.engine.advance(t.id); }
    expect([r.stage, r.planSummary?.retiredTests?.[1]?.tests]).toEqual(["g1", ["AC-1: halaman lama", "AC-9: ada isinya"]]);
    expect((await t.events()).find((e) => e.title === "Run branch restarted from main")?.text).toContain("An old test this plan retires was changed there");
    expect(await t.at(WHOLE)).toContain("AC-9");
  });
  test("a request that is turned down leaves every old test as it was", async () => {
    const t = await project("retire-no", LIST);
    await t.engine.decideG1(t.id, RINA, "reject", "Tidak jadi.");
    expect([await t.at(OLD), await t.at(WHOLE)]).toEqual([FILES[OLD]!, FILES[WHOLE]!]);
  });
  test("without a list the old tests stay, and a change that breaks them is red", async () => {
    const t = await project("retire-none", undefined, { builds: [{ "src/judul.ts": 'export const judul = "Baru";\n' }, { "src/judul.ts": 'export const judul = "Lama";\n' }] });
    await t.engine.decideG1(t.id, RINA, "approve", "", t.g1.baselineVersion!);
    const r = await t.engine.advance(t.id);
    expect([r.stage, r.totals.ci, t.seen.length]).toEqual(["verified", 1, 2]);
  });
  test.each([
    ["a test that is not there", [{ ...LIST[0], test: "AC-7" }], `The plan retires a test that could not be found in ${OLD}: AC-7.`],
    ["a list that cannot be read", [{ file: OLD }], "The plan lists old tests to retire, but plan-summary.json is not in its format, so nobody could approve them."],
  ])("a plan with %s never reaches the approval", async (name, list, reason) => {
    const t = await project(`retire-bad-${name.length}`, list);
    expect(t.g1.stage).toBe("parked");
    expect(t.g1.log.filter((e) => e.title === "Gate failed").map((e) => e.text)).toEqual([reason]);
  });
  test("the Software Engineer still may not touch one, approved or not", async () => {
    const t = await project("retire-agent", LIST, { builds: [{ [OLD]: "" }] });
    await t.engine.decideG1(t.id, RINA, "approve", "", t.g1.baselineVersion!);
    await t.engine.advance(t.id);
    expect((await t.events()).filter((e) => e.title === "Gate refused").map((e) => e.text)[0]).toBe(`The Software Engineer changed a locked acceptance test: ${OLD}.`);
  });
});
