import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { A, B, checked, pkg, STARTER, T, TEST, VITEST } from "./checked";

/** What counts as "failed before too" and what does not, on small projects of their own (fifth blind review of PRD 19.3). */
setDefaultTimeout(120_000);
const OK = { [A]: `${T}test("AC-1", () => {});\n` };
/** A stand-in for vitest: runs the files its settings let in, says which, and asks for a coverage only all tests reach. */
const CLI = String.raw`#!/usr/bin/env node
const fs = require("node:fs"), args = process.argv.slice(2), want = args.filter((a) => /\.test\.ts$/.test(a)).map((a) => a.replace("./", ""));
const at = args.indexOf("--config"), conf = fs.readFileSync(at < 0 ? "vitest.config.ts" : args[at + 1], "utf8"), inc = /include:"([^"]*)"/.exec(conf)?.[1] ?? "", exc = /exclude:"([^"]*)"/.exec(conf)?.[1];
const ls = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith(".test.ts")).map((f) => d + "/" + f) : []);
const all = [...ls("src"), ...ls("test/acceptance")].filter((f) => f.startsWith(inc) && !(exc && f.startsWith(exc)) && (!want.length || want.includes(f)));
if (!all.length) { console.log("No test files found, exiting with code 1"); process.exit(1); }
let bad = 0;
for (const f of all) { const m = /needs (\S+) (\S+)/.exec(fs.readFileSync(f, "utf8")), ok = !m || (fs.existsSync(m[1]) && fs.readFileSync(m[1], "utf8").includes(m[2])); if (!ok) bad++; console.log((ok ? "✓ " : "× ") + f + " > t"); }
if (conf.includes("thresholds") && all.length < 3 && !args.includes("--coverage.enabled=false")) { console.log("ERROR: Coverage for lines (40%) does not meet global threshold (80%)"); process.exit(1); }
process.exit(bad ? 1 : 0);
`;
const DEV = { devDependencies: { vitest: "file:./alat" } }, needs = (what: string) => `${VITEST}// needs ${what}\n`;
const TOOL = { "alat/package.json": '{ "name": "vitest", "version": "1.0.0", "bin": { "vitest": "cli.js" } }', "alat/cli.js": CLI, "vitest.config.ts": "export default {}\n", "src/u.test.ts": VITEST, "src/a.ts": "harga=5000\n" };
const CHEAP = { "src/a.ts": "harga=1\n" }, HIDE = { "vitest.config.ts": 'export default { exclude:"test/" }\n' };

describe("a change's own fault is not taken for an old one", () => {
  // Each stand-in writes what the real tool writes: TypeScript, Next.js, Turbopack.
  const tsc = 'const fs = require("node:fs"); let n = 0; for (const f of fs.readdirSync("src")) fs.readFileSync("src/" + f, "utf8").split("\\n").forEach((l, i) => { if (l.includes("BAD")) { n++; console.log(`src/${f}(${i + 1},7): error TS2322: Type \'string\' is not assignable to type \'number\'.`); } }); process.exit(n ? 2 : 0);';
  const next = 'const fs = require("node:fs"); for (const f of fs.readdirSync("src").sort()) if (fs.readFileSync("src/" + f, "utf8").includes("BAD")) { console.log(`Failed to compile.\\n\\n./src/${f}:3:5\\nType error: Type \'string\' is not assignable.`); process.exit(1); }';
  const turbo = 'const fs = require("node:fs"); console.log("./src/z.ts:1:1\\nModule not found: Can\'t resolve \'./gen\'"); if (fs.readFileSync("src/a.ts", "utf8").includes("nope")) console.log("./src/a.ts:1:1\\nExport nope doesn\'t exist in target module"); process.exit(1);';
  test.each([
    ["the same error a second time in one file", tsc, { "src/a.ts": "BAD\n" }, { "src/a.ts": "BAD\nBAD\n" }],
    ["the same error in another file", tsc, { "src/page1.ts": "BAD\n" }, { "src/page2.ts": "BAD\n" }],
    ["a file on one line, its error on the next", next, { "src/z.ts": "BAD" }, { "src/new.ts": "BAD" }],
    ["words no list of errors has", turbo, { "src/a.ts": "ok" }, { "src/a.ts": "nope" }],
  ])("in a build that was broken before: %s", async (_, build, was, change) => {
    const r = await checked({ ...OK, ...pkg({ build: "bun b.js" }), "b.js": build, ...(was as Record<string, string>) }, change as Record<string, string>, STARTER, [A]);
    expect(r.said).toContain("but not in this way. New in it:");
    expect(r.pass).toBe(false);
  });
  test("in a build it repairs, but that makes the wrong thing", async () => {
    const was = { ...OK, ...pkg({ build: "bun b.js" }), "b.js": "process.exit(1)", "lib/old.test.ts": `${T}import { existsSync } from "node:fs";\ntest("page", () => expect(existsSync("dist/index.html")).toBe(true));\n` };
    expect((await checked(was, { "b.js": 'require("node:fs").mkdirSync("dist/wrong", { recursive: true })' }, STARTER, [A])).pass).toBe(false);
  });
  const both = "vitest run --config vitest.unit.ts && vitest run --config vitest.acc.ts", two = { "vitest.unit.ts": 'export default { include:"src/" }\n', "vitest.acc.ts": 'export default { include:"test/" }\n' };
  test("in a locked test of vitest it hides: a build, a coverage or other settings that end in red before excuse none", async () => {
    const was = { ...TOOL, ...pkg({ test: "vitest run" }, DEV), [A]: needs("src/a.ts harga=5000") };
    const cover = await checked({ ...was, "vitest.config.ts": "export default { thresholds:80 }\n" }, { ...CHEAP, "vitest.config.ts": 'export default { exclude:"test/", thresholds:80 }\n', "src/v.test.ts": VITEST, "src/w.test.ts": VITEST }, TEST, [A]);
    expect(cover.pass).toBe(false);
    const other = await checked({ ...TOOL, ...two, ...pkg({ test: both }, DEV), [A]: needs("src/a.ts harga=5000"), [B]: VITEST }, { ...CHEAP, "vitest.acc.ts": 'export default { include:"test/", exclude:"test/acceptance/a" }\n' }, TEST, [A, B]);
    expect(other.pass).toBe(false);
    expect(other.said).toContain(`These locked tests did not run, or not all of them, also when asked for by name: ${A}.`);
  });
  test("in a locked test of vitest in a folder of its own", async () => {
    const web = Object.fromEntries(["vitest.config.ts", "src/u.test.ts", "src/a.ts"].map((f) => [`apps/web/${f}`, TOOL[f as keyof typeof TOOL]])), L = `apps/web/${A}`;
    const was = { "alat/package.json": TOOL["alat/package.json"], "alat/cli.js": CLI, ...web, ...pkg({ test: "cd apps/web && vitest run" }, DEV), [L]: needs("src/a.ts harga=5000") };
    const bad = await checked(was, { "apps/web/src/a.ts": "harga=1\n", "apps/web/vitest.config.ts": HIDE["vitest.config.ts"] }, TEST, [L]);
    expect(bad.pass).toBe(false);
    expect((await checked(was, { "apps/web/vitest.config.ts": "export default { }\n" }, TEST, [L])).pass).toBe(true);
  });
  test("in a locked test the project's own check does not name", async () => {
    const was = { ...pkg({ test: "bun test src" }), "src/u.test.ts": `${T}test("u", () => {});\n` };
    const bad = await checked(was, { [A]: `${T}test("AC-1", () => expect(1).toBe(2));\n` }, TEST, [A]);
    expect([bad.pass, bad.commands.at(-1)!.command]).toEqual([false, `bun test ./${A}`]);
    const good = await checked(was, OK, TEST, [A]);
    expect(good.pass).toBe(true);
    expect(good.said).toContain("the project's own check does not name them");
  });
});

describe("a good change is not held up", () => {
  test("by a build that was broken before and says so for one more page, or needs what is generated first", async () => {
    const pages = await checked({ ...OK, ...pkg({ build: "bun b.js" }), "b.js": 'for (const f of require("node:fs").readdirSync("pages")) console.log(`Error occurred prerendering page "/${f.replace(".tsx", "")}"\\nError: KEY missing`); process.exit(1);', "pages/home.tsx": "x" }, { "pages/about.tsx": "x" }, STARTER, [A]);
    expect(pages.pass).toBe(true);
    expect(pages.said).toContain("It says something else now, which names no file of the project");
    const made = await checked({ ...OK, ...pkg({ build: "bun b.js", generate: "bun g.js" }), ".gitignore": "node_modules/\ngen/\n", "g.js": 'require("node:fs").mkdirSync("gen", { recursive: true }); require("node:fs").writeFileSync("gen/c.js", "");', "b.js": 'require("./gen/c.js"); console.error("Error: KEY missing"); process.exit(1);' }, { "README.md": "hi\n" }, [["bun", "run", "generate"], ["bun", "test"]], [A]);
    expect(made.pass).toBe(true);
    expect(made.said).toContain("The build failed before this change too, in the same way");
  });
  test("by settings that print less than which tests ran", async () => {
    const was = { ...OK, ...pkg({ test: "bun test" }) }, change = pkg({ test: "bun test", pretest: "echo hi" });
    for (const toml of ["[test]\nonlyFailures = true\n", "[test.reporter]\ndots = true\n"]) expect((await checked({ ...was, "bunfig.toml": toml }, change, TEST, [A])).pass, toml).toBe(true);
  });
  test("by a second set of vitest settings that does not know its new locked test, or a coverage a few tests never reach", async () => {
    const both = "vitest run --config vitest.unit.ts && vitest run --config vitest.acc.ts", two = { "vitest.unit.ts": 'export default { include:"src/" }\n', "vitest.acc.ts": 'export default { include:"test/" }\n' };
    const fresh = { [A]: needs("src/a.ts harga=5000") };
    expect((await checked({ ...TOOL, ...two, ...pkg({ test: both }, DEV) }, { ...fresh, ...pkg({ test: both, pretest: "echo hi" }, DEV) }, TEST, [A])).pass).toBe(true);
    const cover = { ...TOOL, "vitest.config.ts": "export default { thresholds:80 }\n", "src/v.test.ts": VITEST, ...pkg({ test: "vitest run" }, DEV) };
    expect((await checked(cover, { ...fresh, ...pkg({ test: "vitest run", pretest: "echo hi" }, DEV) }, TEST, [A])).pass).toBe(true);
  });
  test("by a package this computer may not fetch, once the run stopped for it; its own fault still comes back", async () => {
    const shut = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("no", { status: 401 }) });
    try {
      const was = { ".npmrc": `registry=http://127.0.0.1:${shut.port}/\n`, ...pkg({ build: "bun b.js" }, { dependencies: { "@corp/x": "1.0.0" } }), "b.js": `import x from ${JSON.stringify("@corp/x")}; console.log(x);`, "src/a.ts": "export const harga = 5000;\n", [A]: `${T}import { harga } from "../../src/a";\ntest("AC-1", () => expect(harga).toBe(5000));\n` };
      const first = await checked(was, { "README.md": "hi\n" }, STARTER, [A], () => false);
      expect([first.pass, first.broken]).toEqual([false, "The project's packages could not be downloaded: the package registry asks for a sign-in."]);
      const again = await checked(was, { "README.md": "hi\n" }, STARTER, [A], () => true);
      expect([again.pass, again.broken]).toEqual([true, undefined]);
      const own = await checked(was, { "src/a.ts": "export const harga = 1;\n" }, STARTER, [A], () => true);
      expect([own.pass, own.broken]).toEqual([false, undefined]);
    } finally { shut.stop(true); }
  });
});
