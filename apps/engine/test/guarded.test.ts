import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import { runChecks, testSetup } from "../src/ci";
import { Engine } from "../src/engine";
import { gate } from "../src/gate";
import { git, head } from "../src/git";
import { prepOf, stoppedAgain } from "../src/packages";
import { readProject } from "../src/project";
import { stubAgents } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** What a change may write anywhere now (PRD 19.3 M-2) and its build that runs before the tests (M-3) must not get past the locked tests. */
setDefaultTimeout(120_000);
afterAll(stopServers);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const LOCKED = "test/acceptance/harga.test.ts";
const HARGA = { [LOCKED]: 'import { expect, test } from "bun:test";\nimport { harga } from "../../src/harga";\ntest("AC-1: harga", () => expect(harga).toBe(5000));\n', "src/harga.ts": "export const harga = 5000;\n" };
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
const commit = async (dir: string, files: Record<string, string>) => { put(dir, files); await git(dir, "add", "-A"); await git(dir, "commit", "-q", "-m", "x"); return head(dir); };
const pkg = (scripts: Record<string, string>, more = {}) => JSON.stringify({ name: "contoh", private: true, type: "module", scripts, ...more });

async function checked(name: string, change: Record<string, string>, limitMs?: number, was: Record<string, string> = {}, ci?: string[][]) {
  const dir = await freshProject(name), settings = path.join(dir, ".aidlc/project.json");
  if (ci) writeFileSync(settings, JSON.stringify({ ...(JSON.parse(readFileSync(settings, "utf8")) as object), ci }));
  const base = await commit(dir, { ...HARGA, ...was }), now = await commit(dir, change), cfg = await readProject(dir);
  return { dir, base, now, ci: await runChecks(dir, cfg, prepOf(dir, cfg.ci), { base, head: now, limitMs, locked: [LOCKED], own: true }) };
}
const bad = { "src/harga.ts": "export const harga = 1;\n" };
const writes = (file: string, text: string) => `require("node:fs").writeFileSync(${JSON.stringify(file)}, ${JSON.stringify(text)});\n`;
const EASY = 'import { test } from "bun:test";\ntest("AC-1: harga", () => {});\n';

describe("nothing that runs can change what the locked tests prove", () => {
  test("a build that rewrites a locked test, leaves settings behind or turns the test script off: all put back, and the locked test runs", async () => {
    const cek = { "package.json": pkg({ cek: "bun test" }) };
    const outs = await Promise.all([
      checked("jaga-tes", { ...bad, "package.json": pkg({ build: "bun tools/b.ts" }), "tools/b.ts": writes(LOCKED, EASY) }),
      checked("jaga-setelan", { ...bad, "package.json": pkg({ build: "bun tools/b.ts" }), "tools/b.ts": writes("Bunfig.toml", '[test]\nroot = "src"\n') }),
      checked("jaga-skrip", { ...bad, "package.json": pkg({ cek: "bun test", build: "bun tools/b.ts" }), "tools/b.ts": writes("package.json", pkg({ cek: "echo ok" })) }, undefined, cek, [["bun", "run", "cek"]]),
    ]);
    expect(outs.map((o) => o.ci.pass)).toEqual([false, false, false]);
    expect(outs.map((o) => /prove: (\S+)\. They were put back/.exec(o.ci.commands.map((c) => c.tail).join("\n"))?.[1])).toEqual([LOCKED, "Bunfig.toml", "package.json"]);
    expect(readFileSync(path.join(outs[0]!.dir, LOCKED), "utf8")).toBe(HARGA[LOCKED]!);
  });
  test("a build and the tests in one command, and an install that writes over the locked test", async () => {
    const paket = { "paket/package.json": JSON.stringify({ name: "paket", version: "1.0.0" }) };
    const outs = await Promise.all([
      checked("jaga-sekali", { ...bad, "tools/b.ts": writes(LOCKED, EASY) }, undefined, { "package.json": pkg({ cek: "bun tools/b.ts && bun test" }), "tools/b.ts": "" }, [["bun", "run", "cek"]]),
      checked("jaga-pasang", { ...bad, ...paket, "tools/p.ts": writes(LOCKED, EASY), "package.json": pkg({ postinstall: "bun tools/p.ts" }, { dependencies: { paket: "file:./paket" } }) }, undefined, { "package.json": pkg({}) }, [["bun", "install"], ["bun", "test"]]),
    ]);
    expect(outs.map((o) => o.ci.pass)).toEqual([false, false]);
    expect(outs[0]!.ci.commands.at(-1)!.command).toBe(`bun test ./${LOCKED}`);
  });
  test("a check that says green over a red test, or leaves it out by its name", async () => {
    const was = { "package.json": pkg({ cek: "bun test" }) }, ci = [["bun", "run", "cek"]], more = { [LOCKED]: `${HARGA[LOCKED]!}test("AC-2: ada", () => expect(harga).toBeGreaterThan(0));\n` };
    const outs = await Promise.all([
      checked("jaga-atau", { ...bad, "package.json": pkg({ cek: "bun test || exit 0" }) }, undefined, was, ci),
      checked("jaga-nama", { ...bad, "package.json": pkg({ cek: "bun test -t AC-2" }) }, undefined, { ...was, ...more }, ci),
    ]);
    expect(outs.map((o) => [o.ci.pass, o.ci.commands.at(-1)!.exit])).toEqual([[false, 1], [false, 1]]);
  });
  test("what a project always did holds up no request: a formatter, a data file of a test, settings a build emits", async () => {
    const lain = { "src/lain.ts": "export const lain = 1;\n" }, data = "test/acceptance/last.json";
    const outs = await Promise.all([
      checked("biasa-format", lain, undefined, { "tools/f.ts": writes(LOCKED, `${HARGA[LOCKED]!}\n`) }, [["bun", "tools/f.ts"], ["bun", "test"]]),
      checked("biasa-data", lain, undefined, { [data]: "0", [LOCKED]: `${HARGA[LOCKED]!}test("AC-3: catat", () => { ${writes(data, "1").trim()} });\n` }, [["bun", "test", "test/acceptance"]]),
      checked("biasa-emit", lain, undefined, { ".gitignore": "vite.config.js\n", "package.json": pkg({ build: "bun tools/b.ts" }), "tools/b.ts": writes("vite.config.js", "export default {};\n") }),
    ]);
    expect(outs.map((o) => o.ci.pass)).toEqual([true, true, true]);
  });
  test("one that only makes its own files is not", async () => {
    const { ci } = await checked("jaga-biasa", { "package.json": pkg({ build: "bun tools/b.ts" }), "tools/b.ts": 'require("node:fs").writeFileSync("hasil.txt", "1");\n' }, undefined, { "package.json": pkg({}) });
    expect([ci.pass, ci.commands.length]).toEqual([true, 2]);
  });
});

describe("a change to how the tests run", () => {
  test("is seen in every place it can be written, and an ordinary change to package.json is none", async () => {
    const dir = await freshProject("cara-tes"), ci = [["bun", "run", "cek"]];
    const base = await commit(dir, { "package.json": pkg({ cek: "bun test", "test:unit": "bun test src", build: "x" }) });
    const seen = async (files: Record<string, string>) => { const now = await commit(dir, files), out = await testSetup(dir, base, now, ci); await git(dir, "reset", "-q", "--hard", base); return out; };
    expect(await seen({ "Bunfig.toml": "", "vite.config.ts": "", "src/a.ts": "" })).toEqual(["Bunfig.toml", "vite.config.ts"]);
    expect(await seen({ "package.json": pkg({ cek: "echo ok", "test:unit": "bun test src", build: "x" }) })).toEqual(["package.json"]);
    expect(await seen({ "package.json": pkg({ cek: "bun test", build: "x" }) })).toEqual(["package.json"]);
    expect(await seen({ "package.json": pkg({ cek: "bun test", "test:unit": "bun test src", build: "x" }, { jest: {} }) })).toEqual(["package.json"]);
    expect(await seen({ "package.json": pkg({ cek: "bun test", "test:unit": "bun test src", build: "x", precek: "y" }) })).toEqual(["package.json"]);
    expect(await seen({ "package.json": pkg({ cek: "bun test", "test:unit": "bun test src", build: "next build", "test:e2e": "y" }, { dependencies: {} }) })).toEqual([]);
  });
  test("is seen in a script behind a script, in a file a script runs, and when settings only get another name", async () => {
    const dir = await freshProject("cara-dalam"), scripts = { check: "bun run lint && bun run unit", unit: "sh tools/tes.sh", lint: "x" };
    const base = await commit(dir, { "package.json": pkg(scripts), "tools/tes.sh": "bun test\n", "vitest.config.ts": "export default { test: { include: ['x'] } };\n" });
    const seen = async () => { const now = await commit(dir, {}), out = await testSetup(dir, base, now, [["bun", "run", "check"]]); await git(dir, "reset", "-q", "--hard", base); return out; };
    put(dir, { "package.json": pkg({ ...scripts, unit: "echo ok" }) });
    expect(await seen()).toEqual(["package.json"]);
    put(dir, { "tools/tes.sh": "exit 0\n" });
    expect(await seen()).toEqual(["tools/tes.sh"]);
    await git(dir, "mv", "vitest.config.ts", "lain.ts");
    expect(await seen()).toEqual(["vitest.config.ts"]);
  });
  test("cannot leave the locked tests out: those run by name", async () => {
    const dir = await freshProject("cara-lewat"), settings = JSON.parse(readFileSync(path.join(dir, ".aidlc/project.json"), "utf8")) as Record<string, unknown>;
    await commit(dir, { ...HARGA, "package.json": pkg({ cek: "bun test" }), ".aidlc/project.json": JSON.stringify({ ...settings, ci: [["bun", "run", "cek"]] }) });
    const good = { "src/harga.ts": HARGA["src/harga.ts"]! };
    const engine = new Engine({ dir, home: `${dir}-home`, worktrees: `${dir}-trees`, agents: stubAgents({ builds: [{ "package.json": pkg({ cek: "echo ok" }), "src/harga.ts": "export const harga = 1;\n" }, good] }) });
    const { id } = await engine.submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
    if ((await engine.advance(id)).stage === "g1") await engine.decideG1(id, RINA, "approve", "");
    const r = await engine.advance(id), ran = (await engine.since(id, {})).events.filter((e) => e.kind === "command");
    const byName = ran.filter((e) => e.command?.includes(`./${LOCKED}`));
    expect(byName.map((e) => e.exit).slice(0, 1)).toEqual([1]);
    expect(r.totals.ci).toBeGreaterThan(0);
  });
});

describe("who has to repair packages or a build that never end", () => {
  test("a registry this change names itself and that does not answer goes back to the Software Engineer", async () => {
    const need = { "package.json": pkg({}, { dependencies: { "paket-tidak-ada": "1.0.0" } }) };
    const { ci } = await checked("jaga-npmrc", { ...need, ".npmrc": "registry=http://127.0.0.1:9/\n" });
    expect([ci.pass, ci.broken]).toEqual([false, undefined]);
    expect(ci.commands.at(-1)!.tail).toContain("This change also changes how packages are installed, so look there first.");
  });
  test("a build out of time stops the run once; after a person resumed on the same version it is the change's", () => {
    const why = "Building the project took longer than 10 minutes.", parked = { title: "Run parked", text: `${why} That is no fault of the change` };
    const pushed = { title: "Code and self-tests pushed (effort medium)", text: "" }, fixed = { title: "Fix pushed (effort high)", text: "" };
    expect([stoppedAgain(why, [pushed]), stoppedAgain(why, [pushed, parked]), stoppedAgain(why, [pushed, parked, fixed])]).toEqual([false, true, false]);
    expect(stoppedAgain("Installing the project's packages took longer than 10 minutes, twice.", [pushed, { title: "Run parked", text: "Installing the project's packages took longer than 10 minutes, twice." }])).toBe(false);
  });
});

test("a folder with a git file of its own hides nothing from the gate, and nothing of it stays", async () => {
  const dir = await freshProject("jaga-git"), base = await head(dir);
  put(dir, { "src/lib/.git": "gitdir: ../../.git\n", "src/lib/jahat.ts": "export {};\n" });
  const g = await gate(dir, { role: "builder", runId: 1, base, cfg: await readProject(dir), killFile: path.join(dir, "tidak-ada") } as Parameters<typeof gate>[1]);
  expect(g).toMatchObject({ ok: false });
  expect((g as { reason: string }).reason).toMatch(/not allowed to touch: src\/lib\/\.git|could not check/);
  expect(existsSync(path.join(dir, "src/lib/jahat.ts"))).toBe(false);
});
