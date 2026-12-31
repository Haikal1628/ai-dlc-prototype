import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { runCi } from "../src/ci";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { readProject } from "../src/project";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject } from "./helpers";

/** What a step leaves where git does not look, or after its checks, takes no part in the next one and reaches no commit. */
setDefaultTimeout(120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Add a farewell message", text: "Users get a farewell message with their name when they leave." };
const IGNORE = "node_modules/\ndist/\n*.log\n.env\n";
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};

/** `check`: the project's only check, a program at its root. `own`: runs work in a folder of their own, as in the app. */
async function setup(name: string, check: string, script: StubScript, o: { own?: boolean; files?: Record<string, string>; paths?: string[] } = {}) {
  const dir = await freshProject(name), cfg = path.join(dir, ".aidlc/project.json"), own = o.own ?? true, seen: AgentInput[] = [];
  const was = JSON.parse(readFileSync(cfg, "utf8")) as { builderPaths: string[] };
  put(dir, { ".gitignore": IGNORE, "check.ts": check, ".aidlc/project.json": JSON.stringify({ ...was, ci: [["bun", "check.ts"]], builderPaths: [...was.builderPaths, ...(o.paths ?? [])] }), ...(o.files ?? {}) });
  await git(dir, "add", "-A");
  await git(dir, "commit", "-q", "-m", "settings");
  const stub = stubAgents(script), there: string[][] = [];
  const engine = new Engine({
    dir, home: `${dir}-home`, ...(own ? { worktrees: `${dir}-trees` } : {}),
    agents: { ...stub, builder: (i) => { seen.push(structuredClone({ ...i, signal: undefined, onActivity: undefined })); there.push(readdirSync(i.dir)); return stub.builder(i); } },
  });
  const run = async (asked = LIGHT): Promise<RunState> => {
    const { id } = await engine.submit(RINA, asked.title, asked.text);
    const r = await engine.advance(id);
    if (r.stage !== "g1") return r;
    await engine.decideG1(id, RINA, "approve", "");
    return engine.advance(id);
  };
  const inBranch = async (id: number) => (await git(dir, "ls-tree", "-r", "--name-only", `aidlc/run-${id}`)).out.trim().split("\n");
  return { dir, wd: own ? path.join(`${dir}-trees`, "run-1") : dir, engine, seen, there, run, inBranch };
}

describe("files the project's .gitignore leaves out", () => {
  test("one the Software Engineer wrote is gone before the checks, and a red round says so", async () => {
    const t = await setup("ignored", 'await import("./dist/helper.js");\n', { builds: [{ "dist/helper.js": "export {};\n", "src/catatan.log": "x" }] });
    const r = await t.run();
    expect([r.stage, r.stage === "parked" && r.parkCause]).toEqual(["parked", "ciLimit"]);
    const said = "The project's .gitignore leaves these files out, so they are not part of the change and were not there: dist/, src/catatan.log.";
    expect(t.seen[1]!.ci!.commands.at(-1)!.tail).toEndWith(said);
    expect((await t.engine.since(1, {})).events.filter((e) => e.kind === "command").every((e) => e.text.endsWith(said))).toBe(true);
  });

  test("a red round without any says nothing of them", async () => {
    const t = await setup("ignored-none", "process.exit(1);\n", {});
    await t.run();
    expect(t.seen[1]!.ci!.commands.at(-1)!.tail).not.toContain(".gitignore");
  });

  test("what the checks built is gone before the next step; installed packages stay, unless an agent wrote in them", async () => {
    // Installs when nothing is installed, builds, and is red until the second try.
    const check = `import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
const at = "node_modules/kopi/index.js", log = process.argv[1]!.replace(/-trees.*/, "-installs.txt");
if (!existsSync(at)) { mkdirSync("node_modules/kopi", { recursive: true }); writeFileSync(at, "module.exports = 1;"); appendFileSync(log, "installed\\n"); }
if (existsSync("dist")) { console.log("an older build is still here"); process.exit(1); }
mkdirSync("dist"); writeFileSync("dist/app.js", "1");
const n = require("./" + at); console.log("kopi is " + n); if (!existsSync("src/kedua.ts")) process.exit(1);
`;
    const t = await setup("ignored-packages", check, { builds: [{}, { "node_modules/kopi/index.js": "module.exports = 2;", "src/kedua.ts": "export {};\n" }] });
    expect((await t.run()).stage).toBe("verified");
    // The agent finds the packages and no build; the checks after it run on the package as it was installed.
    expect(t.there.map((l) => [l.includes("node_modules"), l.includes("dist")])).toEqual([[false, false], [true, false]]);
    expect((await t.engine.since(1, {})).events.filter((e) => e.kind === "command").map((e) => [e.exit, e.text?.trim().split("\n")[0]])).toEqual([[1, "kopi is 1"], [0, "kopi is 1"]]);
    // Once at first, once after the agent's own version of the package was thrown away.
    expect(readFileSync(`${t.dir}-installs.txt`, "utf8")).toBe("installed\ninstalled\n");
  });

  test("in a person's own working copy theirs stay, and only what the agent added goes", async () => {
    const t = await setup("ignored-cli", "", { builds: [{ "src/catatan.log": "x" }] }, { own: false });
    put(t.dir, { ".env": "KEY=1", "dist/app.js": "1", "node_modules/kopi/index.js": "1" });
    expect((await t.run()).stage).toBe("verified");
    expect([".env", "dist/app.js", "node_modules/kopi/index.js", "src/catatan.log"].map((f) => existsSync(path.join(t.dir, f)))).toEqual([true, true, true, false]);
  });
});

describe("what the project's checks leave behind", () => {
  const LEAVES = `import { writeFileSync } from "node:fs";
writeFileSync("coverage.txt", "90%"); writeFileSync("src/greet.ts", "// reformatted\\n"); writeFileSync("bun.lock", "kopi 1.0.0");
`;
  test("never reaches the run's branch: no report, no rewritten code, no lock file nobody asked for", async () => {
    const t = await setup("after-ci", LEAVES, {});
    expect((await t.run()).stage).toBe("verified");
    const files = await t.inBranch(1);
    expect(files).toContain("src/farewell.ts");
    expect(files.filter((f) => ["coverage.txt", "bun.lock"].includes(f))).toEqual([]);
    expect((await git(t.dir, "show", "aidlc/run-1:src/greet.ts")).out).toContain("Hello, ");
  });

  test("but for the lock file of a package list this run changed, once the checks are green", async () => {
    // Its scripts stay as they were: a change of how the tests run is another matter (`guarded.test.ts`).
    const list = (v: string) => JSON.stringify({ name: "aidlc-sample", version: v, private: true, scripts: { test: "bun test" } });
    const t = await setup("after-ci-lock", `${LEAVES}if (!(await Bun.file("package.json").text()).includes("1.0.0")) process.exit(1);\n`,
      { builds: [{ "package.json": list("0.9.0") }, { "package.json": list("1.0.0") }] }, { paths: ["package.json"], files: { "lain/package.json": "{}", "bun.lock": "none yet" } });
    expect((await t.run(FULL)).stage).toBe("verified");
    expect((await git(t.dir, "show", "aidlc/run-1:bun.lock")).out).toBe("kopi 1.0.0");
    expect(await t.inBranch(1)).not.toContain("coverage.txt");
    // After the red round it was still main's.
    const first = (await git(t.dir, "log", "--format=%s", "-S1.0.0", "aidlc/run-1", "--", "bun.lock")).out.trim().split("\n");
    expect(first).toHaveLength(1);
  });

  test("the empty home folder the checks run with is taken away after them", async () => {
    const dir = await freshProject("ci-home"), homes = () => readdirSync(tmpdir()).filter((f) => f.startsWith("aidlc-ci-home-"));
    put(dir, { "check.ts": 'require("node:fs").writeFileSync(require("node:path").join(process.env.HOME!, "cache.txt"), "x"); console.log(process.env.HOME);\n' });
    const ci = await runCi(dir, { ...(await readProject(dir)), ci: [["bun", "check.ts"]] }), home = ci.commands[0]!.tail;
    expect(ci.pass).toBe(true);
    expect(path.basename(home)).toStartWith("aidlc-ci-home-");
    expect([existsSync(home), homes().includes(path.basename(home))]).toEqual([false, false]);
  });
});
