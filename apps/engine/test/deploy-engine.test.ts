import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readText } from "@starterkit/shared/aidlc/event-texts";
import { parseEvent } from "@starterkit/shared/aidlc/events";
import type { RunState, Viewer } from "@starterkit/shared/aidlc/run";
import { mask, readSlot, stopOwn, writeSlot } from "../src/deploy";
import { alive } from "../src/proc";
import { runCli } from "../src/cli";
import { Engine } from "../src/engine";
import { git, ORCHESTRATOR } from "../src/git";
import { disk } from "../src/live-folder";
import { stubAgents } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/**
 * PRD 8.6 step 2, local only (owner, 18 Dec 2026): the engine starts the project's test server, checks it, releases the
 * tested commit to production and rolls it back, all on 127.0.0.1 with a small server of the sample project's own. Every
 * server a test starts is the engine's, kept by PID in the engine home, and stopped by that PID when the file ends.
 */
setDefaultTimeout(120_000);
const RINA: Viewer = { person: "Rina", role: "Owner" }, DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const ADMIN: Viewer = { person: "Ana", role: "Admin" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const TOKEN = "tok-3f9a1c77-secret-value";
/**
 * The app: answers /health with the commit it runs (AIDLC_DEPLOY_SHA), on 127.0.0.1 only; prints the key it got. It keeps
 * the orders sent to it in a file of its own folder, as a small app without a database does.
 */
const SERVE = [
  'import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";',
  'const port = Number(process.env.PORT), file = "data/orders.txt";',
  'if (process.env.DEPLOY_TOKEN) console.log(`using key ${process.env.DEPLOY_TOKEN}`);',
  'const sha = process.env.AIDLC_DEPLOY_SHA ?? "";',
  'Bun.serve({ hostname: "127.0.0.1", port, fetch: async (req) => {',
  '  const at = new URL(req.url).pathname;',
  '  if (at !== "/orders") return new Response(at === "/health" ? sha : "app");',
  '  if (req.method === "POST") { mkdirSync("data", { recursive: true }); appendFileSync(file, `${await req.text()};`); }',
  '  return new Response(existsSync(file) ? readFileSync(file, "utf8") : "");',
  '} });',
  'console.log(`listening on ${port}`);',
].join("\n") + "\n";
/** A command that starts a server as well and says whose it is: settings a request writes are tried before QA, so they have to work. */
const OWN = ["bun", "-e", 'Bun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), fetch: () => new Response("command of the request") });'];

afterAll(stopServers, 120_000);
async function freePort(): Promise<number> {
  const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") });
  const port = s.port!;
  await s.stop(true);
  return port;
}
async function answer(port: number): Promise<{ status: number; text: string } | null> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2_000) });
    return { status: r.status, text: await r.text() };
  } catch { return null; }
}

/** The orders the app on `port` holds, after adding one when given. */
const orders = async (port: number, add?: string) =>
  (await fetch(`http://127.0.0.1:${port}/orders`, add ? { method: "POST", body: add } : {})).text();

interface Setup { dir: string; home: string; engine: Engine; secrets: Map<string, string>; staging: number; production: number }
async function setup(name: string, o: { rollback?: string[]; secrets?: string[]; keys?: Record<string, string> } = {}): Promise<Setup> {
  const dir = await freshProject(name), home = `${dir}-home`;
  const staging = await freePort(), production = await freePort();
  mkdirSync(path.join(dir, "deploy"), { recursive: true });
  writeFileSync(path.join(dir, "deploy/serve.ts"), SERVE);
  const file = path.join(dir, ".aidlc/project.json");
  const cfg = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  cfg.deploy = {
    staging: { command: ["bun", "deploy/serve.ts"], health: `http://127.0.0.1:${staging}/health` },
    production: { command: ["bun", "deploy/serve.ts"], health: `http://127.0.0.1:${production}/health`, secrets: o.secrets ?? ["DEPLOY_TOKEN"] },
    ...(o.rollback ? { rollback: { command: o.rollback } } : {}),
    healthTimeoutSec: 20,
  };
  writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
  await git(dir, "add", "-A");
  await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "Set up deploy");
  const secrets = new Map(Object.entries(o.keys ?? { DEPLOY_TOKEN: TOKEN }));
  const engine = new Engine({ dir, home, agents: stubAgents(), secrets: (n) => secrets.get(n), deployPollMs: 100 });
  return { dir, home, engine, secrets, staging, production };
}
const RESTING: RunState["stage"][] = ["g3", "parked", "live", "rolledBack", "merged", "rejected", "killed"];
/** A light run through G2 (Dimas), then the engine's deploy steps until someone has to act. */
async function toG3(e: Engine): Promise<RunState> {
  const r0 = await e.submit(RINA, LIGHT.title, LIGHT.text);
  let r = await e.advance(r0.id);
  for (let i = 0; i < 20 && !RESTING.includes(r.stage); i++) {
    if (r.stage === "g1") await e.decideG1(r.id, RINA, "approve", "");
    if (r.stage === "verified") await e.decideG2(r.id, DIMAS, "approve", "Evidence read");
    r = await e.advance(r.id);
  }
  return r;
}
const titles = (r: RunState) => r.log.map((x) => x.title);
const events = (home: string, id: number) =>
  readFileSync(path.join(home, "runs", `${id}`, "events.jsonl"), "utf8").trim().split("\n").map((l) => parseEvent(JSON.parse(l))!);
const commands = (home: string, id: number) => events(home, id).filter((x) => x?.deploy);

describe("engine deploy: test server, G3, release and rollback on this computer (PRD 8.6 step 2)", () => {
  test("merge → readiness → healthy test server → G3 release → live; the key reaches production only, masked in the log", async () => {
    const { engine, home, staging, production, dir } = await setup("deploy-release");
    const r = await toG3(engine);
    expect(r.stage).toBe("g3");
    expect(titles(r)).toEqual(expect.arrayContaining(["Merged", "Deploy readiness checked", "Test server healthy", "Waiting for G3"]));
    const merged = (await git(dir, "rev-parse", "main")).out.trim();
    expect(await answer(staging)).toEqual({ status: 200, text: merged });
    expect(await answer(production)).toBeNull();
    const slot = readSlot(home, "staging")!;
    expect(slot).toMatchObject({ run: r.id, sha: merged });
    expect(alive(slot.pid!)).toBe(true);

    const live = await engine.decideG3(r.id, RINA, "release", "Checked on the test server");
    expect(live.stage).toBe("live");
    expect(await answer(production)).toEqual({ status: 200, text: merged });
    // The test server stops once its version is released; the release keeps the version live before it (none here).
    expect(await answer(staging)).toBeNull();
    expect(readSlot(home, "staging")).toBeNull();
    expect(readSlot(home, "production")).toMatchObject({ run: r.id, sha: merged, history: [] });
    // The full event log (what the web shows in See the work), not only the run's summary.
    const all = readFileSync(path.join(home, "runs", `${r.id}`, "events.jsonl"), "utf8");
    expect(all).not.toContain(TOKEN);
    expect(all).toContain("using key ****");
    expect(commands(home, r.id).map((x) => x.deploy)).toEqual(["staging", "production"]);
    // The test server never got the key.
    expect(readFileSync(path.join(home, "deploy", `staging-run-${r.id}.log`), "utf8")).not.toContain("using key");
  });

  test("the deploy commands are main's from before the merge: a request that rewrites them on its branch still gets main's", async () => {
    const { dir, home, staging } = await setup("deploy-owner");
    const file = path.join(dir, ".aidlc/project.json");
    const cfg = JSON.parse(readFileSync(file, "utf8")) as { deploy: { staging: Record<string, unknown> } };
    cfg.deploy.staging.command = OWN;
    const engine = new Engine({ dir, home, agents: stubAgents({ builds: [{ ".aidlc/project.json": JSON.stringify(cfg, null, 2) + "\n" }] }), secrets: (n) => (n === "DEPLOY_TOKEN" ? TOKEN : undefined), deployPollMs: 100 });
    const r = await toG3(engine);
    expect(r.stage).toBe("g3");
    const merged = (await git(dir, "rev-parse", "main")).out.trim();
    // main holds the request's new command now; this run's test server still ran the one main had before.
    expect((await git(dir, "show", `${merged}:.aidlc/project.json`)).out).toContain("command of the request");
    expect(await answer(staging)).toEqual({ status: 200, text: merged });
  });

  // Alone it takes 112 s on a Windows laptop, nearly all of it starting git and the project's programs; beside another file more.
  test("a release and its rollback use the settings in force when each version went live, never ones the run rolled back wrote", async () => {
    const { dir, home, production, engine } = await setup("deploy-own-rollback");
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "release", "Go");
    const first = (await git(dir, "rev-parse", "main")).out.trim();
    // The second request breaks the production command on its branch; main keeps the working one until it merges.
    const file = path.join(dir, ".aidlc/project.json");
    const cfg = JSON.parse(readFileSync(file, "utf8")) as { deploy: { production: Record<string, unknown> } };
    cfg.deploy.production.command = ["bun", "-e", "process.exit(3)"];
    const e2 = new Engine({ dir, home, agents: stubAgents({ builds: [{ ".aidlc/project.json": JSON.stringify(cfg, null, 2) + "\n" }] }), secrets: (n) => (n === "DEPLOY_TOKEN" ? TOKEN : undefined), deployPollMs: 100 });
    const b = await toG3(e2);
    expect(b.stage).toBe("g3");
    expect((await e2.decideG3(b.id, RINA, "release", "Go")).stage).toBe("live");
    const second = (await git(dir, "rev-parse", "main")).out.trim();
    expect((await git(dir, "show", `${second}:.aidlc/project.json`)).out).toContain("process.exit(3)");
    expect((await answer(production))?.text).toBe(second);
    const back = await e2.decideRollback(b.id, RINA, "Broke the greeting");
    expect(back.stage).toBe("rolledBack");
    expect((await answer(production))?.text).toBe(first);
  }, 300_000);

  test("a release that went live before this rule, with its first settings in its own commit, rolls back with those settings and says plainly how it went", async () => {
    const dir = await freshProject("deploy-legacy"), home = `${dir}-home`;
    const production = await freePort(), staging = await freePort();
    mkdirSync(path.join(dir, "deploy"), { recursive: true });
    writeFileSync(path.join(dir, "deploy/serve.ts"), SERVE);
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "The app's server");
    const file = path.join(dir, ".aidlc/project.json");
    const cfg = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    cfg.deploy = { staging: { command: ["bun", "deploy/serve.ts"], health: `http://127.0.0.1:${staging}/health` }, production: { command: ["bun", "deploy/serve.ts"], health: `http://127.0.0.1:${production}/health`, secrets: [] },
      rollback: { command: ["bun", "-e", "console.log('own rollback ran')"] }, healthTimeoutSec: 20 };
    const engine = new Engine({ dir, home, agents: stubAgents({ builds: [{ ".aidlc/project.json": JSON.stringify(cfg, null, 2) + "\n" }] }), secrets: () => undefined, deployPollMs: 100 });
    const r = await toG3(engine);
    expect(r.stage).toBe("merged");
    const merged = (await git(dir, "rev-parse", "main")).out.trim();
    // As the engine before this rule left it: that merge live in production, released with the settings it brought.
    crashTo(home, r.id, (run) => { run.stage = "live"; });
    writeSlot(home, "production", { run: r.id, sha: merged, pid: null, startedAt: null, dir: null, at: Date.now(), history: [] });
    const back = await engine.decideRollback(r.id, RINA, "Broke the greeting");
    // Its own rollback command ran (the settings it went live with), not the bare stop of a release with nothing to put
    // back; this one starts no server, so the engine says so in plain words and a person decides.
    expect(commands(home, r.id).find((x) => x.deploy === "rollback")?.command).toContain("own rollback ran");
    expect(back.stage).toBe("parked");
    expect(back.log.find((x) => x.title === "Rollback failed")?.text).toBe("Production did not answer as healthy after the rollback (no answer).");
  });

  test("a request that adds the deploy settings ends at its merge: they apply from the next run, and the log says so", async () => {
    const dir = await freshProject("deploy-added"), home = `${dir}-home`;
    const staging = await freePort(), production = await freePort();
    mkdirSync(path.join(dir, "deploy"), { recursive: true });
    writeFileSync(path.join(dir, "deploy/serve.ts"), SERVE);
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "The app's server");
    const file = path.join(dir, ".aidlc/project.json");
    const cfg = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    cfg.deploy = { staging: { command: ["bun", "deploy/serve.ts"], health: `http://127.0.0.1:${staging}/health` }, production: { command: ["bun", "deploy/serve.ts"], health: `http://127.0.0.1:${production}/health`, secrets: [] }, healthTimeoutSec: 20 };
    const engine = new Engine({ dir, home, agents: stubAgents({ builds: [{ ".aidlc/project.json": JSON.stringify(cfg, null, 2) + "\n" }] }), secrets: () => undefined, deployPollMs: 100 });
    const r = await toG3(engine);
    expect(r.stage).toBe("merged");
    expect(r.log.find((x) => x.title === "No deploy set up")?.text).toBe("This request adds the deploy settings. They apply from the next run, so this run ends at the merge.");
    expect(await answer(staging)).toBeNull();
  });

  test("a request that fixes broken deploy settings ends at its merge, and the next run deploys with them", async () => {
    const { dir, home, engine } = await setup("deploy-fixed", { secrets: [] });
    const file = path.join(dir, ".aidlc/project.json"), good = readFileSync(file, "utf8");
    const broken = JSON.parse(good) as { deploy: Record<string, unknown> };
    delete broken.deploy.production;
    writeFileSync(file, JSON.stringify(broken, null, 2) + "\n");
    await git(dir, ...ORCHESTRATOR, "commit", "-qam", "Broken deploy settings");
    const fixer = new Engine({ dir, home, agents: stubAgents({ builds: [{ ".aidlc/project.json": good }] }), secrets: () => undefined, deployPollMs: 100 });
    const r = await toG3(fixer);
    expect([r.stage, r.log.at(-1)?.text]).toEqual(["merged", "This request fixes the deploy settings. They apply from the next run, so this run ends at the merge."]);
    expect((await toG3(engine)).stage).toBe("g3");
  });
  test("a request that leaves broken deploy settings broken still parks and says why", async () => {
    const { dir, engine } = await setup("deploy-still-broken", { secrets: [] });
    const file = path.join(dir, ".aidlc/project.json");
    const broken = JSON.parse(readFileSync(file, "utf8")) as { deploy: Record<string, unknown> };
    delete broken.deploy.production;
    writeFileSync(file, JSON.stringify(broken, null, 2) + "\n");
    await git(dir, ...ORCHESTRATOR, "commit", "-qam", "Broken deploy settings");
    const r = await toG3(engine);
    expect([r.stage, r.parkCause]).toEqual(["parked", "deployNotReady"]);
  });

  test("a missing deploy key parks the run before any server starts; resume after it is set goes on", async () => {
    const { engine, secrets, staging } = await setup("deploy-not-ready", { keys: {} });
    const r = await toG3(engine);
    expect(r).toMatchObject({ stage: "parked", parkCause: "deployNotReady" });
    expect(await answer(staging)).toBeNull();
    expect(JSON.stringify(r.log)).toContain("DEPLOY_TOKEN");
    secrets.set("DEPLOY_TOKEN", TOKEN);
    await engine.decideParked(r.id, ADMIN, "resume", "Key added");
    const again = await engine.advance(r.id);
    expect(again.stage).toBe("g3");
    expect((await answer(staging))?.status).toBe(200);
    await engine.decideG3(r.id, RINA, "cancel", "Not this week");
  });

  test("cancel at G3 stops the test server and ends the run merged; hold keeps it", async () => {
    const { engine, staging, home } = await setup("deploy-cancel");
    const r = await toG3(engine);
    const held = await engine.decideG3(r.id, RINA, "hold", "Waiting for the campaign");
    expect(held.stage).toBe("g3");
    expect((await answer(staging))?.status).toBe(200);
    const done = await engine.decideG3(r.id, RINA, "cancel", "Not needed");
    expect(done.stage).toBe("merged");
    expect(titles(done)).toContain("Release cancelled");
    expect(await answer(staging)).toBeNull();
    expect(readSlot(home, "staging")).toBeNull();
    // The stop is a deploy step of its own on the log (kontrak G3 section 5).
    expect(commands(home, r.id).map((x) => x.deploy)).toEqual(["staging", "stop"]);
  });

  test("roll back with no earlier version and no rollback command stops this release", async () => {
    const { engine, production, home } = await setup("deploy-rollback-first");
    const r = await toG3(engine);
    await engine.decideG3(r.id, RINA, "release", "Go");
    expect(await orders(production, "one")).toBe("one;");
    const back = await engine.decideRollback(r.id, RINA, "Wrong label on the page");
    expect(back.stage).toBe("rolledBack");
    expect(await answer(production)).toBeNull();
    const slot = readSlot(home, "production")!;
    expect(slot).toMatchObject({ sha: "", pid: null, history: [] });
    // Stopped, with what the app kept still there for the release that comes after it.
    expect(readFileSync(path.join(slot.dir!, "data/orders.txt"), "utf8")).toBe("one;");
  });

  test("what the live app wrote in its own folder is there after a release and after a rollback; a project file it changed gives way and comes back", async () => {
    const { dir, home, staging, production } = await setup("deploy-own-data");
    writeFileSync(path.join(dir, ".gitignore"), "data/\n");
    writeFileSync(path.join(dir, "src/prices.json"), "[1]\n");
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "Prices, and the app's own data ignored");
    const agents = stubAgents(), build = agents.builder;
    agents.builder = async (i) => { const out = await build(i); if (i.run.id === 2) writeFileSync(path.join(i.dir, "src/prices.json"), "[1, 2]\n"); return out; };
    const engine = new Engine({ dir, home, agents, secrets: () => TOKEN, deployPollMs: 100 });
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "release", "Go");
    expect(await orders(production, "one")).toBe("one;");
    const live = readSlot(home, "production")!.dir!;
    writeFileSync(path.join(live, "src/prices.json"), "[1, 9]\n");

    const b = await toG3(engine);
    expect(await orders(staging)).toBe("");
    const going = engine.decideG3(b.id, RINA, "release", "Go");
    // Said before the new version runs: a computer that goes off during its health check cannot lose the line.
    while (readSlot(home, "production")?.run !== b.id || readSlot(home, "production")?.pid == null) await Bun.sleep(20);
    expect(events(home, b.id).map((x) => x.title)).toContain("Live app's own files set aside");
    expect((await going).stage).toBe("live");
    expect(await orders(production, "two")).toBe("one;two;");
    expect(readFileSync(path.join(live, "src/prices.json"), "utf8").trim()).toBe("[1, 2]");
    const aside = readdirSync(path.join(home, "deploy", "kept"));
    expect(aside).toHaveLength(1);
    const said = (title: string) => events(home, b.id).filter((x) => x.title === title).map((x) => readText(x.text));
    expect(said("Live app's own files set aside")).toEqual([[{ key: "filesAside", vars: { files: "src/prices.json", folder: `kept/${aside[0]}` } }]]);
    expect(readFileSync(path.join(home, "deploy", "kept", aside[0]!, "src/prices.json"), "utf8")).toBe("[1, 9]\n");

    const back = await engine.decideRollback(b.id, RINA, "Wrong prices");
    expect(back.stage).toBe("rolledBack");
    expect((await answer(production))?.text).toBe(readSlot(home, "production")!.sha);
    expect(readSlot(home, "production")).toMatchObject({ run: a.id, dir: live });
    expect(await orders(production)).toBe("one;two;");
    expect(readFileSync(path.join(live, "src/prices.json"), "utf8").trim()).toBe("[1, 9]");
    expect(said("Live app's own files put back")).toEqual([[{ key: "filesBack", vars: { files: "src/prices.json" } }]]);
  });

  test("two releases: the second rolls back to the first's commit; the first can no longer roll back", async () => {
    const { engine, production, dir, home } = await setup("deploy-two");
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "release", "Go");
    const first = (await git(dir, "rev-parse", "main")).out.trim();
    const b = await toG3(engine);
    expect(b.stage).toBe("g3");
    await engine.decideG3(b.id, RINA, "release", "Go");
    const second = (await git(dir, "rev-parse", "main")).out.trim();
    expect(second).not.toBe(first);
    expect((await answer(production))?.text).toBe(second);
    expect(readSlot(home, "production")).toMatchObject({ run: b.id, history: [{ run: a.id, sha: first }] });
    // The release event records the version it replaced (kontrak G3 section 3).
    expect(commands(home, b.id).find((x) => x.deploy === "production")?.version).toBe(first);
    await expect(engine.decideRollback(a.id, RINA, "Old one")).rejects.toThrow(/Only the latest release/);
    const back = await engine.decideRollback(b.id, RINA, "Broke the greeting");
    expect(back.stage).toBe("rolledBack");
    expect((await answer(production))?.text).toBe(first);
    expect(readSlot(home, "production")).toMatchObject({ run: a.id, sha: first });
  });

  test("one test server per project: a second run queues until the first is cancelled", async () => {
    const { engine, staging, home } = await setup("deploy-queue");
    const a = await toG3(engine);
    const b = await toG3(engine);
    expect(b.stage).toBe("staging");
    const queued = () => readFileSync(path.join(home, "runs", `${b.id}`, "events.jsonl"), "utf8").split("\n").filter((l) => l.includes('"title":"Queued"')).length;
    expect(queued()).toBe(1);
    // Asked again, it still waits and says so once.
    expect((await engine.advance(b.id)).stage).toBe("staging");
    expect(queued()).toBe(1);
    await engine.decideG3(a.id, RINA, "cancel", "Not needed");
    const next = await engine.advance(b.id);
    expect(next.stage).toBe("g3");
    const merged = (await engine.peek(b.id)).log.find((x) => x.title === "Merged")!.version;
    expect((await answer(staging))?.text).toBe(merged);
    await engine.decideG3(b.id, RINA, "cancel", "Done");
  });

  test("a test server that never answers parks the run, and nothing is left running", async () => {
    const { engine, staging, dir, home } = await setup("deploy-unhealthy");
    // The project's server listens on another port than its health address says.
    const file = path.join(dir, ".aidlc/project.json");
    const cfg = JSON.parse(readFileSync(file, "utf8"));
    cfg.deploy.staging.command = ["bun", "-e", "Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response('') }); console.log('pid', process.pid); setInterval(() => {}, 1000);"];
    cfg.deploy.healthTimeoutSec = 2;
    writeFileSync(file, JSON.stringify(cfg, null, 2));
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "Wrong port");
    const r = await toG3(engine);
    expect(r).toMatchObject({ stage: "parked", parkCause: "stagingUnhealthy" });
    expect(await answer(staging)).toBeNull();
    expect(readSlot(home, "staging")).toBeNull();
    expect(existsSync(path.join(home, "deploy", `staging-${r.log.find((x) => x.title === "Merged")!.version!.slice(0, 12)}`))).toBe(false);
    // The server the engine started is gone, not only its address quiet (it listened elsewhere all along).
    const pid = Number(/pid (\d+)/.exec(readFileSync(path.join(home, "deploy", `staging-run-${r.id}.log`), "utf8"))?.[1]);
    expect(pid).toBeGreaterThan(0);
    expect(alive(pid)).toBe(false);
  });

  test("an address already taken is refused before anything starts: an old server never passes for the new version", async () => {
    const { engine, staging, home } = await setup("deploy-port-taken");
    const old = Bun.serve({ hostname: "127.0.0.1", port: staging, fetch: () => new Response("OLD") });
    try {
      const r = await toG3(engine);
      expect(r).toMatchObject({ stage: "parked", parkCause: "stagingUnhealthy" });
      expect(JSON.stringify(r.log)).toContain("already answers");
      expect(readSlot(home, "staging")).toBeNull();
      expect(await answer(staging)).toEqual({ status: 200, text: "OLD" });
    } finally { await old.stop(true); }
  });

  test("three releases rolled back twice go back one version each time: the history is kept", async () => {
    const { engine, production, dir, home } = await setup("deploy-history");
    const shas: string[] = [], runs: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await toG3(engine);
      await engine.decideG3(r.id, RINA, "release", "Go");
      shas.push((await git(dir, "rev-parse", "main")).out.trim());
      runs.push(r.id);
    }
    expect(readSlot(home, "production")).toMatchObject({ run: runs[2], history: [{ run: runs[0], sha: shas[0] }, { run: runs[1], sha: shas[1] }] });
    expect((await engine.decideRollback(runs[2]!, RINA, "Broke it")).stage).toBe("rolledBack");
    expect((await answer(production))?.text).toBe(shas[1]);
    expect((await engine.decideRollback(runs[1]!, RINA, "Broke it too")).stage).toBe("rolledBack");
    expect((await answer(production))?.text).toBe(shas[0]);
    expect(readSlot(home, "production")).toMatchObject({ run: runs[0], sha: shas[0], history: [] });
  });

  test("a recorded PID now held by another program is never stopped; the engine's own is", async () => {
    const other = Bun.spawn([process.execPath, "-e", "setInterval(() => {}, 1000)"], { stdout: "ignore", stderr: "ignore" });
    try {
      // Written an hour before the program started: the number was the engine's server once, then reused.
      expect(await stopOwn({ pid: other.pid, startedAt: Date.now() - 3_600_000 })).toBe(true);
      expect(alive(other.pid)).toBe(true);
      expect(await stopOwn({ pid: other.pid, startedAt: Date.now() })).toBe(true);
      expect(alive(other.pid)).toBe(false);
    } finally { other.kill(); }
  });

  test("a slot left by a run that no longer needs the test server is freed for the next run", async () => {
    const { engine, home, staging } = await setup("deploy-stale-slot");
    writeSlot(home, "staging", { run: 999, sha: "0".repeat(40), pid: null, startedAt: null, dir: null, at: 0 });
    const r = await toG3(engine);
    expect(r.stage).toBe("g3");
    expect(readSlot(home, "staging")).toMatchObject({ run: r.id });
    expect((await answer(staging))?.status).toBe(200);
    await engine.decideG3(r.id, RINA, "cancel", "Done");
  });

  test("a slot file that does not read is never taken as empty: the run parks and the file stays", async () => {
    const { engine, home, staging } = await setup("deploy-bad-slot");
    const file = path.join(home, "deploy", "staging.json");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, '{"run": 7, "pid": 12');
    const r = await toG3(engine);
    expect(r).toMatchObject({ stage: "parked", parkCause: "deployNotReady" });
    expect(r.log.at(-1)?.text ?? "").toContain("does not read");
    expect(readFileSync(file, "utf8")).toBe('{"run": 7, "pid": 12');
    expect(await answer(staging)).toBeNull();
  });

  test("a deploy key removed after the readiness check: the release does not start, waits at G3 again, and goes live once the key is back", async () => {
    const { engine, secrets, production, staging, home } = await setup("deploy-key-gone");
    const r = await toG3(engine);
    secrets.delete("DEPLOY_TOKEN");
    const out = await engine.decideG3(r.id, RINA, "release", "Checked");
    expect(out).toMatchObject({ stage: "g3", applying: null });
    expect(titles(out).slice(-3)).toEqual(["G3 released", "Release not started", "Waiting for G3"]);
    expect(out.log.at(-2)).toMatchObject({ releaseBlock: { kind: "keys", keys: ["DEPLOY_TOKEN"] } });
    expect(await answer(production)).toBeNull();
    expect(readSlot(home, "production")).toBeNull();
    expect((await answer(staging))?.status).toBe(200);
    secrets.set("DEPLOY_TOKEN", TOKEN);
    expect((await engine.decideG3(r.id, RINA, "release", "Key is back")).stage).toBe("live");
  });

  test("another program on production's address: nothing is stopped or put back, the live version stays, and the second release works with no agent called", async () => {
    const s = await setup("deploy-address-taken"), { dir, home, engine, production } = s;
    const a = await toG3(engine);
    // A first release: its address is another project's live app.
    const other = Bun.serve({ hostname: "127.0.0.1", port: production, fetch: () => new Response("lapak") });
    const asked: number[] = [], begun: string[] = [];
    const agents = new Proxy(stubAgents(), { get: (t, k) => (typeof t[k as keyof typeof t] === "function" ? () => { throw new Error(`agent ${String(k)} called`); } : t[k as keyof typeof t]) });
    const named = new Engine({ dir, home, agents, secrets: (n) => s.secrets.get(n), deployPollMs: 100,
      projectOnPort: async (port) => { asked.push(port); return { id: "p-1", name: "lapak-kerja" }; }, onRelease: async () => { begun.push("release"); } });
    try {
      const out = await named.decideG3(a.id, RINA, "release", "Go");
      expect(out.stage).toBe("g3");
      expect(out.log.at(-2)).toMatchObject({ title: "Release not started", releaseBlock: { kind: "address", address: `http://127.0.0.1:${production}/health`, project: { id: "p-1", name: "lapak-kerja" } } });
      expect([asked, begun]).toEqual([[production], []]);
      expect(titles(out)).not.toContain("Rolling back");
      expect((await answer(production))?.text).toBe("lapak");
      expect(readSlot(home, "production")).toBeNull();
      // Nobody can say whose it is: the address alone.
      const plain = await engine.decideG3(a.id, RINA, "release", "Go");
      expect(plain.log.at(-2)?.releaseBlock).toEqual({ kind: "address", address: `http://127.0.0.1:${production}/health` });
    } finally { await other.stop(true); }
    expect((await named.decideG3(a.id, RINA, "release", "Free now")).stage).toBe("live");
    expect(begun).toEqual(["release"]);
    const first = (await answer(production))?.text;
    // The version live now has the address: it stops and makes room, as before.
    const b = await toG3(engine);
    expect((await named.decideG3(b.id, RINA, "release", "Go")).stage).toBe("live");
    expect((await answer(production))?.text).not.toBe(first);
  });

  test("a version in main that is not live is released again: cancelled, then closed for a missing key, with no agent called", async () => {
    const s = await setup("deploy-again"), { dir, home, engine, production, secrets } = s;
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "cancel", "Not today");
    const agents = new Proxy(stubAgents(), { get: (t, k) => (typeof t[k as keyof typeof t] === "function" ? () => { throw new Error(`agent ${String(k)} called`); } : t[k as keyof typeof t]) });
    const quiet = new Engine({ dir, home, agents, secrets: (n) => secrets.get(n), deployPollMs: 100 });
    secrets.delete("DEPLOY_TOKEN");
    await expect(quiet.decideReleaseAgain(a.id, DIMAS, "Now")).rejects.toThrow("Release approval is decided by");
    expect((await quiet.decideReleaseAgain(a.id, RINA, "Now")).stage).toBe("staging");
    expect(await quiet.advance(a.id)).toMatchObject({ stage: "parked", parkCause: "deployNotReady" });
    expect((await quiet.decideParked(a.id, ADMIN, "close", "No key yet")).stage).toBe("rejected");
    await quiet.advance(a.id);
    secrets.set("DEPLOY_TOKEN", TOKEN);
    await quiet.decideReleaseAgain(a.id, RINA, "The key is here");
    expect((await quiet.advance(a.id)).stage).toBe("g3");
    expect((await quiet.decideG3(a.id, RINA, "release", "Go")).stage).toBe("live");
    expect((await answer(production))?.text).toBe(a.log.find((x) => x.title === "Merged")!.version!);
    await expect(quiet.decideReleaseAgain(a.id, RINA, "Again")).rejects.toThrow("not over");
    // Rolled back by a person, it may go live once more; an older version than the newest in main may not.
    await quiet.decideRollback(a.id, RINA, "Wrong price");
    const b = await toG3(engine);
    await engine.decideG3(b.id, RINA, "cancel", "Later");
    await expect(quiet.decideReleaseAgain(a.id, RINA, "Again")).rejects.toThrow(`Run ${b.id} brought a newer version to main`);
    await quiet.decideReleaseAgain(b.id, RINA, "Now it may");
    expect((await quiet.advance(b.id)).stage).toBe("g3");
    expect((await quiet.decideG3(b.id, RINA, "release", "Go")).stage).toBe("live");
  });
});

/** A crash simulated: the run's saved record changed as a lost save would leave it (stage and the step still to apply). */
function crashTo(home: string, id: number, change: (run: Record<string, unknown>) => void) {
  const file = path.join(home, "runs", `${id}`, "record.json");
  const rec = JSON.parse(readFileSync(file, "utf8"));
  change(rec.run);
  writeFileSync(file, JSON.stringify(rec, null, 2));
}

describe("a version that was parked on its way to production", () => {
  test("is not released over one merged after it that is live: not by going on, not at the release approval", async () => {
    const { engine, secrets, production } = await setup("deploy-older");
    const a = await toG3(engine), waits = await toG3(engine);
    expect([a.stage, waits.stage]).toEqual(["g3", "staging"]);
    await engine.decideG3(a.id, RINA, "cancel", "Not today");
    const next = await engine.advance(waits.id);
    expect(next.stage).toBe("g3");
    // The one before is parked on its way there for a missing key; the newer one goes live meanwhile.
    await engine.decideG3(waits.id, RINA, "cancel", "Later");
    secrets.delete("DEPLOY_TOKEN");
    await engine.decideReleaseAgain(waits.id, RINA, "Now");
    expect((await engine.advance(waits.id)).stage).toBe("parked");
    secrets.set("DEPLOY_TOKEN", TOKEN);
    const newest = await toG3(engine);
    expect((await engine.decideG3(newest.id, RINA, "release", "Go")).stage).toBe("live");
    const live = await answer(production);
    await expect(engine.decideParked(waits.id, ADMIN, "resume", "The key is here")).rejects.toThrow(`Request ${newest.id} brought a newer version`);
    expect(await answer(production)).toEqual(live);
    // Rolled back, the newer one is no longer in the way.
    expect((await engine.decideRollback(newest.id, RINA, "Wrong label")).stage).toBe("rolledBack");
    await engine.decideParked(waits.id, ADMIN, "resume", "The key is here");
    expect((await engine.advance(waits.id)).stage).toBe("g3");
    expect((await engine.decideG3(waits.id, RINA, "release", "Go")).stage).toBe("live");
  });

  test("released again after a rollback that never finished, it is turned back before anything starts when the address is still taken", async () => {
    const s = await setup("deploy-again-taken"), { home, dir, secrets, production } = s;
    let off = 0;
    const engine = new Engine({ dir, home, agents: stubAgents(), secrets: (n) => secrets.get(n), deployPollMs: 100, projectOnPort: async () => ({ id: "p-1", name: "lapak-kerja" }), onRelease: async () => { off += 1; } });
    await engine.decideG3((await toG3(engine)).id, RINA, "release", "Go");
    const b = await toG3(engine);
    await engine.decideG3(b.id, RINA, "release", "Go");
    // Another program takes the address the moment the live version leaves it, so nothing can be put back.
    let other = null as ReturnType<typeof Bun.serve> | null, on = true;
    const grab = (async () => { while (on && !other) { try { other = Bun.serve({ hostname: "127.0.0.1", port: production, fetch: () => new Response("other") }); } catch { await Bun.sleep(5); } } })();
    try {
      expect(await engine.decideRollback(b.id, RINA, "Wrong label")).toMatchObject({ stage: "parked", parkCause: "rollbackFailed" });
      on = false;
      await grab;
      await engine.decideParked(b.id, ADMIN, "close", "Later");
      await engine.decideReleaseAgain(b.id, RINA, "Again");
      expect((await engine.advance(b.id)).stage).toBe("g3");
      const before = off, r = await engine.decideG3(b.id, RINA, "release", "Go");
      expect(r.stage).toBe("g3");
      expect(r.log.at(-2)?.releaseBlock).toMatchObject({ kind: "address", project: { name: "lapak-kerja" } });
      expect([off, titles(r).filter((x) => x === "Rolling back").length]).toEqual([before, 0]);
    } finally { on = false; await other?.stop(true); }
    expect((await engine.decideG3(b.id, RINA, "release", "The address is free")).stage).toBe("live");
    expect(off).toBe(3);
    // Never its own version before: what is put back next is the first one.
    expect(readSlot(home, "production")!.history!.map((h) => h.run)).toEqual([1]);
  });
});

describe("engine deploy after a crash (review of step 3)", () => {
  test("a test server step tried again stops the server its last try started, then starts a fresh one", async () => {
    const { engine, home, staging } = await setup("deploy-retry-staging");
    const r = await toG3(engine);
    const first = readSlot(home, "staging")!;
    expect(alive(first.pid!)).toBe(true);
    // The worker crashed during the health check: the step is still to apply, the server it started still runs.
    crashTo(home, r.id, (run) => { run.stage = "staging"; run.applying = { kind: "staging", ready: true, sha: first.sha }; });
    const again = await engine.advance(r.id);
    expect(again.stage).toBe("g3");
    const second = readSlot(home, "staging")!;
    expect(second.pid).not.toBe(first.pid);
    expect(alive(first.pid!)).toBe(false);
    expect((await answer(staging))?.text).toBe(first.sha);
    await engine.decideG3(r.id, RINA, "cancel", "Done");
    expect(alive(second.pid!)).toBe(false);
  });

  test("a release tried again stops its last try's server first and keeps it recorded until then", async () => {
    const { engine, production, home } = await setup("deploy-retry-release");
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "release", "Go");
    const first = readSlot(home, "production")!;
    expect(alive(first.pid!)).toBe(true);
    // The worker crashed during the health check: the release is still to apply, its server still runs.
    crashTo(home, a.id, (run) => { run.stage = "releasing"; run.applying = { kind: "release", by: "rina", sha: first.sha }; });
    expect((await engine.advance(a.id)).stage).toBe("live");
    const second = readSlot(home, "production")!;
    expect(alive(first.pid!)).toBe(false);
    expect(second).toMatchObject({ run: a.id, sha: first.sha, history: first.history });
    expect(alive(second.pid!)).toBe(true);
    expect((await answer(production))?.text).toBe(first.sha);
    await stopOwn(second);
  });

  test("a release that stopped the live version and then failed puts that version back, never reports a rollback with production down", async () => {
    const { engine, production, dir, home } = await setup("deploy-release-crash");
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "release", "Go");
    const first = (await git(dir, "rev-parse", "main")).out.trim();
    const b = await toG3(engine);
    const second = (await engine.peek(b.id)).log.find((x) => x.title === "Merged")!.version!;
    await engine.decideG3(b.id, RINA, "cancel", "Not yet");
    // What a release leaves when it fails right after stopping the live version: production is the run's, nothing runs.
    const live = readSlot(home, "production")!;
    await stopOwn(live);
    writeSlot(home, "production", { run: b.id, sha: second, pid: null, startedAt: null, dir: null, at: 0, history: [{ run: a.id, sha: first }] });
    crashTo(home, b.id, (run) => { run.stage = "releasing"; run.applying = { kind: "rollback", by: null }; });
    expect(await answer(production)).toBeNull();
    const back = await engine.advance(b.id);
    expect(back.stage).toBe("rolledBack");
    expect(await answer(production)).toEqual({ status: 200, text: first });
    expect(readSlot(home, "production")).toMatchObject({ run: a.id, sha: first, history: [] });
  });

  test("a release whose command never ran puts the version before back, never by its own rollback command, and never takes another program's answer for it", async () => {
    const { engine, production, dir, home } = await setup("deploy-unbegun", { rollback: ["bun", "-e", "console.log('own rollback ran')"] });
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "release", "Go");
    const first = (await git(dir, "rev-parse", "main")).out.trim();
    const b = await toG3(engine), move = disk.move;
    // A file of the live folder is held by another program, which takes the address of the stopped version too.
    const others: { stop(force: boolean): Promise<void> }[] = [];
    disk.move = () => {
      disk.move = move;
      others.push(Bun.serve({ hostname: "127.0.0.1", port: production, fetch: () => new Response("another program") }));
      throw Object.assign(new Error("held"), { code: "EBUSY" });
    };
    try {
      await engine.decideG3(b.id, RINA, "release", "Go");
      const stopped = await engine.advance(b.id);
      expect(stopped).toMatchObject({ stage: "parked" });
      const why = (title: string) => stopped.log.find((x) => x.title === title)?.text;
      expect(why("Release failed")).toContain("in the live app's folder could not be replaced: another program may have it open.");
      expect(why("Rollback failed")).toContain("already answers");
    } finally { disk.move = move; await Promise.all(others.map((x) => x.stop(true))); }
    expect((await engine.decideParked(b.id, ADMIN, "resume", "The other program is closed")).stage).not.toBe("parked");
    expect((await engine.advance(b.id)).stage).toBe("rolledBack");
    expect(await answer(production)).toEqual({ status: 200, text: first });
    expect(readSlot(home, "production")).toMatchObject({ run: a.id, sha: first, history: [] });
    expect(JSON.stringify(commands(home, b.id))).not.toContain("own rollback ran");
  });
});

describe("a rollback after a crash", () => {
  test("one that was done, its save lost, is recorded as done and leaves production alone", async () => {
    const { engine, production, dir, home } = await setup("deploy-rollback-crash");
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "release", "Go");
    const first = (await git(dir, "rev-parse", "main")).out.trim();
    const b = await toG3(engine);
    await engine.decideG3(b.id, RINA, "release", "Go");
    expect((await engine.decideRollback(b.id, RINA, "Broke the greeting")).stage).toBe("rolledBack");
    const back = readSlot(home, "production")!;
    // The worker died between putting the earlier version back and saving it.
    crashTo(home, b.id, (run) => { run.stage = "live"; run.applying = { kind: "rollback", by: "Rina" }; });
    const again = await engine.advance(b.id);
    expect(again.stage).toBe("rolledBack");
    expect(again.log.at(-1)?.text).toBe(`Rolled back to ${first.slice(0, 7)}.`);
    expect(readSlot(home, "production")).toEqual(back);
    expect(await answer(production)).toEqual({ status: 200, text: first });
  });

  test("the same for a first release, which has no version before it", async () => {
    const { engine, production, home } = await setup("deploy-rollback-crash-first");
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "release", "Go");
    expect((await engine.decideRollback(a.id, RINA, "Broke it")).stage).toBe("rolledBack");
    crashTo(home, a.id, (run) => { run.stage = "live"; run.applying = { kind: "rollback", by: "Rina" }; });
    const again = await engine.advance(a.id);
    expect(again.stage).toBe("rolledBack");
    expect(again.log.at(-1)?.text).toContain("no version before this one");
    expect(await answer(production)).toBeNull();
    // Nothing is live now: said as it is, never as "run 0".
    crashTo(home, a.id, (run) => { run.stage = "live"; run.applying = null; });
    await expect(engine.decideRollback(a.id, RINA, "Again")).rejects.toThrow(/no record of a release/);
  });

  test("an automatic one that failed, tried again by a person, has nothing to undo when the release never reached production", async () => {
    const { engine, production, dir, home } = await setup("deploy-rollback-again");
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "release", "Go");
    const first = (await git(dir, "rev-parse", "main")).out.trim();
    const b = await toG3(engine);
    await engine.decideG3(b.id, RINA, "cancel", "Not yet");
    // Resume leaves the person's name on the step, as a rollback asked once live does.
    crashTo(home, b.id, (run) => { run.stage = "releasing"; run.applying = { kind: "rollback", by: "Ana" }; });
    expect((await engine.advance(b.id)).stage).toBe("rolledBack");
    expect(await answer(production)).toEqual({ status: 200, text: first });
  });
});

describe("deploy key masking", () => {
  test("the longest key first, each line of a key that spans lines, nothing under 4 characters", () => {
    expect(mask("a abcdefgh b", ["abcd", "abcdefgh"])).toBe("a **** b");
    expect(mask("line1-secret\nline2-secret", ["line1-secret\nline2-secret"])).toBe("****");
    expect(mask("got line2-secret", ["line1-secret\nline2-secret"])).toBe("got ****");
    expect(mask("on a ship", ["on"])).toBe("on a ship");
  });

  test("a failed release rolls back on its own: the earlier version answers again", async () => {
    const { engine, production, dir } = await setup("deploy-release-fails");
    const a = await toG3(engine);
    await engine.decideG3(a.id, RINA, "release", "Go");
    const first = (await git(dir, "rev-parse", "main")).out.trim();
    // The next release's production command exits 1, set on main (the engine leaves the working copy on a run branch).
    await git(dir, "checkout", "-q", "main");
    const file = path.join(dir, ".aidlc/project.json");
    const cfg = JSON.parse(readFileSync(file, "utf8"));
    cfg.deploy.production.command = ["bun", "-e", "process.exit(1)"];
    writeFileSync(file, JSON.stringify(cfg, null, 2));
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "Broken release");
    const b = await toG3(engine);
    await engine.decideG3(b.id, RINA, "release", "Go");
    const after = await engine.advance(b.id);
    expect(titles(after)).toContain("Release failed");
    // The rollback starts the earlier commit with that commit's own settings, so the broken command does not break it too.
    expect(after.stage).toBe("rolledBack");
    expect(await answer(production)).toEqual({ status: 200, text: first });
  });

  test("the kill switch stops a test server; the killed run never releases", async () => {
    const { engine, staging } = await setup("deploy-kill");
    const r = await toG3(engine);
    await engine.killAll(ADMIN, "Stop everything");
    const k = await engine.advance(r.id);
    expect(k.stage).toBe("killed");
    expect(k.applying).toBeNull();
    expect(await answer(staging)).toBeNull();
    await expect(engine.decideG3(r.id, RINA, "release", "Go")).rejects.toThrow();
  });

  test("a person stops the work while a version goes live: the release is finished, never left half done", async () => {
    const { engine, dir, home, secrets, production } = await setup("deploy-stopped");
    const r = await toG3(engine);
    const stopped = new Engine({ dir, home, agents: stubAgents(), secrets: (n) => secrets.get(n), deployPollMs: 100, signal: AbortSignal.abort() });
    expect((await stopped.decideG3(r.id, RINA, "release", "Go")).stage).toBe("live");
    expect((await answer(production))?.status).toBe(200);
  });

  test("the CLI: g3 release and rollback, with the key from the engine home's secrets.json", async () => {
    const { home, dir, engine, production } = await setup("deploy-cli");
    mkdirSync(path.join(home, "deploy"), { recursive: true });
    writeFileSync(path.join(home, "deploy", "secrets.json"), JSON.stringify({ DEPLOY_TOKEN: TOKEN }));
    const r = await toG3(engine);
    expect(r.stage).toBe("g3");
    const cli = (...args: string[]) => runCli([...args, "--project", dir, "--home", home], async () => stubAgents());
    const log = console.log;
    console.log = () => {};
    try {
      expect(await cli("g3", String(r.id), "release", "--as", "Rina:Owner", "--reason", "Checked")).toBe(0);
      expect((await answer(production))?.status).toBe(200);
      expect(await cli("rollback", String(r.id), "--as", "Rina:Owner", "--reason", "Wrong label")).toBe(0);
    } finally { console.log = log; }
    expect((await engine.peek(r.id)).stage).toBe("rolledBack");
    expect(await answer(production)).toBeNull();
  });
});
