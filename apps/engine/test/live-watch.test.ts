import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { LiveCheck } from "@starterkit/shared/aidlc/live-check";
import { isOwn, readSlot, stopOwn, writeSlot, type Slot } from "../src/deploy";
import { git, head, ORCHESTRATOR } from "../src/git";
import { checkLive } from "../src/live-watch";
import { alive } from "../src/proc";
import { freshProject, stopServers } from "./helpers";

/**
 * The live app between releases (PRD 8.6), on 127.0.0.1 with a small server of the sample project's own. A computer that was
 * restarted is played by stopping that server: its slot then names a process that is gone.
 */
setDefaultTimeout(120_000);
/** Answers /health with its commit, or with 500 while a file `sick` stands beside it; keeps the notes sent to it; says the key it got. */
const SERVE = [
  'import { appendFileSync, existsSync, readFileSync } from "node:fs";',
  "Bun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), fetch: async (req) => {",
  '  if (new URL(req.url).pathname === "/health") return new Response(`${process.env.AIDLC_DEPLOY_SHA} ${process.env.APP_KEY}`, { status: existsSync("sick") ? 500 : 200 });',
  '  if (req.method === "POST") appendFileSync("notes.txt", await req.text());',
  '  return new Response(existsSync("notes.txt") ? readFileSync("notes.txt", "utf8") : "");',
  "} });",
].join("\n") + "\n";
afterAll(stopServers, 120_000);
async function freePort(): Promise<number> {
  const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") }), port = s.port!;
  await s.stop(true);
  return port;
}
/** A project whose version `sha` went live; the process of its release is gone. */
async function setup(name: string, o: { command?: string[]; secrets?: string[]; slot?: Partial<Slot> } = {}) {
  const dir = await freshProject(name), home = `${dir}-home`, port = await freePort(), at = `http://127.0.0.1:${port}`;
  writeFileSync(path.join(dir, "serve.ts"), SERVE);
  const file = path.join(dir, ".aidlc/project.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), deploy: {
    staging: { command: ["bun", "serve.ts"], health: "http://127.0.0.1:12000/health" },
    production: { command: o.command ?? ["bun", "serve.ts"], health: `${at}/health`, secrets: o.secrets ?? ["APP_KEY"] }, healthTimeoutSec: o.command ? 5 : 20,
  } }));
  await git(dir, "add", "-A");
  await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "Set up deploy");
  const sha = await head(dir), keys = new Map([["APP_KEY", "key-value"]]);
  // The PID of a program that has ended.
  const gone = Bun.spawn([process.execPath, "-e", "0"]);
  await gone.exited;
  writeSlot(home, "production", { run: 1, sha, pid: gone.pid, startedAt: Date.now(), dir: null, at: Date.now(), ...o.slot });
  let was: LiveCheck | null = null, now = Date.now();
  const look = async (signal?: AbortSignal, off = false) => (was = await checkLive({ repo: dir, home, secrets: (n) => keys.get(n), off, was, now: () => now, pollMs: 100, signal }));
  return { dir, home, sha, at, keys, look, slot: () => readSlot(home, "production")!, later: (min: number) => { now += min * 60_000; }, get: async (p = "/health") => (await fetch(`http://127.0.0.1:${port}${p}`)).text() };
}

describe("the live app after its process is gone", () => {
  test("the same version starts again in its own folder, with its key and what it had written; one that runs is left alone", async () => {
    const t = await setup("live-again");
    expect(await t.look()).toMatchObject({ run: 1, sha: t.sha, ok: true, why: null, tries: 1, restartedAt: expect.any(Number) });
    expect(await t.get()).toBe(`${t.sha} key-value`);
    await fetch(`${t.at}/notes`, { method: "POST", body: "first note" });
    const first = t.slot();
    expect(await t.look()).toMatchObject({ ok: true });
    expect(t.slot()).toEqual(first);

    // Again, after a while: the computer was restarted.
    expect(await stopOwn(first)).toBe(true);
    t.later(60);
    const c = (await t.look())!;
    expect(c.ok).toBe(true);
    expect(t.slot().pid).not.toBe(first.pid);
    expect(t.slot().dir).toBe(first.dir);
    expect(await t.get("/notes")).toBe("first note");
    // Up for a while, it counts as well again.
    t.later(15);
    expect(await t.look()).toMatchObject({ ok: true, tries: 0, next: null, restartedAt: c.restartedAt });
  });

  test("its number went to another program: that one is not taken for the app, nor touched", async () => {
    const t = await setup("live-reused", { slot: { pid: process.pid, startedAt: 1_000 } });
    expect(await isOwn({ pid: process.pid, startedAt: 1_000 })).toBe(false);
    expect(await t.look()).toMatchObject({ ok: true, tries: 1 });
    expect(t.slot().pid).not.toBe(process.pid);
  });

  test("a version that cannot start: why, and longer between the tries", async () => {
    const t = await setup("live-broken", { command: ["bun", "-e", "console.log('no database'); process.exit(3)"] });
    const log = path.join(t.home, "deploy/start-run-1.log"), first = await t.look();
    expect(first).toMatchObject({ ok: false, why: "failed", tries: 1, restartedAt: null });
    expect(first!.detail).toContain("exited with code 3");
    expect(readFileSync(log, "utf8")).toContain("no database");
    const waits: number[] = [];
    for (let i = 0, c = first!; i < 6; i++) {
      // Not before its time: nothing is started, and what it said stays.
      rmSync(log);
      t.later(0.5);
      expect(await t.look()).toMatchObject({ why: "failed", detail: first!.detail, since: first!.since, tries: c.tries });
      expect(existsSync(log)).toBe(false);
      waits.push((c.next! - (c.at)) / 60_000);
      t.later((c.next! - was(c)) / 60_000);
      c = (await t.look())!;
      expect(c.tries).toBe(i + 2);
    }
    expect(waits.map(Math.round)).toEqual([1, 2, 5, 10, 30, 30]);
    function was(c: LiveCheck) { return c.at + 30_000; }
  });

  test("another program has its address, or a deploy key is gone: it starts by itself once that is put right", async () => {
    const t = await setup("live-blocked"), other = Bun.serve({ hostname: "127.0.0.1", port: Number(new URL(t.at).port), fetch: () => new Response("mine", { status: 404 }) });
    expect(await t.look()).toMatchObject({ ok: false, why: "taken", tries: 0 });
    await other.stop(true);
    t.keys.delete("APP_KEY");
    expect(await t.look()).toMatchObject({ ok: false, why: "key", detail: "APP_KEY", tries: 0 });
    t.keys.set("APP_KEY", "key-value");
    expect(await t.look()).toMatchObject({ ok: true, why: null, detail: null });
  });
});

describe("a live app a person turned off", () => {
  test("it stops, stays off however often it is looked at, and starts again with what it had written once it is turned on", async () => {
    const t = await setup("live-off");
    await t.look();
    await fetch(`${t.at}/notes`, { method: "POST", body: "first note" });
    const own = t.slot(), off = await t.look(undefined, true);
    expect(off).toMatchObject({ ok: false, why: "off", detail: null, tries: 0, next: null, restartedAt: null });
    expect(alive(own.pid!)).toBe(false);
    t.later(30);
    expect(await t.look(undefined, true)).toMatchObject({ why: "off", since: off!.since });
    expect(t.slot()).toEqual(own);
    // Turned on: it did not stop by itself, so nothing says it had.
    expect(await t.look()).toMatchObject({ ok: true, why: null, tries: 0, next: null, restartedAt: null });
    expect(await t.get("/notes")).toBe("first note");
  });

  test("turned on, it cannot start: down since then, not since a person turned it off", async () => {
    const t = await setup("live-off-key"), off = await t.look(undefined, true);
    t.keys.delete("APP_KEY");
    t.later(60);
    const c = (await t.look())!;
    expect(c).toMatchObject({ ok: false, why: "key" });
    expect(c.since).toBe(off!.since + 60 * 60_000);
  });
});

describe("a live app that does not answer as healthy", () => {
  test("it runs: told at the second look in a row, never stopped, and told again once it is well", async () => {
    const t = await setup("live-sick");
    await t.look();
    const own = t.slot(), sick = path.join(own.dir!, "sick");
    writeFileSync(sick, "");
    expect(await t.look()).toMatchObject({ ok: true, missed: true });
    expect(await t.look()).toMatchObject({ ok: false, why: "unhealthy", detail: "500" });
    expect(alive(own.pid!)).toBe(true);
    expect(t.slot()).toEqual(own);
    rmSync(sick);
    expect(await t.look()).toMatchObject({ ok: true, why: null, missed: false });
  });

  test("a version a deploy script put live is not the engine's to start", async () => {
    const t = await setup("live-script", { slot: { pid: null, startedAt: null, script: true } });
    expect(await t.look()).toMatchObject({ ok: false, why: "unhealthy", detail: null });
    expect(t.slot().pid).toBeNull();
    expect(existsSync(path.join(t.home, "deploy/production"))).toBe(false);
  });

  test("no version is live: nothing to look at", async () => {
    const t = await setup("live-none", { slot: { sha: "" } });
    expect(await t.look()).toBeNull();
  });
});

test("the worker shuts down while the app starts: what it started is stopped, and the next worker starts it", async () => {
  const t = await setup("live-shutdown", { command: ["bun", "-e", "setInterval(() => {}, 1000)"] }), cut = new AbortController();
  mkdirSync(path.join(t.home, "deploy"), { recursive: true });
  const before = t.slot().pid, looking = t.look(cut.signal);
  while (t.slot().pid === before) await Bun.sleep(50);
  const started = t.slot().pid!;
  expect(alive(started)).toBe(true);
  cut.abort();
  expect(await looking).toBeNull();
  expect(alive(started)).toBe(false);
  expect(await isOwn(t.slot())).toBe(false);
});
