import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { testSetup } from "../src/ci";
import { Engine } from "../src/engine";
import { git, head, lineCounts } from "../src/git";
import { stoppedAgain } from "../src/packages";
import { retiredProblem, spelledOut } from "../src/retired";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** What was broken before a change is no fault of it; what the change broke is, whatever its own packages and build left behind (PRD 19.3). */
setDefaultTimeout(120_000);
afterAll(stopServers);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
const commit = async (dir: string, files: Record<string, string>) => { put(dir, files); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "--allow-empty", "-m", "x"); return head(dir); };
const pkg = (scripts: Record<string, string>, more = {}) => JSON.stringify({ name: "contoh", private: true, type: "module", scripts, ...more });
const ACC = "test/acceptance/lama.test.ts", IGNORE = { ".gitignore": "node_modules/\ndist/\ngen/\n" };
/** The check of a project made from an empty repository: the engine adds the tests nobody ran, and only those can have been broken before. */
const STARTER = { ci: [["git", "diff", "--check"]] };
/** A build that copies the price to a folder git ignores, and a test over what was built. */
const COPY = 'const fs = require("node:fs");\nfs.mkdirSync("dist", { recursive: true });\nfs.copyFileSync("src/a.js", "dist/a.js");\n';
const overDist = (name: string) => `import { expect, test } from "bun:test";\ntest("${name}", async () => { const { harga } = await import("../../dist/a.js"); expect(harga).toBe(5000); });\n`;
const PRICE = { ...IGNORE, "tools/b.ts": COPY, "src/a.js": "export const harga = 5000;\n" }, WRONG = { "src/a.js": "export const harga = 1;\n" };

async function run(name: string, was: Record<string, string>, change: Record<string, string>, o: { ci?: string[][]; script?: StubScript } = {}) {
  const dir = await freshProject(`salah-${name}`), file = path.join(dir, ".aidlc/project.json"), qa: AgentInput[] = [];
  if (o.ci) writeFileSync(file, JSON.stringify({ ...(JSON.parse(readFileSync(file, "utf8")) as object), ci: o.ci }));
  await commit(dir, was);
  const stub = stubAgents({ builds: [change], ...o.script });
  const engine = new Engine({ dir, home: `${dir}-home`, worktrees: `${dir}-trees`, agents: { ...stub, qa: (i) => { qa.push(i); return stub.qa(i); } } });
  const { id } = await engine.submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
  const g1 = await engine.advance(id);
  if (g1.stage === "g1") await engine.decideG1(id, RINA, "approve", "", g1.baselineVersion!);
  const r = await engine.advance(id), ran = (await engine.since(id, {})).events.filter((e) => e.kind === "command");
  return { dir, engine, id, r, ran, qa };
}

describe("a change is not excused for what only its own packages or build broke", () => {
  test("a test over what the build made", async () => {
    const t = await run("hasil", { ...PRICE, "package.json": pkg({ build: "bun tools/b.ts" }), "test/unit/a.test.ts": overDist("harga 5000") }, WRONG, STARTER);
    expect(t.r.totals.ci).toBeGreaterThan(0);
    expect(t.ran.map((e) => e.text).join("\n")).not.toContain("Failed before this change too");
  });
  test("a locked test over it, left out of the project's own check by the change", async () => {
    const t = await run("kunci", { ...PRICE, "package.json": pkg({ build: "bun tools/b.ts", cek: "bun test" }), [ACC]: overDist("AC-1: harga 5000") },
      { ...WRONG, "package.json": pkg({ build: "bun tools/b.ts", cek: "bun test src" }), "src/k.test.ts": 'import { test } from "bun:test";\ntest("k", () => {});\n' }, { ci: [["bun", "run", "cek"]] });
    expect(t.r.totals.ci).toBeGreaterThan(0);
  });
  test("a test that another version of a package breaks", async () => {
    const paket = (v: number, harga: number) => ({ [`v${v}/package.json`]: JSON.stringify({ name: "paket", version: `${v}.0.0`, main: "i.js" }), [`v${v}/i.js`]: `module.exports = ${harga};\n` });
    const t = await run("paket", { ...IGNORE, ...paket(1, 5000), ...paket(2, 1), "package.json": pkg({}, { dependencies: { paket: "file:./v1" } }), "test/unit/a.test.ts": `import { expect, test } from "bun:test";\nimport harga from ${JSON.stringify("paket")};\ntest("harga 5000", () => expect(harga).toBe(5000));\n` },
      { "package.json": pkg({}, { dependencies: { paket: "file:./v2" } }) }, STARTER);
    expect(t.r.totals.ci).toBeGreaterThan(0);
  });
  test("a build that trips over what the change's own build left", async () => {
    const gen = 'const fs = require("node:fs");\nfs.mkdirSync("gen", { recursive: true });\nfor (const f of fs.readdirSync("pages")) fs.copyFileSync(`pages/${f}`, `gen/${f}`);\nif (fs.readdirSync("gen").some((f) => fs.readFileSync(`gen/${f}`, "utf8").includes("rusak"))) process.exit(1);\n';
    const t = await run("gen", { ...IGNORE, "tools/b.ts": gen, "pages/a.txt": "ok", "package.json": pkg({ build: "bun tools/b.ts" }) }, { "pages/baru.txt": "rusak" });
    expect(t.r.totals.ci).toBeGreaterThan(0);
  });
  test.each([["with a build", "bun tools/b.ts"], ["with a build that was broken too", "exit 1"]])("what main already had broken is still no fault of it, %s", async (name, build) => {
    const t = await run(`lama-${name.length}`, { ...PRICE, "test/unit/a.test.ts": overDist("harga 5000"), "src/a.js": "export const harga = 7;\n", "package.json": pkg({ build }) }, { "src/lain.ts": "export const lain = 1;\n" }, STARTER);
    expect(t.ran.map((e) => e.text).join("\n")).toContain("Failed before this change too, so no fault of it: test/unit/a.test.ts: harga 5000");
    expect([t.r.stage, t.r.totals.ci]).toEqual(["verified", 0]);
  });
});

describe("what decides how the tests run", () => {
  test("is seen under its other names, in what settings load, and in a package of its own", async () => {
    const dir = await freshProject("salah-setelan");
    const base = await commit(dir, {
      "package.json": pkg({ cek: "vitest --config=vitest.unit.ts && make test", alat: "x" }), "bunfig.toml": '[test]\npreload = ["./tools/siap.ts"]\n', "tools/siap.ts": 'import "./dalam";\n', "tools/dalam.ts": "",
      "tools/cek.ts": 'import { a } from "./alat";\nimport "../src/a";\n', "tools/alat.ts": "export const a = 1;\n", "src/a.ts": "", "packages/web/package.json": pkg({ test: "bun test", dev: "x" }), Makefile: "", "vitest.unit.ts": "",
    });
    const seen = async (files: Record<string, string>) => { const now = await commit(dir, files), out = await testSetup(dir, base, now, [["bun", "run", "cek"], ["bun", "tools/cek.ts"]], ["src/"]); await git(dir, "reset", "-q", "--hard", base); return out; };
    for (const f of ["Makefile", "vitest.unit.ts", "ava.config.js", "pytest.ini", "turbo.json", "tools/siap.ts", "tools/dalam.ts", "tools/cek.ts", "tools/alat.ts"]) expect(await seen({ [f]: "// x\n" })).toEqual([f]);
    expect(await seen({ "packages/web/package.json": pkg({ test: "echo ok", dev: "x" }) })).toEqual(["packages/web/package.json"]);
    // The app's own code and an ordinary script are none.
    expect(await seen({ "src/a.ts": "// x\n", "packages/web/package.json": pkg({ test: "bun test", dev: "y" }) })).toEqual([]);
  });
  test("a locked test without an import runs by name too, with what the project's own script sets", async () => {
    const was = { "src/a.ts": "export const harga = 5000;\n", [ACC]: 'const { harga } = await import("../../src/a");\ntest("AC-1: harga", () => { expect(harga).toBe(5000); expect(process.env.MODE).toBe("uji"); });\n', "package.json": pkg({ cek: "MODE=uji bun test" }) };
    const ci = [["bun", "run", "cek"]], left = { "src/k.test.ts": 'import { test } from "bun:test";\ntest("k", () => {});\n', "package.json": pkg({ cek: "MODE=uji bun test src" }) };
    const bad = await run("tanpa-impor", was, { ...left, "src/a.ts": "export const harga = 1;\n" }, { ci });
    expect(bad.r.totals.ci).toBeGreaterThan(0);
    const good = await run("mode", was, { "bunfig.toml": "[test]\ncoverage = false\n" }, { ci });
    expect([good.r.stage, good.r.totals.ci]).toEqual(["verified", 0]);
    expect(good.ran.at(-1)!.text + good.ran.map((e) => e.text).join("")).toContain("The locked tests ran once more by name, because this change also changes how the tests are run (bunfig.toml).");
  });
});

describe("nothing a change writes hides it", () => {
  test("not from QA, nor from the count of its lines", async () => {
    const t = await run("atribut", {}, { ".gitattributes": "*.ts -diff\n", "src/lain.ts": "export const lain = 1;\n" });
    expect(t.qa[0]!.diff).toContain("+export const lain = 1;");
    const base = (await git(t.dir, "rev-parse", "main")).out.trim(), wd = `${t.dir}-trees/run-${t.id}`;
    expect((await lineCounts(wd, base, "HEAD")).find((x) => x.path === "src/lain.ts")).toEqual({ path: "src/lain.ts", added: 1, removed: 0 });
  });
  test("a .gitignore that leaves out the run's documents or the test folder: git holds them all the same", async () => {
    const t = await run("abaikan", { ".gitignore": ".aidlc/\ntest/acceptance/\n" }, { "src/lain.ts": "export const lain = 1;\n" });
    const files = (await git(t.dir, "ls-tree", "-r", "--name-only", `aidlc/run-${t.id}`)).out;
    expect(t.r.stage).toBe("verified");
    expect(files).toContain(`.aidlc/runs/${t.id}/plan.md`);
    expect(files.split("\n").filter((f) => f.startsWith("test/acceptance/")).length).toBeGreaterThan(1);
  });
});

test("packages that did not come stop a run once; the second time a change with another list of them has to answer for it", () => {
  const why = "The project's packages could not be downloaded, twice: this computer did not reach the package registry.";
  const log = [{ title: "Code and self-tests pushed (effort medium)", text: "" }, { title: "Run parked", text: `${why} That is no fault of the change` }];
  expect([stoppedAgain(why, log.slice(0, 1), true), stoppedAgain(why, log, true), stoppedAgain(why, log, false)]).toEqual([false, true, false]);
});

describe("old tests a plan retires", () => {
  const list = [{ criterion: 1, file: ACC, reason: "x" }], names = 'test("satu", f);\ntest(`harga ${x}`, f);\ntest(c.name, f);\nit("tiga" + n, f);\ntest.skip("empat", f);\n';
  test("one whose name nobody can read is counted, and a file the project's check needs stays", async () => {
    const dir = await freshProject("salah-pensiun"), base = await commit(dir, { [ACC]: names, "test/acceptance/lain.test.ts": 'test("a", f);\n' });
    expect(await spelledOut(dir, base, list)).toEqual([{ ...list[0]!, tests: ["satu"], more: 3 }]);
    const why = (ci: string[][]) => retiredProblem(dir, base, list, ["test/acceptance/"], ci);
    expect(await why([["bun", "test", `./${ACC}`]])).toContain("names with nothing left beside it");
    expect([await why([["bun", "test"]]), await why([["bun", "test", `./${ACC}`, "./test/acceptance/lain.test.ts"]])]).toEqual([null, null]);
  });
  test("one that main changed meanwhile, beside a change that fits: a person decides, and reads the plan again", async () => {
    const old = (says: string) => `import { expect, test } from "bun:test";\nimport { judul } from "../../src/judul";\ntest("AC-1: judul", () => expect(judul).${says});\n`;
    const t = await run("pensiun-maju", { [ACC]: old('toBe("Lama")'), "src/judul.ts": 'export const judul = "Lama";\n' }, { "src/judul.ts": 'export const judul = "Baru";\n' },
      { script: { planSummary: { build: "x", criteria: ["Judulnya Baru."], notIncluded: [], fields: ["frontend"], retiredTests: [{ criterion: 1, file: ACC, test: "AC-1: judul", reason: "Diganti." }] } } });
    expect(t.r.stage).toBe("verified");
    await commit(t.dir, { [ACC]: old('toContain("Lam")') });
    await t.engine.decideG2(t.id, RINA, "approve", "", t.r.reviewSha!);
    let r = await t.engine.advance(t.id);
    expect([r.stage, r.parkCause]).toEqual(["parked", "mergeConflict"]);
    await t.engine.decideParked(t.id, { person: "Sari", role: "Approver" }, "resume", "Lanjut.");
    r = await t.engine.advance(t.id);
    expect(r.stage).toBe("g1");
  });
});
