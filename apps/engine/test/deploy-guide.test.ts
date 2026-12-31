import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deployOf, previewOf } from "@starterkit/shared/aidlc/deploy";
import { newRun } from "@starterkit/shared/aidlc/run";
import type { AgentInput } from "../src/agents";
import { deployGuide, placeDeployGuide, removeDeployGuide } from "../src/deploy-guide";
import { git } from "../src/git";
import { ownPorts } from "../src/ports";
import { sh, stopPid } from "../src/proc";
import type { PromptRole } from "../src/prompts";
import { stand } from "./app-tools";
import { freshProject } from "./helpers";

/** What agents are told about deploy settings. Its examples are not only read: they run here. */
setDefaultTimeout(300_000);
const servers = new Set<number>();
afterAll(async () => { for (const pid of servers) await stopPid(pid); });

/** The examples of a kind, in the order of the guide. */
const examples = (guide: string, kind: string) => [...guide.matchAll(new RegExp(`^\`\`\`${kind}\\n([\\s\\S]*?)^\`\`\`$`, "gm"))].map((m) => m[1]!);
const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
/** A page as a small project has it, with the guide for it. */
async function page(name: string, deploy?: unknown) {
  const dir = await freshProject(`guide-${name}`), ports = { dir: `${dir}-home/ports`, project: name }, file = path.join(dir, ".aidlc/project.json");
  put(dir, { "index.html": "<!doctype html><title>Tasks</title><h1>Tasks</h1>", "src/app.js": "console.log(1)", ".env": "KEY=1", "notes/plan.txt": "not for the page" });
  if (deploy !== undefined) writeFileSync(file, `${JSON.stringify({ ...(JSON.parse(readFileSync(file, "utf8")) as object), deploy }, null, 2)}\n`);
  await git(dir, "add", "-A", "-f");
  await git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "page");
  return { dir, ports, file, guide: await deployGuide(dir, ports) };
}
const withDeploy = (file: string, guide: string) => `${JSON.stringify({ ...(JSON.parse(readFileSync(file, "utf8")) as object), ...(JSON.parse(examples(guide, "json")[0]!) as object) }, null, 2)}\n`;
/** Starts a script of the project as the Orchestrator does and waits for its health. */
async function serve(dir: string, script: string, PATH?: string) {
  const port = 30_000 + Math.floor(Math.random() * 9_000), app = Bun.spawn([process.execPath, script], { cwd: dir, env: { ...process.env, ...(PATH ? { PATH: `${PATH}${path.delimiter}${process.env.PATH}`, AIDLC_RUN_ID: "1" } : {}), PORT: String(port), HOST: "127.0.0.1" }, stdout: "pipe", stderr: "pipe" });
  servers.add(app.pid);
  const get = async (at: string) => { const r = await fetch(`http://127.0.0.1:${port}${at}`, { redirect: "manual" }); return { status: r.status, text: await r.text(), to: r.headers.get("location"), type: r.headers.get("content-type") }; };
  for (let i = 0; i < 300 && !(await get("/health").then((r) => r.status === 200, () => false)); i++) await Bun.sleep(100);
  // As the guide's own test stops it: the server the start script started ends with it.
  return { get, stop: async () => { app.kill(); await app.exited; servers.delete(app.pid); return get("/").then(() => "still answers", () => "stopped"); } };
}

describe("the deploy guide's examples", () => {
  test("the settings are valid, name this project's own two ports, and give each server the same command", async () => {
    const p = await page("settings"), own = ownPorts(p.ports), { deploy } = JSON.parse(examples(p.guide, "json")[0]!) as { deploy: unknown };
    const all = deployOf(deploy), each = previewOf(deploy);
    if (!all?.ok || !each?.ok) throw new Error(JSON.stringify([all, each]));
    expect([all.deploy.staging.health, all.deploy.production.health]).toEqual([`http://127.0.0.1:${own.staging}/health`, `http://127.0.0.1:${own.production}/health`]);
    expect([all.deploy.staging.command, all.deploy.production.command]).toEqual([each.preview.command, each.preview.command]);
    expect(p.guide).not.toContain("{{");
  });

  test("the page server and the acceptance test work as they stand, and the test fails without the settings or the server", async () => {
    const p = await page("page"), all = examples(p.guide, "ts"), server = all[0]!, check = all.at(-1)!, TEST = "test/acceptance/run-1.accept.test.ts";
    const run = () => sh([process.execPath, "test", `./${TEST}`], p.dir, 60_000);
    put(p.dir, { [TEST]: check });
    expect((await run()).exit).not.toBe(0);
    writeFileSync(p.file, withDeploy(p.file, p.guide));
    expect((await run()).exit).not.toBe(0);
    put(p.dir, { "src/serve.ts": server });
    const green = await run();
    expect(green.out).toContain("1 pass");
    expect(green.exit).toBe(0);
  });

  test("the page server gives out the pages and nothing else of the project", async () => {
    const p = await page("files");
    writeFileSync(p.file, withDeploy(p.file, p.guide));
    put(p.dir, { "src/serve.ts": examples(p.guide, "ts")[0]!, "src/shop/index.html": "<h1>Shop</h1>", "src/a b.html": "<h1>Space</h1>", "node_modules/x/x.js": "0", "test/page.html": "<h1>Test</h1>" });
    const app = await serve(p.dir, "src/serve.ts");
    try {
      expect(await app.get("/")).toMatchObject({ status: 302, to: "/index.html" });
      expect(await app.get("/index.html")).toMatchObject({ status: 200, text: expect.stringContaining("<h1>Tasks</h1>"), type: expect.stringContaining("text/html") });
      expect([(await app.get("/src/app.js")).type, (await app.get("/src/shop/")).text, (await app.get("/src/a%20b.html")).text]).toEqual([expect.stringContaining("javascript"), "<h1>Shop</h1>", "<h1>Space</h1>"]);
      const no = ["/.env", "/.aidlc/project.json", "/AIDLC~1/project.json", "/.git/config", "/src/serve.ts", "/notes/plan.txt", "/test/page.html", "/node_modules/x/x.js", "/package.json", "/src", "/%2e%2e/x.js", "/..%5cx.js", "/%", "/INDEX.HTML"];
      expect(await Promise.all(no.map(async (at) => [at, (await app.get(at)).status]))).toEqual(no.map((at) => [at, 404]));
    } finally { await app.stop(); }
  });

  test("the start script installs and builds in a clean checkout, then starts the app with the packages it installed", async () => {
    const p = await page("build");
    put(p.dir, {
      "vendor/hello/package.json": JSON.stringify({ name: "hello", version: "1.0.0", main: "index.js" }), "vendor/hello/index.js": "exports.hello = () => 'installed';",
      "package.json": JSON.stringify({ name: "app", scripts: { build: "bun src/build.ts" }, dependencies: { hello: "file:./vendor/hello" } }),
      "src/build.ts": 'require("node:fs").writeFileSync("built.txt", "built");',
      "src/server.ts": `import { hello } from ${JSON.stringify("hello")};\nimport { readFileSync } from "node:fs";\nBun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), fetch: () => new Response(hello() + " and " + readFileSync("built.txt", "utf8")) });`,
      "src/start.ts": examples(p.guide, "ts")[1]!,
    });
    expect((await sh([process.execPath, "install", "--lockfile-only"], p.dir, 60_000)).exit).toBe(0);
    expect([existsSync(path.join(p.dir, "node_modules")), existsSync(path.join(p.dir, "built.txt"))]).toEqual([false, false]);
    const app = await serve(p.dir, "src/start.ts");
    let after = "";
    try { expect((await app.get("/")).text).toBe("installed and built"); } finally { after = await app.stop(); }
    expect(after).toBe("stopped");
  });
});

describe("the preview of an app for phones", () => {
  test("builds the web version, answers every screen's address, and shows a wide window a frame as large as a phone", async () => {
    const p = await page("phone");
    put(p.dir, {
      "package.json": JSON.stringify({ name: "app", scripts: { build: "bun build.ts" } }), "scripts/preview.ts": examples(p.guide, "ts")[2]!,
      "build.ts": 'const { mkdirSync, writeFileSync } = require("node:fs"); mkdirSync("dist/js", { recursive: true }); writeFileSync("dist/index.html", \'<html><head><meta name="viewport" content="width=device-width"></head><body>App</body></html>\'); writeFileSync("dist/js/a.js", "1");',
    });
    const app = await serve(p.dir, "scripts/preview.ts");
    try {
      const home = await app.get("/");
      expect(home).toMatchObject({ status: 200, type: expect.stringContaining("text/html") });
      // After the page's own width, or a phone would count as a wide window.
      expect(home.text.indexOf("/phone-frame")).toBeGreaterThan(home.text.indexOf("viewport"));
      expect((await app.get("/jobs/5")).text).toBe(home.text);
      expect((await app.get("/phone-frame?%2Fjobs%2F5")).text).toContain('width="390" height="844"');
      expect([(await app.get("/js/a.js")).status, (await app.get("/js/b.js")).status, (await app.get("/package.json")).status]).toEqual([200, 404, 404]);
    } finally { await app.stop(); }
    expect(previewOf({ preview: { command: ["bun", "scripts/preview.ts"], health: "/health" }, healthTimeoutSec: 600 })).toMatchObject({ ok: true });
  });
});

describe("the preview of an app in Flutter", () => {
  test("builds its web version with example data and without Google's servers, and shows a wide window a phone", async () => {
    const p = await page("flutter"), script = examples(p.guide, "ts")[3]!;
    expect(script).toContain("flutter");
    put(p.dir, { "tool/preview.ts": script });
    const tools = stand(p.dir, ["flutter"], { build: { files: { "build/web/index.html": "<html><head></head><body>App</body></html>", "build/web/main.dart.js": "1" } } });
    const app = await serve(p.dir, "tool/preview.ts", tools.env.PATH);
    try {
      const home = await app.get("/");
      expect([home.status, home.text.includes("/phone-frame"), (await app.get("/jobs/5")).text === home.text]).toEqual([200, true, true]);
      expect([(await app.get("/main.dart.js")).status, (await app.get("/assets/none.json")).status, (await app.get("/phone-frame")).text.includes('width="390" height="844"')]).toEqual([200, 404, true]);
    } finally { await app.stop(); }
    expect(tools.calls().map((c) => c.args)).toEqual([["pub", "get", "--offline"], ["build", "web", "--release", "--no-web-resources-cdn", "--dart-define=EXAMPLE_DATA=true", "--no-pub"]]);
  });
});

describe("what the guide says of this project", () => {
  const valid = (staging: number, production: number) => ({
    staging: { command: ["bun", "src/serve.ts"], health: `http://127.0.0.1:${staging}/health` }, production: { command: ["bun", "src/serve.ts"], health: `http://127.0.0.1:${production}/health` },
  });
  const said = (guide: string) => /## This project now\n\n(.*)\n/.exec(guide)?.[1];

  test("no settings, a server per request only, settings that work, settings that do not", async () => {
    expect(said((await page("none")).guide)).toBe("Main has no deploy settings yet.");
    expect(said((await page("each", { preview: { command: ["bun", "src/serve.ts"], health: "/health" } })).guide)).toStartWith("Main has `preview` only:");
    expect(said((await page("set", valid(4801, 4802))).guide)).toStartWith("Main has deploy settings, and they are valid.");
    expect(said((await page("typo", { ...valid(4801, 4802), rolback: { command: ["x"] } })).guide)).toBe(
      "Main has deploy settings, but they are not valid: .aidlc/project.json: deploy.rolback is not a deploy setting. Repair that and keep the rest.");
    expect(said((await page("typo-each", { ...valid(4801, 4802), preview: { command: ["bun"], health: "health" } })).guide)).toContain("they are not valid: .aidlc/project.json: deploy.preview.health must be a path");
  });

  test("a project whose app has its addresses keeps them in the example", async () => {
    const { deploy } = JSON.parse(examples((await page("keeps", valid(4801, 4802))).guide, "json")[0]!) as { deploy: { staging: { health: string }; production: { health: string } } };
    expect([deploy.staging.health, deploy.production.health]).toEqual(["http://127.0.0.1:4801/health", "http://127.0.0.1:4802/health"]);
  });
});

describe("who gets the guide", () => {
  const input = (dir: string, o: Partial<AgentInput> = {}, light = false): AgentInput => {
    const run = newRun({ id: 7, title: "Set up deploy", text: "Set up deploy for this project.", requester: "Rina", at: 0 });
    return { run: light ? { ...run, triage: { path: "light" } as never } : run, dir, runDir: ".aidlc/runs/7/", attempt: 1, findings: [], ci: null, ports: { dir: `${dir}-home/ports`, project: "who" }, ...o };
  };
  const SETTINGS = "diff --git a/.aidlc/project.json b/.aidlc/project.json\n+  \"deploy\": {}\n", OTHER = "diff --git a/src/app.js b/src/app.js\n+// reads .aidlc/project.json\n";

  test("whoever plans and builds on the full path, and whoever judges a change of the settings; it is gone after the call", async () => {
    const { dir } = await page("who");
    const got = async (role: PromptRole, i: AgentInput) => { const at = await placeDeployGuide(role, i), there = existsSync(path.join(dir, ".aidlc/runs/7/deploy-guide.md")); removeDeployGuide(i); return at === null ? there : at; };
    const AT = ".aidlc/runs/7/deploy-guide.md";
    for (const role of ["planner", "planCheck", "architect", "builder"] as const) expect([role, await got(role, input(dir))]).toEqual([role, AT]);
    for (const role of ["qa", "security"] as const) expect([role, await got(role, input(dir, { diff: SETTINGS })), await got(role, input(dir, { diff: OTHER })), await got(role, input(dir))]).toEqual([role, AT, false, false]);
    // Git writes these paths without a/ and b/, or with other letters, where the person's own git is set so.
    expect(await got("qa", input(dir, { diff: "diff --git .aidlc/project.json .aidlc/project.json\n" }))).toBe(AT);
    expect([await got("designer", input(dir)), await got("builder", input(dir, {}, true)), await got("planner", input(dir, { ports: undefined }))]).toEqual([false, false, false]);
    expect(existsSync(path.join(dir, AT))).toBe(false);
  });
});
