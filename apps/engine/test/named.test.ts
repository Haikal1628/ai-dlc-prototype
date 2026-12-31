import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { byName, ciPlan, failedTests, leftOut, sawRun } from "../src/ci";
import { gate } from "../src/gate";
import { git } from "../src/git";
import { packagesChanged, stoppedBefore, withPrep } from "../src/packages";
import { A, B, checked, PRICE, pkg, STARTER, T, TEST, VITEST, WRONG } from "./checked";

/** What the checks let through and what they hold up, on small projects of their own (fourth blind review of PRD 19.3). */
setDefaultTimeout(120_000);
describe("a change's own fault does not pass", () => {
  test("behind an old test that was broken before: the locked tests still run by name", async () => {
    const r = await checked({ ...PRICE, ...pkg({ cek: "bun test src test/acceptance" }), "src/u.test.ts": `${T}test("u", () => {});\n`, "lib/old.test.ts": `${T}test("lama", () => expect(1).toBe(2));\n` }, { ...WRONG, ...pkg({ cek: "bun test src" }) }, [["bun", "run", "cek"]], [A]);
    expect(r.pass).toBe(false);
    expect(r.said).toContain("Failed before this change too");
    expect(r.said).toContain("(fail) AC-1");
  });
  test("with one of two locked tests left out by a setting", async () => {
    const r = await checked({ ...PRICE, ...pkg({ test: "bun test" }), [B]: `${T}test("AC-2", () => {});\n` }, { ...WRONG, "bunfig.toml": '[test]\npathIgnorePatterns = ["**/a.test.ts"]\n' }, TEST, [A, B]);
    expect(r.pass).toBe(false);
    expect(r.said).toContain(`These locked tests did not run, or not all of them, also when asked for by name: ${A}.`);
  });
  test("in a build that failed before for another reason", async () => {
    const was = { ...pkg({ build: "bun b.js" }), "src/a.js": "export const a = 1;\n", "b.js": 'import { a } from "./src/a.js"; if (!process.env.KEY) { console.error("KEY missing"); process.exit(1); } console.log(a);', [A]: `${T}test("AC-1", () => {});\n` };
    const bad = await checked(was, { "src/a.js": "export const a = ;\n" }, STARTER, [A]);
    expect(bad.pass).toBe(false);
    expect(bad.said).toContain("This build failed before this change too, but not in this way. New in it:");
    const same = await checked(was, { "src/a.js": "\n\nexport const a = 2;\n" }, STARTER, [A]);
    expect(same.pass).toBe(true);
    expect(same.said).toContain("The build failed before this change too, in the same way");
  });
  test("in a locked test of vitest that the change leaves out: the project's own vitest runs it by name", async () => {
    // A stand-in with the one thing that matters here: files its settings leave out are not run.
    const cli = 'const fs = require("node:fs"), want = process.argv.slice(2).filter((a) => a.endsWith(".ts")).map((a) => a.replace("./", ""));\nconst left = fs.readFileSync("vitest.config.ts", "utf8").includes("exclude"), all = ["src/u.test.ts", "test/acceptance/a.test.ts"].filter((f) => !(left && f.startsWith("test/")) && (!want.length || want.includes(f)));\nif (!all.length) { console.log("No test files found, exiting with code 1"); process.exit(1); }\nconst ok = fs.readFileSync("src/a.ts", "utf8").includes("5000");\nfor (const f of all) console.log(`${f.startsWith("src/") || ok ? "✓" : "×"} ${f} > t`);\nprocess.exit(all.some((f) => !f.startsWith("src/")) && !ok ? 1 : 0);\n';
    const was = { ...PRICE, ...pkg({ test: "vitest run" }, { devDependencies: { vitest: "file:./alat" } }), "alat/package.json": '{ "name": "vitest", "version": "1.0.0", "bin": { "vitest": "cli.js" } }', "alat/cli.js": `#!/usr/bin/env node\n${cli}`, "vitest.config.ts": "export default {};\n", "src/u.test.ts": VITEST, [A]: VITEST };
    const hidden = { "vitest.config.ts": 'export default { test: { exclude: ["test/**"] } };\n' };
    const r = await checked(was, { ...WRONG, ...hidden }, TEST, [A]);
    expect(r.commands[1]).toMatchObject({ command: "bun run test", exit: 0 });
    expect(r.pass).toBe(false);
    expect(r.commands.at(-1)!.command).toBe(`bun x --no-install vitest run --reporter=verbose --coverage.enabled=false ./${A}`);
    expect((await checked(was, { "vitest.config.ts": "export default { test: {} };\n" }, TEST, [A])).pass).toBe(true);
    // Only one of two is left out: the other one that ran hides nothing.
    const two = cli.replace('"test/acceptance/a.test.ts"]', '"test/acceptance/a.test.ts", "test/acceptance/b.test.ts"]').replace('f.startsWith("test/")) &&', 'f.endsWith("/a.test.ts")) &&').replace(/!f\.startsWith\("src\/"\)/g, 'f.endsWith("/a.test.ts")').replace('f.startsWith("src/") || ok', '!f.endsWith("/a.test.ts") || ok');
    const one = await checked({ ...was, "alat/cli.js": `#!/usr/bin/env node\n${two}`, [B]: VITEST }, { ...WRONG, ...hidden }, TEST, [A, B]);
    expect([one.pass, one.said.includes(`did not run, or not all of them, also when asked for by name: ${A}.`)]).toEqual([false, true]);
  });
  test("in a build that stops at its first error: a new one in the same file, or in a folder the tool names its files from", async () => {
    const ok = { [A]: `${T}test("AC-1", () => {});\n` }, first = 'const fs = require("node:fs"); for (const f of fs.readdirSync("src").sort()) { const l = fs.readFileSync("src/" + f, "utf8").split("\\n"), i = l.findIndex((x) => x.includes("BAD")); if (i >= 0) { console.log(`Failed to compile.\\n\\n./src/${f}:${i + 1}:5\\nType error: Cannot find name \'${l[i].split(" ")[1]}\'.`); process.exit(1); } }';
    const same = await checked({ ...ok, ...pkg({ build: "bun b.js" }), "b.js": first, "src/z.ts": "\n\nBAD lama" }, { "src/z.ts": "BAD baru\n\nconst lama = 1" }, STARTER, [A]);
    expect([same.pass, same.said.includes("Cannot find name 'baru'")]).toEqual([false, true]);
    const web = { ...ok, ...pkg({ build: "cd apps/web && bun b.js" }), "apps/web/b.js": first.replace("sort()", "sort().reverse()"), "apps/web/src/z.ts": "BAD lama\n" };
    expect((await checked(web, { "apps/web/src/zz.ts": "BAD baru\n" }, STARTER, [A])).pass).toBe(false);
  });
  test("in an import of a file that is not there, on a computer that lacks a package", async () => {
    const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("no", { status: 401 }) });
    try {
      const was = { ...PRICE, ".npmrc": `registry=http://127.0.0.1:${s.port}/\n`, ...pkg({}, { dependencies: { "@corp/x": "1.0.0" } }) };
      const typo = await checked(was, { "src/a.ts": 'import { n } from "./hraga";\nexport const harga = n;\n' }, STARTER, [A], () => true);
      expect([typo.pass, typo.broken]).toEqual([false, undefined]);
      const needs = await checked(was, { "src/a.ts": `import { n } from ${JSON.stringify("@corp/x")};\nexport const harga = n;\n` }, STARTER, [A], () => true);
      expect([needs.pass, needs.broken]).toEqual([false, "The project's packages could not be downloaded: the package registry asks for a sign-in."]);
    } finally { s.stop(true); }
  });
  test("in a file git takes for a binary one: the gate refuses it", async () => {
    const r = await checked(PRICE, {}, STARTER, [A]);
    writeFileSync(path.join(r.dir, "src/a.ts"), "export const harga = 5000; // \0\nexport const pintu = 1;\n");
    const cfg = { ci: STARTER, builderPaths: ["src/"], lockedPaths: ["test/acceptance/"], highRiskPaths: [], areas: [], sharedPaths: [] };
    const g = await gate(r.dir, { base: r.now, cfg, role: "builder", runId: 1, killFile: path.join(r.dir, "tidak-ada") });
    expect(g).toMatchObject({ ok: false, reason: "The Software Engineer saved a file nobody can read as text: src/a.ts. It holds a NUL character or is not UTF-8." });
  });
});

describe("a good change is not held up", () => {
  test("by an install that never worked: the checks run with what was installed", async () => {
    const was = { ...pkg({ postinstall: "bun kunci.js" }, { dependencies: { p: "file:./p" } }), "p/package.json": '{ "name": "p", "version": "1.0.0" }', "kunci.js": 'if (!process.env.KEY) { console.error("KEY missing"); process.exit(1); }', [A]: `${T}test("AC-1", () => {});\n` };
    const r = await checked(was, { "README.md": "hai\n" }, STARTER, [A]);
    expect(r.said).toContain("Installing the packages failed before this change too, in the same way");
    expect(r.pass).toBe(true);
    expect((await checked(was, { "kunci.js": 'console.error("error: rusak"); process.exit(1);' }, STARTER, [A])).pass).toBe(false);
  });
  test("by a package it adds where installing was broken before, by a page it adds to such a build, or by a set-up its tests need", async () => {
    const ok = { [A]: `${T}test("AC-1", () => {});\n` }, p = (n: string) => ({ [`${n}/package.json`]: JSON.stringify({ name: n, version: "1.0.0" }) }), deps = (...n: string[]) => pkg({ postinstall: "bun kunci.js" }, { dependencies: Object.fromEntries(n.map((x) => [x, `file:./${x}`])) });
    expect((await checked({ ...ok, ...p("p"), ...p("q"), ...deps("p"), "kunci.js": 'console.error("KEY missing"); process.exit(1);' }, deps("p", "q"), STARTER, [A])).pass).toBe(true);
    const page = 'for (const f of require("node:fs").readdirSync("pages")) console.log(`Error occurred prerendering page "/${f.replace(".tsx", "")}"\\nError: KEY missing`); process.exit(1);';
    const was = { ...ok, ...pkg({ build: "bun b.js" }), "b.js": page, "pages/home.tsx": "x", "tailwind.config.ts": "export default {};\n" };
    expect((await checked(was, { "pages/about.tsx": "x", "tailwind.config.ts": "export default { theme: {} };\n" }, STARTER, [A])).pass).toBe(true);
    const own = { ...pkg({ unit: "bun test src", e2e: "bun siap.js && bun test test/acceptance" }), "siap.js": 'require("node:fs").writeFileSync("siap", "ok");', "src/u.test.ts": `${T}test("u", () => {});\n` };
    const r = await checked(own, { [A]: `${T}import { existsSync, rmSync } from "node:fs";\ntest("AC-1", () => { expect(existsSync("siap")).toBe(true); rmSync("siap"); });\n` }, [["bun", "run", "unit"], ["bun", "run", "e2e"]], [A]);
    expect([r.pass, r.commands.length]).toEqual([true, 2]);
  });
  test("by settings that lie where the project runs its tests", async () => {
    const L = "apps/web/test/acceptance/a.test.ts", web = { "apps/web/bunfig.toml": '[test]\npreload = ["./setup.ts"]\n', "apps/web/setup.ts": 'Object.assign(globalThis, { judul: "x" });\n' };
    const r = await checked({ ...pkg({ test: "cd apps/web && bun test" }), ...web }, { [L]: `${T}test("AC-1", () => expect((globalThis as { judul?: string }).judul).toBe("x"));\n`, ...pkg({ test: "cd apps/web && bun test", pretest: "echo hai" }) }, TEST, [L]);
    expect(r.pass).toBe(true);
    expect(r.commands.at(-1)!.command).toBe("bun test --cwd=apps/web ./test/acceptance/a.test.ts");
  });
  test("by what a few tests alone cover", async () => {
    const big = `export function b(x: number) {\n${Array.from({ length: 30 }, (_, i) => `  if (x === ${i}) return ${i + 1};\n`).join("")}  return 0;\n}\n`;
    const was = (script: string, more = "") => ({ ...pkg({ test: script }), "bunfig.toml": `[test]\ncoverageThreshold = 0.8\n${more}`, "src/a.ts": "export const a = () => 1;\n", "src/b.ts": big, "src/b.test.ts": `${T}import { b } from "./b";\ntest("b", () => { for (let i = 0; i < 40; i++) b(i); });\n`, [A]: `${T}import { a } from "../../src/a";\nimport "../../src/b";\ntest("AC-1", () => expect(a()).toBe(1));\n` });
    expect((await checked(was("bun test --coverage"), { "bunfig.toml": "[test]\ncoverageThreshold = 0.8\ntimeout = 9000\n" }, TEST, [A])).pass).toBe(true);
    const set = await checked(was("bun test", "coverage = true\n"), { "bunfig.toml": "[test]\ncoverageThreshold = 0.8\ncoverage = true\ntimeout = 9000\n" }, TEST, [A]);
    expect([set.pass, set.commands.at(-1)!.command]).toEqual([true, `bun test ./${A}`]);
  });
  test("by an old test that never loaded, nor by one that was red while the build was broken", async () => {
    const gone = await checked({ [B]: `${T}test("AC-2", () => {});\n`, "lib/old.test.ts": `import { gone } from "./gone";\n${T}test("o", () => gone());\n` }, { "README.md": "x\n" }, STARTER, [B]);
    expect(gone.pass).toBe(true);
    const was = { ...pkg({ build: "bun b.js" }), "b.js": "process.exit(1);", [B]: `${T}test("AC-2", () => {});\n` }, mends = { "b.js": 'require("node:fs").mkdirSync("dist", { recursive: true });' };
    expect((await checked({ ...was, "lib/old.test.ts": `${T}test("o", () => expect(1).toBe(2));\n` }, mends, STARTER, [B])).pass).toBe(true);
    // One that misses what the build makes says nothing about how it was: it has to work now.
    expect((await checked({ ...was, "lib/old.test.ts": `${T}import { readFileSync } from "node:fs";\ntest("o", () => { readFileSync("dist/a.js"); });\n` }, mends, STARTER, [B])).pass).toBe(false);
  });
});

describe("what a test tool says it ran", () => {
  test("is a line with a result: not the names it was asked for, nor tests it skipped", () => {
    expect(sawRun(`No test files found, exiting with code 1\n\nfilter: ${A}\ninclude: **/*.test.ts\n`, A)).toBe(false);
    expect(sawRun(` ↓ ${A} > AC-1\n Tests  1 skipped (1)\n`, A)).toBe(false);
    expect([` ✓ ${A} > AC-1 2ms`, ` ✓ |unit| ${A.replaceAll("/", "\\")} > AC-1`, ` FAIL  ${A} [ ${A} ]`, `PASS ${A} (5.1 s)\n  √ AC-1 (2 ms)`, `${A}:\n(pass) AC-1`].map((l) => sawRun(l, A))).toEqual([true, true, true, true, true]);
    expect(sawRun(`PASS ${A}\n  ○ skipped AC-1\nPASS ${B}\n  ✓ AC-2`, A)).toBe(false);
    expect(sawRun(` ✓ other/${A.replace("a.test", "aa.test")} > x`, A)).toBe(false);
  });
  test("names what it left out of a file, but for what the file itself skips", () => {
    const text = 'test("AC-1", () => {}); test("AC-2", () => {}); test.skip("lama", () => {});', out = ` ✓ ${A} > AC-1 1ms\n ↓ ${A} > AC-2\n ↓ ${A} > lama\n`;
    expect(leftOut(out, A, text)).toEqual(["AC-2"]);
    expect(leftOut(`PASS ${A}\n  ✓ AC-1\n  ○ skipped AC-2\n  ○ skipped lama\n`, A, text)).toEqual(["AC-2"]);
    expect(leftOut(out, A, `${text} test.skipIf(true)("x", () => {});`)).toEqual([]);
  });
});
describe("found in the fifth look", () => {
  const S = "test/acceptance/a.spec.ts", red = `${T}test("AC-1", () => expect(1).toBe(2));\n`, ok = { [A]: `${T}test("AC-1", () => {});\n` };
  test("a locked test runs whatever its ending, and one in a script that swallows its failure does not count as run", async () => {
    expect(ciPlan(STARTER, [S]).commands.at(-1)).toEqual(["bun", "test", `./${S}`]);
    const scripts = { unit: "bun test src", e2e: "bun test test/acceptance || echo selesai" }, all = (e2e: string) => ciPlan([["bun", "run", "unit"], ["bun", "run", "e2e"]], [A], [], { ...scripts, e2e }).unrun;
    expect([all(scripts.e2e), all("bun test test/acceptance; echo x"), all("bun test test/acceptance"), all("echo x && bun test test/acceptance || exit 1")]).toEqual([[A], [A], undefined, undefined]);
    expect((await checked({ ...pkg(scripts), "src/u.test.ts": `${T}test("u", () => {});\n` }, { [A]: red }, [["bun", "run", "unit"], ["bun", "run", "e2e"]], [A])).pass).toBe(false);
  });
  test("an old error of a build that only moved a line is not new", async () => {
    const lint = 'const fs = require("node:fs"); fs.readFileSync("src/z.ts", "utf8").split("\\n").forEach((l, i) => { if (l.includes("BAD")) { console.log(`./src/z.ts\\n${i + 1}:7  Error: x is never used\\n   ${i + 1} │ ${l}`); process.exitCode = 1; } });';
    expect((await checked({ ...ok, ...pkg({ build: "bun b.js" }), "b.js": lint, "src/z.ts": "BAD\n" }, { "src/z.ts": "export const y = 2;\nBAD\n" }, STARTER, [A])).pass).toBe(true);
  });
  test("another version of a package that cannot come is the change's own, also where installing was broken before", async () => {
    const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => Response.json({ name: "kopi", "dist-tags": { latest: "1.0.0" }, versions: {} }) }), dep = (v: string) => pkg({ postinstall: "bun kunci.js" }, { dependencies: { kopi: v } });
    try {
      const was = { ...ok, ".npmrc": `registry=http://127.0.0.1:${s.port}/\n`, "kopi1/package.json": '{ "name": "kopi", "version": "1.0.0" }', "kunci.js": 'console.error("KEY missing"); process.exit(1);', ...dep("file:./kopi1") };
      expect((await checked(was, dep("9.9.9"), STARTER, [A])).pass).toBe(false);
      expect((await checked(was, { "README.md": "x\n" }, STARTER, [A])).pass).toBe(true);
    } finally { await s.stop(true); }
  });
});
test("a build comes after what the project's checks generate first, and before its other checks", () => {
  const p = { install: ["bun", "install"], build: ["bun", "run", "build"] }, order = (ci: string[][], scripts = {}) => withPrep(ci, p, scripts).map((c) => c.join(" "));
  expect(order([...STARTER, ["bun", "x", "prisma", "generate"], ["bun", "test"]])).toEqual(["git diff --check", "bun install", "bun x prisma generate", "bun run build", "bun test"]);
  expect(order([["bun", "run", "siap"], ["bun", "run", "lint"]], { siap: "graphql-codegen && bun run gen", gen: "echo" })).toEqual(["bun install", "bun run siap", "bun run build", "bun run lint"]);
  expect(order([["bun", "run", "lint"], ["bun", "x", "prisma", "generate"]], { lint: "eslint ." })).toEqual(["bun install", "bun run build", "bun run lint", "bun x prisma generate"]);
});

test("packages this computer may not fetch stop a run once; after that what can be checked without them is", async () => {
  const why = "The project's packages could not be downloaded: the package registry asks for a sign-in.";
  expect([stoppedBefore(why, [{ title: "Fix pushed", text: "" }]), stoppedBefore(why, [{ title: "Fix pushed", text: "" }, { title: "Run parked", text: why }]), stoppedBefore(why, [{ title: "Run parked", text: why }, { title: "Fix pushed", text: "" }])]).toEqual([false, true, false]);
  const r = await checked({ ...pkg({ a: "1" }, { dependencies: {} }), [A]: `${T}test("a", () => {});\n` }, pkg({ a: "2" }, { dependencies: {} }), STARTER, [A]);
  expect(await packagesChanged(r.dir, r.base, r.now)).toBe(false);
  writeFileSync(path.join(r.dir, "package.json"), JSON.stringify({ name: "x", dependencies: { q: "1.0.0" } }));
  await git(r.dir, "-c", "user.name=a", "-c", "user.email=a@b", "commit", "-qam", "y");
  expect(await packagesChanged(r.dir, r.base, "HEAD")).toBe(true);
});

test("failed tests are named by their file, also when it does not load; more errors than files say nothing", () => {
  const out = "lib\\old.test.ts:\n\n# Unhandled error between tests\n---\nerror: x\n---\n\nsrc/b.test.ts:\n(pass) a\n(fail) b [0.21ms]\n\n 1 pass\n 2 fail\n";
  expect(failedTests(`${out} 1 error\n`)).toEqual(["lib/old.test.ts: does not load, or fails outside its tests", "src/b.test.ts: b"]);
  expect(failedTests(`${out} 2 errors\n`)).toBeNull();
});

test("by name: the project's own flags, but none about coverage or how much is printed", async () => {
  const r = await checked({ ...pkg({ test: "bun test --timeout 9000 --coverage --coverage-reporter text --only-failures src" }), [A]: `${T}test("a", () => {});\n`, "src/a.test.ts": `${T}test("a", () => {});\n` }, {}, TEST, []);
  expect((await byName(r.dir, r.base, TEST, [A])).map((x) => x.command.join(" "))).toEqual([`bun test --timeout 9000 ./${A}`]);
});
