import { expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { provenBy } from "../src/ci";
import { git, head } from "../src/git";
import { freshProject } from "./helpers";

// PRD 19.9, K-5: a test proves a fix only when it fails on the code before it, as the project runs it and with nothing of the change there.
setDefaultTimeout(120_000);
const ME = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
const put = async (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
  await git(dir, "add", "-A"); await git(dir, ...ME, "commit", "-qm", "change");
  return head(dir);
};
/** A line of a sample file, put together here: this file itself brings in nothing of the kind. */
const need = (what: string, from: string) => `${["import {", what, "} from", JSON.stringify(from)].join(" ")};\n`;
const asks = (from: string, says: string) => `${need("expect, test", "bun:test")}${need("a", from)}\ntest("${says}", () => { expect(a()).toBe(2); });\n`;
const CI = [["bun", "test"]];

test("one that fails there proves; one that cannot load there proves nothing, alone or beside it", async () => {
  const dir = await freshProject("proven-load"), base = await put(dir, { "src/a.ts": "export const a = () => 1;\n" });
  const at = await put(dir, { "src/a.ts": "export const a = () => 2;\n", "src/fresh.ts": "export const a = () => 2;\n", "test/a.test.ts": asks("../src/a", "gives two"), "test/fresh.test.ts": asks("../src/fresh", "also two") });
  expect(await provenBy(dir, base, at, ["test/a.test.ts", "test/fresh.test.ts"], { ci: CI, own: true })).toEqual(["test/a.test.ts: gives two"]);
  expect(await provenBy(dir, base, at, ["test/fresh.test.ts"], { ci: CI, own: true })).toBeNull();
  const same = await put(dir, { "test/same.test.ts": 'import { expect, test } from "bun:test";\n\ntest("always", () => { expect(1).toBe(1); });\n' });
  expect(await provenBy(dir, base, same, ["test/same.test.ts"], { ci: CI, own: true })).toEqual([]);
  // The run's folder is never touched for it.
  expect([await head(dir), (await git(dir, "status", "--porcelain")).out]).toEqual([same, ""]);
});

test("with the packages and the build of the old version, not of the change", async () => {
  const dir = await freshProject("proven-old"), pkg = (v: string) => JSON.stringify({ name: "x", private: true, type: "module", scripts: { build: "bun build.ts" }, dependencies: { teh: `file:./lib/teh-${v}` } });
  const lib = (v: string) => ({ [`lib/teh-${v}/package.json`]: JSON.stringify({ name: "teh", version: `${v}.0.0`, type: "module", main: "index.js" }), [`lib/teh-${v}/index.js`]: `export const a = () => ${v};\n` });
  const base = await put(dir, { ...lib("1"), "package.json": pkg("1"), ".gitignore": "node_modules\ndist\n", "build.ts": 'await Bun.write("dist/a.js", "export const a = () => 1;\\n");\n' });
  const at = await put(dir, { ...lib("2"), "package.json": pkg("2"), "build.ts": 'await Bun.write("dist/a.js", "export const a = () => 2;\\n");\n', "test/lib.test.ts": asks("teh", "the library"), "test/built.test.ts": asks("../dist/a.js", "the build") });
  const run = (...c: string[]) => expect(Bun.spawnSync([process.execPath, ...c], { cwd: dir, windowsHide: true }).exitCode).toBe(0);
  run("install"); run("run", "build");
  expect((await provenBy(dir, base, at, ["test/lib.test.ts", "test/built.test.ts"], { ci: CI, own: true }))?.sort()).toEqual(["test/built.test.ts: the build", "test/lib.test.ts: the library"]);
});

test("with the project's own flags, also when its check is a script", async () => {
  const dir = await freshProject("proven-flags"), base = await put(dir, { "package.json": JSON.stringify({ name: "x", private: true, type: "module", scripts: { test: "bun test --preload ./setup.ts" } }), "setup.ts": "(globalThis as { word?: string }).word = \"ready\";\n", "src/a.ts": "export const a = () => 1;\n" });
  const needs = (n: number) => `import { expect, test } from "bun:test";\nimport { a } from "../src/a";\n\ntest("set up", () => { expect((globalThis as { word?: string }).word).toBe("ready"); });\ntest("gives two", () => { expect(a()).toBe(${n}); });\n`;
  const at = await put(dir, { "src/a.ts": "export const a = () => 2;\n", "test/a.test.ts": needs(2) });
  for (const ci of [[["bun", "test", "--preload", "./setup.ts"]], [["bun", "run", "test"]]]) expect(await provenBy(dir, base, at, ["test/a.test.ts"], { ci, own: true })).toEqual(["test/a.test.ts: gives two"]);
});

test("a test of another tool says nothing here", async () => {
  const dir = await freshProject("proven-other"), base = await head(dir), at = await put(dir, { "test/v.test.ts": `${need("expect, test", "vitest")}\ntest("v", () => { expect(1).toBe(2); });\n` });
  expect(await provenBy(dir, base, at, ["test/v.test.ts"], { ci: [["bunx", "vitest", "run"]], own: true })).toBeNull();
});
