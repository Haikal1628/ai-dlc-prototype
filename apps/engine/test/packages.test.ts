import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { readText } from "@starterkit/shared/aidlc/event-texts";
import { starterConfig } from "@starterkit/shared/aidlc/new-project";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { runChecks } from "../src/ci";
import { Engine } from "../src/engine";
import { git, head } from "../src/git";
import { afterChecks, withLocks } from "../src/leftovers";
import { builds, installs, kindOf, notItsFault, prepOf, prepStopped, withPrep } from "../src/packages";
import { readProject } from "../src/project";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/** PRD 19.3 M-3 and M-4: packages and the build before the checks, each with time enough. No network: every package is a folder of the project. */
setDefaultTimeout(120_000);
afterAll(stopServers);
const RINA: Viewer = { person: "Rina", role: "Owner" };
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
const KOPI = { "lib/kopi/package.json": '{"name":"kopi","version":"1.0.0"}', "lib/kopi/index.js": "module.exports = 'arabika';\n" };
const TEH = { "lib/teh/package.json": '{"name":"teh","version":"1.0.0"}', "lib/teh/index.js": "module.exports = 'melati';\n" };
const pkg = (o: { kopi?: boolean; teh?: boolean; build?: string }) => JSON.stringify({
  name: "aidlc-sample", private: true, type: "module", ...(o.build ? { scripts: { build: o.build } } : {}),
  ...(o.kopi || o.teh ? { dependencies: { ...(o.kopi ? { kopi: "file:./lib/kopi" } : {}), ...(o.teh ? { teh: "file:./lib/teh" } : {}) } } : {}),
});
const USES_KOPI = `import { expect, test } from "bun:test";\nimport kopi from ${JSON.stringify("kopi")};\ntest("kopi", () => expect(kopi).toBe("arabika"));\n`;
const BUILD = 'import { mkdirSync, writeFileSync } from "node:fs";\nmkdirSync("dist", { recursive: true }); writeFileSync("dist/app.js", "1");\n';

describe("what a project needs before its checks", () => {
  const at = async (files: Record<string, string>) => { const dir = await freshProject("prep"); put(dir, files); return dir; };
  const { ci } = starterConfig({ testScript: false, entries: [] });
  test("nothing without packages or a build script; a byte order mark hides neither", async () => {
    expect(prepOf(await at({}), ci)).toEqual({ install: null, build: null });
    expect(prepOf(await at({ "package.json": `\uFEFF${pkg({ kopi: true, build: "x" })}` }), ci)).toEqual({ install: ["bun", "install"], build: ["bun", "run", "build"] });
    // A pnpm workspace may list no packages at its root.
    expect(prepOf(await at({ "package.json": pkg({}), "pnpm-workspace.yaml": "packages: [web]\n" }), ci, () => true).install?.slice(0, 2)).toEqual(["pnpm", "install"]);
  });
  test("the project's own package manager, by its name or its lock file; bun when it says neither", async () => {
    const own = async (files: Record<string, string>, extra = {}) => prepOf(await at({ "package.json": JSON.stringify({ devDependencies: { a: "1" }, scripts: { build: "next build" }, ...extra }), ...files }), ci, () => true);
    expect(await own({})).toEqual({ install: ["bun", "install"], build: ["bun", "run", "build"] });
    expect(await own({ "package-lock.json": "{}" })).toEqual({ install: ["npm", "install", "--no-audit", "--no-fund"], build: ["npm", "run", "build"] });
    expect((await own({ "yarn.lock": "" })).install).toEqual(["yarn", "install"]);
    expect((await own({ "package-lock.json": "{}" }, { packageManager: "pnpm@9.1.0" })).install).toEqual(["pnpm", "install", "--no-frozen-lockfile", "--config.confirmModulesPurge=false"]);
  });
  test("a package manager this computer does not have: bun installs, leaves no lock file of its own and says so", async () => {
    const p = prepOf(await at({ "package.json": JSON.stringify({ dependencies: { a: "1" }, scripts: { build: "x" } }), "pnpm-lock.yaml": "" }), ci, () => false);
    expect([p.install, p.build]).toEqual([["bun", "install", "--no-save"], ["bun", "run", "build"]]);
    expect(p.note).toStartWith("NOTE This project uses pnpm");
  });
  test("a project whose own checks install or build keeps doing it its own way", async () => {
    const dir = await at({ "package.json": JSON.stringify({ dependencies: { a: "1" }, scripts: { build: "next build", ci: "npm ci && next build", test: "bun test" } }) });
    const install = ["bun", "install"];
    expect(prepOf(dir, [["npm", "ci"], ["npm", "run", "build"]])).toEqual({ install, build: null, own: true });
    expect(prepOf(dir, [["npm", "run", "ci"]])).toEqual({ install, build: null, own: true });
    expect(prepOf(dir, [["bunx", "next", "build"]])).toEqual({ install: ["bun", "install"], build: null });
    expect(prepOf(dir, [["npm", "test"]])).toEqual({ install: ["bun", "install"], build: ["bun", "run", "build"] });
  });
  test("what counts as installing and as building", () => {
    const scripts = { build: "next build", "build:css": "tailwind", ci: "jest", all: "npm run lint && npm run build", lint: "eslint src build", web: "cd web && npm ci && next build", setup: "CI=1 npm ci" }, w = (c: string) => c.split(" ");
    for (const c of ["bun install", "npm ci", "pnpm i", "yarn", "yarn install", "npm ci --registry https://npm.contoh.id", "npm run setup"]) expect([c, installs(w(c), scripts)]).toEqual([c, true]);
    // Not the project's own packages: a tool beside them, another folder's, a script by that name.
    for (const c of ["bun test install", "npm test", "bun run lint", "yarn test", "yarn ci", "npm install -g eslint", "npm install eslint", "npm run web", "npm ci --prefix web"]) expect([c, installs(w(c), scripts)]).toEqual([c, false]);
    for (const c of ["bun run build", "next build", "bunx next build", "yarn build", "npm run all"]) expect([c, builds(w(c), scripts)]).toEqual([c, true]);
    // `bun build` is bun's own bundler, not the script.
    for (const c of ["bun test build", "bun run prebuilt", "bun test", "bun build a.ts", "npm run build:css", "npm run lint", "tsc -p build", "docker build .", "npm run web"]) expect([c, builds(w(c), scripts)]).toEqual([c, false]);
    expect(installs(["sh", "-c", "npm ci && npm test"])).toBe(true);
    expect(installs(["sh", "-c", "cd web && npm ci"])).toBe(false);
  });
  test("more counts for the time it gets", () => {
    for (const [c, kind] of [["npm run build:css", "build"], ["pnpm -r build", "build"], ["npm run web", "install"], ["docker build .", "build"]] as const) expect([c, kindOf(c.split(" "), { "build:css": "tailwind", web: "cd web && npm ci" })?.kind]).toEqual([c, kind]);
    expect(kindOf(["npm", "run", "lint"], { lint: "eslint src build" })).toBeNull();
  });
  test("one that also runs the tests gets the time, not the excuse", () => {
    const scripts = { ci: "npm ci && jest", setup: "npm ci" };
    expect([kindOf(["npm", "run", "ci"], scripts), kindOf(["npm", "run", "setup"], scripts), kindOf(["npm", "test"], {})]).toEqual([{ kind: "install", alone: false }, { kind: "install", alone: true }, null]);
  });
  test("after the starter's placeholder and before everything that runs the project's code", () => {
    expect(withPrep([...ci, ["bun", "test", "./a.test.ts"]], { install: ["bun", "install"], build: ["bun", "run", "build"] })).toEqual([...ci, ["bun", "install"], ["bun", "run", "build"], ["bun", "test", "./a.test.ts"]]);
  });
  test("a project that installs by itself is built after that; the engine's install goes first when the list changed", () => {
    const own = [["git", "diff", "--check"], ["npm", "ci"], ["npm", "test"]], p = { install: ["npm", "install"], build: ["npm", "run", "build"], own: true as const };
    expect(withPrep(own, p).map((c) => c.join(" "))).toEqual(["git diff --check", "npm ci", "npm run build", "npm test"]);
    expect(withPrep(own, p, {}, true).map((c) => c.join(" "))).toEqual(["git diff --check", "npm install", "npm ci", "npm run build", "npm test"]);
  });
});

describe("whose fault an install or a build that did not work is", () => {
  const ran = (out: string, stopped?: "time" | "asked") => ({ exit: 1, out, ms: 1, ...(stopped ? { stopped } : {}) });
  test("no answer from the registry and no time left are this computer's", () => {
    for (const out of ["error: ConnectionRefused downloading package manifest left-pad", "x\nerror: DNSResolveFailed downloading package manifest left-pad", "npm error code ENOTFOUND\nnpm error x", "npm ERR! code ETIMEDOUT", "yarn install v1.22.22\nerror Error: connect ECONNREFUSED 127.0.0.1:9", "YN0001: RequestError: getaddrinfo ENOTFOUND x"]) {
      expect(notItsFault("install", ran(out), 600_000)).toContain("could not be downloaded, twice");
    }
    expect(notItsFault("install", ran("", "time"), 600_000)).toBe("Installing the project's packages took longer than 10 minutes, twice.");
    expect(notItsFault("build", ran("", "time"), 600_000)).toBe("Building the project took longer than 10 minutes.");
  });
  test("a private package is a person's to open: no agent has its key", () => {
    for (const out of ["npm error code E401\nnpm error x", "error: GET https://npm.contoh.id/kopi - 403"]) expect(notItsFault("install", ran(out), 1)).toBe("The project's packages could not be downloaded: the package registry asks for a sign-in.");
    expect(readText(prepStopped(notItsFault("install", ran("npm error code E401"), 1)!)).map((p) => (typeof p === "object" && "key" in p ? p.key : "")).filter(Boolean)).toEqual(["installSignIn", "prepAgain"]);
  });
  test("a package that does not exist, a red build and a person's stop are not", () => {
    expect(notItsFault("install", ran("error: GET https://registry.npmjs.org/tidak-ada - 404"), 600_000)).toBeNull();
    expect(notItsFault("install", ran("npm error code E404"), 600_000)).toBeNull();
    expect(notItsFault("build", ran("connect ECONNREFUSED"), 600_000)).toBeNull();
    expect(notItsFault("install", ran("", "asked"), 600_000)).toBeNull();
  });
  test("a package manager of another version than the project names is a person's to install", () => {
    const why = notItsFault("install", ran('error This project\'s package.json defines "packageManager": "yarn@4.5.0". However the current global version of Yarn is 1.22.22.'), 1)!;
    expect(readText(prepStopped(why)).map((p) => (typeof p === "object" && "key" in p ? p.key : "")).filter(Boolean)).toEqual(["installVersion", "prepAgain"]);
  });
  test("the web reads each sentence in both languages", () => {
    const keys = (t: string) => readText(t).map((p) => (typeof p === "string" ? p.trim() : "key" in p ? p.key : "")).filter(Boolean);
    const all = [notItsFault("install", ran("", "time"), 600_000), notItsFault("build", ran("", "time"), 600_000), notItsFault("install", ran("npm error code ENOTFOUND"), 1)];
    expect(all.map((w) => keys(prepStopped(w!)))).toEqual([["installSlow", "prepAgain"], ["buildSlow", "prepAgain"], ["installOffline", "prepAgain"]]);
  });
});

/** A project made from an empty repository: the starter's settings, and what `files` puts on main. */
async function setup(name: string, script: StubScript, files: Record<string, string> = {}, deploy?: unknown, ci?: string[][]) {
  const dir = await freshProject(name), seen: AgentInput[] = [];
  put(dir, { ".gitignore": "node_modules/\ndist/\n", ...KOPI, ...TEH, ...files, ".aidlc/project.json": JSON.stringify({ ...starterConfig({ testScript: false, entries: [{ name: "lib", dir: true }] }), ...(deploy ? { deploy } : {}), ...(ci ? { ci } : {}) }) });
  await git(dir, "add", "-A");
  await git(dir, "commit", "-q", "-m", "starter");
  const stub = stubAgents(script);
  const engine = new Engine({ dir, home: `${dir}-home`, worktrees: `${dir}-trees`, deployPollMs: 100, agents: { ...stub, builder: (i) => { seen.push(structuredClone({ ...i, signal: undefined, onActivity: undefined })); return stub.builder(i); } } });
  const run = async (): Promise<RunState> => {
    const { id } = await engine.submit(RINA, "Add a farewell message", "Users get a farewell message with their name when they leave.");
    const r = await engine.advance(id);
    if (r.stage !== "g1") return r;
    await engine.decideG1(id, RINA, "approve", "");
    return engine.advance(id);
  };
  const commands = async () => (await engine.since(1, {})).events.filter((e) => e.kind === "command").map((e) => [e.command, e.exit]);
  return { dir, engine, seen, run, commands, base: () => head(dir), cfg: () => readProject(dir), wd: path.join(`${dir}-trees`, "run-1") };
}

describe("a run of a project with packages", () => {
  test("the starter's settings are enough: installed, built, tested, and the lock file is part of the change", async () => {
    const t = await setup("next-like", { builds: [{ "package.json": pkg({ kopi: true, build: "bun build.ts" }), "build.ts": BUILD, "src/kopi.test.ts": USES_KOPI }] }, {});
    const r = await t.run();
    expect([r.stage, r.stage === "parked" ? r.log.at(-1)?.text : ""]).toEqual(["verified", ""]);
    expect((await t.commands()).slice(0, 3)).toEqual([["git diff --check", 0], ["bun install", 0], ["bun run build", 0]]);
    expect((await git(t.dir, "show", "aidlc/run-1:bun.lock")).out).toContain('"kopi"');
    expect((await git(t.dir, "ls-tree", "-r", "--name-only", "aidlc/run-1")).out).not.toMatch(/node_modules|dist/);
  });

  test("a red build goes back to the Software Engineer with what it said", async () => {
    const t = await setup("red-build", { builds: [{ "package.json": pkg({ build: "bun src/build.ts" }), "src/build.ts": 'console.error("tipe salah"); process.exit(1);\n' }, { "src/build.ts": BUILD }] });
    expect((await t.run()).stage).toBe("verified");
    expect(t.seen).toHaveLength(2);
    expect(t.seen[1]!.ci!.commands.at(-1)).toMatchObject({ command: "bun run build", exit: 1 });
    expect(t.seen[1]!.ci!.commands.at(-1)!.tail).toContain("tipe salah");
  });

  test("a build main already had broken holds nobody up: it is said, and the tests still run", async () => {
    const t = await setup("old-red-build", { builds: [{ "src/kopi.test.ts": USES_KOPI, "package.json": pkg({ kopi: true, teh: true, build: "bun src/build.ts" }) }] },
      { "package.json": pkg({ kopi: true, build: "bun src/build.ts" }), "src/build.ts": 'console.error("perlu kunci"); process.exit(1);\n' });
    expect((await t.run()).stage).toBe("verified");
    expect(t.seen).toHaveLength(1);
    const events = (await t.engine.since(1, {})).events.filter((e) => e.kind === "command");
    expect(events.find((e) => e.command === "bun run build")!.text).toContain("NOTE The build failed before this change too, in the same way, so no fault of it.");
    expect(events.at(-1)!.command).toContain("src/kopi.test.ts");
    // The packages are this change's again, not those of the version it was compared with.
    expect((await git(t.dir, "show", "aidlc/run-1:bun.lock")).out).toContain('"teh"');
  });

  test("a start command that installs exactly what the lock file says gets the new one, before it is on the branch", async () => {
    const START = `const i = Bun.spawnSync([process.execPath, "install", "--frozen-lockfile"], { stdout: "inherit", stderr: "inherit" });
if (!i.success) process.exit(1);
Bun.serve({ hostname: process.env.HOST ?? "127.0.0.1", port: Number(process.env.PORT), fetch: () => new Response("ok") });
`;
    const t = await setup("frozen", { builds: [{ "package.json": pkg({ kopi: true, teh: true }) }] }, { "package.json": pkg({ kopi: true }), "src/start.ts": START }, { preview: { command: ["bun", "src/start.ts"], health: "/" } });
    // main holds the lock file of its own list.
    expect(Bun.spawnSync([process.execPath, "install"], { cwd: t.dir, stdout: "ignore", stderr: "ignore" }).success).toBe(true);
    await git(t.dir, "add", "-A"); await git(t.dir, "commit", "-q", "-m", "lock file");
    const r = await t.run(), events = (await t.engine.since(1, {})).events.filter((e) => e.kind === "command");
    expect([r.stage, events.filter((e) => e.exit !== 0).map((e) => e.text)]).toEqual(["verified", []]);
    expect(t.seen).toHaveLength(1);
  });
});

describe("the time an install gets", () => {
  test("five times what a test gets, and one more try; then the run stops without blaming the change", async () => {
    const dir = await freshProject("slow-install"), at = await head(dir);
    // The project's own way to install, behind a program that takes its time: `npm ci` is never reached.
    put(dir, {
      "package.json": JSON.stringify({ scripts: { setup: "bun wait.ts && npm ci" } }),
      "wait.ts": 'import { appendFileSync } from "node:fs";\nappendFileSync("tries.txt", "x");\nawait Bun.sleep(60_000);\n',
    });
    const cfg = { ...(await readProject(dir)), ci: [["bun", "run", "setup"], ["bun", "-e", "0"]] };
    const ci = await runChecks(dir, cfg, prepOf(dir, cfg.ci), { base: at, head: at, limitMs: 400 });
    expect([ci.pass, ci.commands.length]).toEqual([false, 1]);
    expect(ci.broken).toContain("Installing the project's packages took longer than");
    expect(readFileSync(path.join(dir, "tries.txt"), "utf8")).toBe("xx");
    expect(ci.ms).toBeGreaterThanOrEqual(4_000);
  });
  test("a run whose packages cannot be downloaded waits for a person, and goes on from its checks: no try of the Software Engineer is used", async () => {
    // Its own install says what bun says without a network, until the file is there.
    const INSTALL = 'if (!(await Bun.file(process.argv[1]!.replace(/-trees.*/, "-online")).exists())) { console.error("error: ConnectionRefused downloading package manifest kopi"); process.exit(1); }\n';
    const t = await setup("offline", {}, { "package.json": JSON.stringify({ name: "aidlc-sample", private: true, type: "module", scripts: { setup: "bun src/net.ts && bun install" } }), "src/net.ts": INSTALL }, undefined, [["bun", "run", "setup"]]);
    const r = await t.run();
    expect([r.stage, r.parkCause, r.ci, t.seen.length]).toEqual(["parked", "stepFailed", 0, 1]);
    expect(r.log.map((e) => e.text)).toContain("The project's packages could not be downloaded, twice: this computer did not reach the package registry. That is no fault of the change: resume the run to try again.");
    writeFileSync(`${t.dir}-online`, "");
    await t.engine.decideParked(1, { person: "Sari", role: "Admin" }, "resume", "The network is back.");
    const on = await t.engine.advance(1);
    expect([on.stage, on.ci, t.seen.length]).toEqual(["verified", 0, 1]);
  });
});

describe("rounds after the first", () => {
  /** A project with its lock file on main, and rounds of the checks on it as the engine runs them. */
  async function rounds(name: string, ci: string[][], files: Record<string, string>) {
    const dir = await freshProject(name);
    put(dir, { ".gitignore": "node_modules/\ndist/\n", ...KOPI, ...TEH, ...files });
    expect(Bun.spawnSync([process.execPath, "install"], { cwd: dir, stdout: "ignore", stderr: "ignore" }).success).toBe(true);
    const commit = async () => { await git(dir, "add", "-A"); await git(dir, "commit", "-q", "--allow-empty", "-m", "x"); return head(dir); };
    const base = await commit(), cfg = { ...(await readProject(dir)), ci };
    return { dir, base, round: async (change: Record<string, string>) => {
      put(dir, change);
      const at = await commit(), r = await runChecks(dir, cfg, prepOf(dir, cfg.ci), { base, head: at, own: true });
      await afterChecks(dir, base, at, r.pass);
      return r;
    } };
  }
  const NEEDS_TEH = `import teh from ${JSON.stringify("teh")};\nif (teh !== "melati") process.exit(1);\n`;
  const ran = (r: { commands: { command: string; exit: number }[] }) => r.commands.map((c) => [c.command, c.exit]);

  test("a project that takes its lock file as it is gets a new package, built after its own install, and the new lock file stays", async () => {
    const t = await rounds("own-frozen", [["bun", "install", "--frozen-lockfile"], ["bun", "-e", "0"]], { "package.json": pkg({ kopi: true, build: "bun b.ts" }), "b.ts": "" });
    expect(ran(await t.round({}))).toEqual([["bun install --frozen-lockfile", 0], ["bun run build", 0], ["bun -e 0", 0]]);
    expect(ran(await t.round({ "package.json": pkg({ kopi: true, teh: true, build: "bun b.ts" }), "b.ts": NEEDS_TEH }))).toEqual([["bun install", 0], ["bun install --frozen-lockfile", 0], ["bun run build", 0], ["bun -e 0", 0]]);
    expect(readFileSync(path.join(t.dir, "bun.lock"), "utf8")).toContain('"teh"');
  });
  test("a build this change broke is red also where the project installs by itself", async () => {
    const t = await rounds("own-broken", [["bun", "install"], ["bun", "-e", "0"]], { "package.json": pkg({ kopi: true, build: "bun b.ts" }), "b.ts": `import ${JSON.stringify("kopi")};\n` });
    await rm(path.join(t.dir, "node_modules"), { recursive: true, force: true });
    expect(ran(await t.round({ "b.ts": "process.exit(1);\n" }))).toEqual([["bun install", 0], ["bun run build", 1]]);
  });
  test("a package the list no longer names is gone: code that still needs it does not pass", async () => {
    const t = await rounds("dropped", [["bun", "b.ts"]], { "package.json": pkg({ kopi: true, teh: true }), "b.ts": NEEDS_TEH });
    expect((await t.round({})).pass).toBe(true);
    const kept = path.join(t.dir, "node_modules", "tanda");
    writeFileSync(kept, "");
    expect((await t.round({ "catatan.txt": "x" })).pass).toBe(true);
    expect(existsSync(kept)).toBe(true); // The same list: nothing is installed anew.
    const r = await t.round({ "package.json": pkg({ kopi: true }) });
    expect([r.pass, r.commands.at(-1)!.tail]).toEqual([false, expect.stringContaining("teh")]);
  });
  test("a package.json this change broke is red and says why; one that was so before holds nobody up", async () => {
    const t = await rounds("rusak", [["bun", "-e", "0"]], { "package.json": pkg({ kopi: true }) });
    const r = await t.round({ "package.json": '{ "name": "x", }' });
    expect([ran(r), r.commands[0]!.tail]).toEqual([[["read package.json", 1]], expect.stringContaining("package.json is not valid JSON")]);
    const at = await head(t.dir), cfg = { ...(await readProject(t.dir)), ci: [["bun", "-e", "0"]] };
    expect((await runChecks(t.dir, cfg, prepOf(t.dir, cfg.ci), { base: at, head: at, own: true })).pass).toBe(true);
  });
  test("a package added in one part of a repository brings the shared lock file at its root along", async () => {
    const root = JSON.stringify({ name: "r", private: true, workspaces: ["parts/*"] }), web = (deps: object) => JSON.stringify({ name: "web", version: "1.0.0", dependencies: deps });
    const t = await rounds("workspaces", [["bun", "-e", "0"]], { "package.json": root, "parts/web/package.json": web({}) });
    expect((await t.round({ "parts/web/package.json": web({ teh: "file:../../lib/teh" }) })).pass).toBe(true);
    expect(readFileSync(path.join(t.dir, "bun.lock"), "utf8")).toContain('"teh"');
  });
});

describe("the version the app is started from", () => {
  test("is the change itself when its package list did not change, and holds the new lock file when it did", async () => {
    const dir = await freshProject("with-locks"), base = await head(dir);
    put(dir, { "bun.lock": "baru", "catatan.txt": "x" });
    expect(await withLocks(dir, base, base)).toBe(base);
    put(dir, { "package.json": pkg({ kopi: true }) });
    await git(dir, "add", "package.json"); await git(dir, "commit", "-q", "-m", "list");
    const at = await head(dir), sha = await withLocks(dir, base, at);
    expect(sha).not.toBe(at);
    expect((await git(dir, "diff", "--name-only", at, sha)).out.trim()).toBe("bun.lock");
    // Nothing moved: neither the branch, nor the index, nor the files.
    expect([await head(dir), (await git(dir, "diff", "--cached", "--name-only")).out.trim(), existsSync(path.join(dir, "catatan.txt"))]).toEqual([at, "", true]);
  });
});
