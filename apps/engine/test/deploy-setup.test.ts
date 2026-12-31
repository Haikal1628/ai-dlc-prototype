import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readText } from "@starterkit/shared/aidlc/event-texts";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import type { AgentInput, Agents } from "../src/agents";
import { previewDir, readPreviewSlot } from "../src/deploy";
import { checkDeploy, deployStopped } from "../src/deploy-check";
import { deployGuide } from "../src/deploy-guide";
import { Engine } from "../src/engine";
import { git, head } from "../src/git";
import { ownPorts } from "../src/ports";
import { alive } from "../src/proc";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/**
 * Deploy settings are set up by an ordinary request (kontrak G3 section 9), and they count from the next one on. So the
 * engine tries them before QA and a person see them: a project whose app cannot start this way must not find out later.
 */
setDefaultTimeout(120_000);
afterAll(stopServers, 120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" }, DIMAS: Viewer = { person: "Dimas", role: "Approver" }, ANA: Viewer = { person: "Ana", role: "Admin" };
const FILE = ".aidlc/project.json";
const serve = (body: string) => `const port = Number(process.env.PORT), hostname = process.env.HOST;\n${body}\n`;
const APP = serve('Bun.serve({ hostname, port, fetch: (req) => new Response(new URL(req.url).pathname === "/health" ? "ok" : "the app") });');

/** A package that is only in the folder an agent works in: git leaves it out, and no one has published one of this name. */
const ABSENT = "aidlc-not-published", needsIt = `require(${JSON.stringify(ABSENT)});\n${APP}`, itsFile = `node_modules/${ABSENT}/index.js`;

const put = (dir: string, files: Record<string, string>) => {
  for (const [f, text] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); }
};
const commit = async (dir: string, message: string) => { await git(dir, "add", "-A"); await git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "--allow-empty", "-qm", message); return head(dir); };
const settings = (dir: string, deploy: unknown) => {
  const { deploy: _, ...rest } = JSON.parse(readFileSync(path.join(dir, FILE), "utf8")) as Record<string, unknown>;
  return `${JSON.stringify(deploy === undefined ? rest : { ...rest, deploy }, null, 2)}\n`;
};

describe("trying new deploy settings", () => {
  const BUN = ["bun", "src/serve.ts"];
  /** A project, and what a change of its settings (and files) is told. */
  async function tried(name: string, make: (ports: { staging: number; production: number }) => unknown, o: { files?: Record<string, string>; before?: unknown; signal?: AbortSignal; networks?: string[]; claim?: number } = {}) {
    const dir = await freshProject(`setup-${name}`), home = `${dir}-home`, ports = { dir: path.join(home, "ports"), project: name }, own = ownPorts(ports);
    if (o.claim !== undefined) writeFileSync(path.join(ports.dir, String(o.claim)), "clinic");
    if (o.before !== undefined) put(dir, { [FILE]: settings(dir, o.before) });
    const base = await commit(dir, "before");
    put(dir, { [FILE]: settings(dir, make(own)), "src/serve.ts": APP, ...o.files });
    const r = await checkDeploy({ repo: dir, base, head: await commit(dir, "deploy settings"), id: 7, home, ports, pollMs: 100, networks: o.networks ?? [], signal: o.signal });
    // Whatever it found, nothing of the try is left: no process, no folder, no record.
    expect(readPreviewSlot(home, 7)).toBeNull();
    expect(existsSync(path.join(previewDir(home), "run-7"))).toBe(false);
    return { r, tail: r?.command.tail ?? "", exit: r?.command.exit, own, dir, home };
  }
  const three = (command: string[], own: { staging: number; production: number }, more: object = {}) => ({
    preview: { command, health: "/health" }, staging: { command, health: `http://127.0.0.1:${own.staging}/health` }, production: { command, health: `http://127.0.0.1:${own.production}/health` }, healthTimeoutSec: 20, ...more,
  });

  test("settings that work: the app started once, from a clean checkout, and the line says so", async () => {
    const t = await tried("works", (own) => three(BUN, own));
    expect(t.r).toMatchObject({ command: { command: "deploy check (bun src/serve.ts)", exit: 0 } });
    expect(t.r!.broken).toBeUndefined();
    expect(t.tail).toBe('"bun src/serve.ts" started the app from a clean checkout, and /health answered.');
  });

  test("what the try cannot settle is a note: the first page, the live app's own command and keys, a rollback", async () => {
    const t = await tried("notes", (own) => ({ ...three(BUN, own), production: { command: ["bun", "src/serve.ts", "--live"], health: `http://127.0.0.1:${own.production}/health`, secrets: ["SMTP_PASSWORD"] }, rollback: { command: ["bun", "src/back.ts"] } }),
      { files: { "src/serve.ts": serve('Bun.serve({ hostname, port, fetch: (req) => new URL(req.url).pathname === "/health" ? new Response("ok") : new Response("no", { status: 404 }) });') } });
    expect(t.exit).toBe(0);
    expect(t.tail.split("\n").slice(1)).toEqual([
      "NOTE The first page (/) answered 404: people open the app there.",
      'NOTE The live app starts with another command, "bun src/serve.ts --live". It runs for the first time when a person releases a version.',
      "NOTE Only the live app gets SMTP_PASSWORD. A person fills in the value before the first release.",
      "NOTE The rollback command was not run.",
    ]);
  });

  test("a command that fails, one that ends, one that ignores PORT: each is a problem in words, and nothing is left running", async () => {
    const fails = await tried("fails", (own) => three(BUN, own), { files: { "src/serve.ts": 'console.log("no database"); process.exit(1);' } });
    expect(fails.exit).toBe(1);
    // What the program said comes first: the log keeps the end of a long text, and that has to be the problem.
    expect(fails.tail).toBe('The last lines of "bun src/serve.ts":\nno database\nPROBLEM "bun src/serve.ts" did not start the app from a clean checkout. bun src/serve.ts exited with code 1.');
    // A script that starts the server in the background and ends. On Windows only a detached one outlives it.
    const child = 'require("node:child_process").spawn(process.execPath, ["src/app.ts"], { detached: process.platform === "win32", stdio: "ignore" }).unref();';
    const ends = await tried("ends", (own) => three(BUN, own), { files: { "src/serve.ts": child, "src/app.ts": `require("node:fs").writeFileSync("../../app.pid", String(process.pid));\n${APP}setTimeout(() => process.exit(0), 60_000);` } });
    expect(ends.exit).toBe(1);
    expect(ends.tail).toContain("Its command ended: a test server must keep running");
    expect(alive(Number(readFileSync(path.join(ends.home, "app.pid"), "utf8")))).toBe(false);
    const port = await tried("port", (own) => ({ ...three(BUN, own), healthTimeoutSec: 2 }), { files: { "src/serve.ts": "setInterval(() => {}, 1000);" } });
    expect(port.exit).toBe(1);
    expect(port.tail).toContain("/health did not answer within 2 seconds. The app has to listen on the port in PORT and the address in HOST.");
    const sick = await tried("sick", (own) => ({ ...three(BUN, own), healthTimeoutSec: 2 }), { files: { "src/serve.ts": serve('Bun.serve({ hostname, port, fetch: () => new Response("no database", { status: 503 }) });') } });
    expect([sick.exit, sick.tail]).toEqual([1, expect.stringContaining("/health answered 503, not 200, within 2 seconds.")]);
  });

  test("a package the project needs is not in a clean checkout, so a command that does not install it fails here", async () => {
    const t = await tried("packages", (own) => three(BUN, own), { files: { ".gitignore": "node_modules/\n", [itsFile]: "module.exports = 1;", "src/serve.ts": needsIt } });
    expect([t.exit, t.tail]).toEqual([1, expect.stringContaining("Cannot find")]);
  });

  test("a format that does not hold is said before anything starts", async () => {
    const t = await tried("typo", (own) => three(BUN, own, { rolback: { command: ["x"] } }));
    expect([t.exit, t.tail, t.r!.command.command]).toEqual([1, "PROBLEM .aidlc/project.json: deploy.rolback is not a deploy setting.", "deploy check"]);
  });

  test("another project's port, or one another program uses, is refused with this project's own two; a free one it chose is not", async () => {
    const other = await tried("other", () => three(BUN, { staging: 14_200, production: 14_201 }), { claim: 14_200 });
    expect([other.exit, other.tail.split("\n")[0]]).toEqual([1, `PROBLEM Port 14200 for the test server is another project's on this computer. This project's own ports are ${other.own.staging} for the test server and ${other.own.production} for the live app.`]);
    const app = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("something else") });
    try {
      const used = await tried("used", (own) => three(BUN, { staging: own.staging, production: app.port! }));
      expect([used.exit, used.tail]).toEqual([1, expect.stringContaining(`PROBLEM Port ${app.port} for the live app is in use by another program on this computer.`)]);
      // The project's settings named that port before: its own app answers there.
      const own = await tried("own", (o) => three(BUN, { staging: o.staging, production: app.port! }), { before: three(["bun", "old.ts"], { staging: 1, production: app.port! }) });
      expect(own.exit).toBe(0);
    } finally { await app.stop(true); }
    expect((await tried("chose", () => three(BUN, { staging: 14_300, production: 14_301 }))).exit).toBe(0);
  });

  // Not on macOS, which has no second address of this computer to try it with. Never a real network address: a test opens nothing to others.
  test.skipIf(process.platform === "darwin")("an app that listens on more than HOST is a problem: others on the network could open it", async () => {
    const t = await tried("wide", (own) => three(BUN, own), { networks: ["127.0.0.2"], files: { "src/serve.ts": `${APP}Bun.serve({ hostname: "127.0.0.2", port, fetch: () => new Response("the app") });` } });
    expect([t.exit, t.tail]).toEqual([1, expect.stringContaining("PROBLEM The app also answers on this computer's network address")]);
    expect((await tried("narrow", (own) => three(BUN, own), { networks: ["127.0.0.2"] })).exit).toBe(0);
  });

  test("a live address that does not answer on the same app is found here, not at the first release", async () => {
    const t = await tried("live", (own) => ({ ...three(BUN, own), production: { command: BUN, health: `http://127.0.0.1:${own.production}/healthz` } }),
      { files: { "src/serve.ts": serve('Bun.serve({ hostname, port, fetch: (req) => new URL(req.url).pathname === "/health" ? new Response("ok") : new Response("no", { status: 404 }) });') } });
    expect([t.exit, t.tail]).toEqual([1, expect.stringContaining("PROBLEM The live app's health address, /healthz, did not answer with 200.")]);
  });

  test("nothing to try: the settings did not change, or the change takes them away", async () => {
    const same = { preview: { command: BUN, health: "/health" } };
    expect((await tried("same", () => same, { before: same })).r).toBeNull();
    expect((await tried("gone", () => undefined, { before: same })).r).toBeNull();
  });

  test("a person stops the work: the server goes with it, well before its time is up", async () => {
    const stop = new AbortController(), t0 = Date.now();
    setTimeout(() => stop.abort(), 3_000);
    await tried("stopped", (own) => ({ ...three(BUN, own), healthTimeoutSec: 90 }), { files: { "src/serve.ts": "setInterval(() => {}, 1000);" }, signal: stop.signal });
    expect(Date.now() - t0).toBeLessThan(45_000);
  });

  test("it cannot be tried here: that is said as such, never as a fault of the change", async () => {
    const dir = await freshProject("setup-broken"), home = `${dir}-home`, ports = { dir: path.join(home, "ports"), project: "broken" }, base = await commit(dir, "before");
    put(dir, { [FILE]: settings(dir, three(BUN, ownPorts(ports))), "src/serve.ts": APP });
    writeFileSync(previewDir(home), "not a folder");
    const r = await checkDeploy({ repo: dir, base, head: await commit(dir, "deploy settings"), id: 7, home, ports, pollMs: 100, networks: [] });
    expect([r!.command.exit, typeof r!.broken]).toEqual([3, "string"]);
    expect(readText(deployStopped(r!.broken!)).map((p) => (typeof p === "string" ? p.trim() : "key" in p ? p.key : "")).filter(Boolean)).toEqual(["deployUntried", "checkSaid", "checkAgain"]);
  });
});

describe("a project from no deploy settings to a live app", () => {
  const TASK = { title: "Set up deploy for this project", text: "Set up deploy for this project: a test server after each approved request, then live." };
  async function project(name: string) {
    const dir = await freshProject(`setup-run-${name}`), home = `${dir}-home`, ports = { dir: `${home}-ports`, project: name };
    put(dir, { "index.html": "<!doctype html><title>Tasks</title><h1>Tasks</h1>", ".gitignore": "node_modules/\n" });
    await commit(dir, "a page");
    const guide = await deployGuide(dir, ports), examples = (kind: string) => [...guide.matchAll(new RegExp(`^\`\`\`${kind}\\n([\\s\\S]*?)^\`\`\`$`, "gm"))].map((m) => m[1]!);
    const { deploy } = JSON.parse(examples("json")[0]!) as { deploy: Record<string, unknown> }, its = examples("ts"), server = its[0]!, check = its.find((x) => x.includes("bun:test"))!;
    const seen: AgentInput[] = [];
    /** Agents that follow the guide: its test as the plan's acceptance test, then its settings and its server. */
    const engine = (script: StubScript) => {
      const stub = stubAgents(script), agents: Agents = {
        ...stub,
        async planner(i) { const out = await stub.planner(i); put(dir, { [`test/acceptance/run-${i.run.id}.accept.test.ts`]: check }); return out; },
        async qa(i) { seen.push(i); return stub.qa(i); },
      };
      return new Engine({ dir, home, agents, ports, deployPollMs: 100, browserCheck: async () => ({ command: { command: "browser check (stub)", exit: 0, ms: 1, tail: "" }, pass: true, shots: [] }) });
    };
    return { dir, home, ports, engine, seen, good: { [FILE]: settings(dir, deploy), "src/serve.ts": server } };
  }
  const REST: RunState["stage"][] = ["g3", "parked", "live", "merged", "rejected", "killed"];
  async function through(e: Engine, title: string, text: string): Promise<RunState> {
    let r = await e.advance((await e.submit(RINA, title, text)).id);
    for (let i = 0; i < 20 && !REST.includes(r.stage); i++) {
      if (r.stage === "g1") await e.decideG1(r.id, RINA, "approve", "");
      if (r.stage === "verified") await e.decideG2(r.id, DIMAS, "approve", "Evidence read");
      r = await e.advance(r.id);
    }
    return r;
  }
  const checks = async (e: Engine, id: number) => (await e.since(id, {})).events.filter((x) => x.command?.startsWith("deploy check")).map((x) => x.exit);
  const get = async (port: number, at = "/index.html") => { try { return await (await fetch(`http://127.0.0.1:${port}${at}`, { signal: AbortSignal.timeout(2_000) })).text(); } catch { return null; } };

  test("the guide's own example: tried, seen by QA, merged; the next request gets a test server and goes live", async () => {
    const p = await project("live"), own = ownPorts(p.ports);
    const setup = p.engine({ good: p.good }), first = await through(setup, TASK.title, TASK.text);
    expect([first.stage, first.log.some((x) => x.text.startsWith("This request adds the deploy settings."))]).toEqual(["merged", true]);
    expect(await checks(setup, first.id)).toEqual([0]);
    // QA judges the settings themselves: they are in the diff it gets, and the engine's own run files are not.
    expect(p.seen[0]!.diff).toContain(`diff --git a/${FILE} b/${FILE}`);
    expect(p.seen[0]!.diff).not.toContain(".aidlc/runs/");

    const next = p.engine({}), second = await through(next, "Fix typo in the greeting label", "The greeting label has a typo that users notice.");
    expect([second.stage, await get(own.staging)]).toEqual(["g3", expect.stringContaining("<h1>Tasks</h1>")]);
    expect(await checks(next, second.id)).toEqual([]);
    await next.decideG3(second.id, RINA, "release", "Tried it.");
    const live = await next.advance(second.id);
    expect([live.stage, await get(own.production), await get(own.staging)]).toEqual(["live", expect.stringContaining("<h1>Tasks</h1>"), null]);
  });

  test("settings that start the app only where it was built go back to the Software Engineer with the reason, before QA and the approval", async () => {
    // The plan's own test is green: it runs in the folder where the package is installed, which git does not hold.
    const p = await project("back");
    put(p.dir, { [itsFile]: "module.exports = 1;" });
    const e = p.engine({ good: p.good, builds: [{ "src/serve.ts": needsIt }, {}] });
    let r = await e.advance((await e.submit(RINA, TASK.title, TASK.text)).id);
    await e.decideG1(r.id, RINA, "approve", "");
    r = await e.advance(r.id);
    expect([r.stage, r.totals.ci, await checks(e, r.id), p.seen.length]).toEqual(["verified", 1, [1, 0], 1]);
    const ran = (await e.since(r.id, {})).events.filter((x) => x.command !== undefined);
    expect(ran.filter((x) => x.command === "bun test").map((x) => x.exit)).toEqual([0, 0]);
    expect(ran.find((x) => x.command!.startsWith("deploy check"))!.text).toContain('PROBLEM "bun src/serve.ts" did not start the app from a clean checkout.');
  });

  test("the try cannot run here: the run stops with the reason, no try of the Software Engineer is lost, and it goes on after a resume", async () => {
    const p = await project("cannot"), e = p.engine({ good: p.good });
    let r = await e.advance((await e.submit(RINA, TASK.title, TASK.text)).id);
    // Where a run's server gets its folder there is a file, so none can start.
    writeFileSync(previewDir(p.home), "not a folder");
    await e.decideG1(r.id, RINA, "approve", "");
    r = await e.advance(r.id);
    expect([r.stage, r.stage === "parked" && [r.parkCause, r.from], r.totals.ci, await checks(e, r.id)]).toEqual(["parked", ["stepFailed", "ci"], 0, [3]]);
    const said = r.log.find((x) => x.title === "Step could not be finished")!.text;
    expect(said).toStartWith('The deploy settings could not be tried on this computer. The check said: "');
    // Every sentence is one the site can say in the reader's language.
    expect(readText(said).filter((x) => typeof x === "string" && x.trim())).toEqual([]);
    rmSync(previewDir(p.home));
    await e.decideParked(r.id, ANA, "resume", "There is a folder now.");
    r = await e.advance(r.id);
    expect([r.stage, await checks(e, r.id)]).toEqual(["verified", [3, 0]]);
  });
});
