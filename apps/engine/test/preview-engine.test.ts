import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Viewer } from "@starterkit/shared/aidlc/run";
import { requestRecord } from "@starterkit/shared/aidlc/store";
import { readPreviewSlot } from "../src/deploy";
import { Engine } from "../src/engine";
import { git } from "../src/git";
import { FileRunStore, type EngineRecord } from "../src/store";
import { stubAgents, type StubScript } from "../src/stub";
import { freshProject, stopServers } from "./helpers";

/**
 * A test server per run before G2 (kontrak-agent-0.79 section 5, pesanan B4): started from the commit QA judged on a free
 * port of 127.0.0.1 with the run's id, shown on the G2 card, and stopped by its own PID however the run leaves G2. Every
 * server a test starts is the engine's, kept by PID in the engine home, and stopped by that PID when the file ends.
 */
setDefaultTimeout(120_000);
const DIMAS: Viewer = { person: "Dimas", role: "Approver" };
const ADMIN: Viewer = { person: "Sari", role: "Admin" };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
/** The app: answers its health path with the run's id (AIDLC_RUN_ID), on the port and host the engine gives. */
const SERVE = [
  "const port = Number(process.env.PORT);",
  'const run = process.env.AIDLC_RUN_ID ?? "";',
  'Bun.serve({ hostname: process.env.HOST ?? "127.0.0.1", port, fetch: (req) => new URL(req.url).pathname === "/health" ? new Response(`run ${run}`) : new Response("app") });',
].join("\n") + "\n";
/** A command that starts a server as well and says whose it is: settings a request writes are tried before QA, so they have to work. */
const OWN = ["bun", "-e", 'Bun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), fetch: () => new Response("command of the request") });'];
afterAll(stopServers, 120_000);

async function project(name: string, preview: unknown) {
  const dir = await freshProject(name), home = `${dir}-home`, store = new FileRunStore(path.join(home, "runs"));
  mkdirSync(path.join(dir, "deploy"), { recursive: true });
  writeFileSync(path.join(dir, "deploy/serve.ts"), SERVE);
  const file = path.join(dir, ".aidlc/project.json");
  const cfg = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  if (preview !== undefined) cfg.deploy = { preview, healthTimeoutSec: 20 };
  writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`);
  await git(dir, "add", "-A");
  await git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "test server settings");
  const engine = (script: StubScript = {}, more: Partial<ConstructorParameters<typeof Engine>[0]> = {}) =>
    new Engine({ dir, home, agents: stubAgents(script), store, deployPollMs: 100, ...more });
  const submit = async (id: number) => {
    const out = requestRecord({ id, ...LIGHT, requester: "Rina", at: Date.now() });
    await store.create(out.record as EngineRecord, out.events);
  };
  return { dir, home, store, engine, submit };
}
const SERVER = { command: ["bun", "deploy/serve.ts"], health: "/health" };
async function answer(url: string): Promise<string | null> {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(2_000) }); return r.ok ? await r.text() : null; } catch { return null; }
}

describe("a test server per run before the final approval", () => {
  test("QA passed: the run's own server answers on 127.0.0.1 with its id; G2 approved, it stops and its folder goes", async () => {
    const p = await project("pv-merge", SERVER);
    await p.submit(1);
    const run = await p.engine().advance(1);
    expect(run.stage).toBe("verified");
    expect(run.preview?.healthy).toBe(true);
    expect(run.preview!.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/health$/);
    expect(await answer(run.preview!.url)).toBe("run 1");
    expect(run.log.find((e) => e.title === "Test server ready")?.text).toStartWith(`Test server ready at ${new URL(run.preview!.url).origin}.`);
    const slot = readPreviewSlot(p.home, 1)!;
    expect(slot.pid).toBeNumber();
    expect(existsSync(slot.dir)).toBe(true);
    // Served from the commit QA judged, not the project's folder.
    expect((await git(slot.dir, "rev-parse", "HEAD")).out.trim()).toBe(run.reviewSha!);
    const merged = await p.engine().decideG2(1, DIMAS, "approve", "Tried it", run.reviewSha!);
    expect(merged.stage).toBe("merged");
    expect(merged.preview ?? null).toBeNull();
    expect(await answer(run.preview!.url)).toBeNull();
    expect(readPreviewSlot(p.home, 1)).toBeNull();
    expect(existsSync(slot.dir)).toBe(false);
  });

  test("the sign-in name the card shows comes from main's settings, never from the run's branch (PRD 1.10)", async () => {
    const p = await project("pv-account", { ...SERVER, account: "demo@shop.test" });
    await p.submit(1);
    // The Builder rewrites the settings on its branch with another name; the card still says main's.
    const settings = JSON.parse(readFileSync(path.join(p.dir, ".aidlc/project.json"), "utf8")) as { deploy: { preview: Record<string, unknown> } };
    settings.deploy.preview.account = "agent@elsewhere.test";
    // A settings change takes the full path: the plan is approved, then the run goes on to QA and its test server.
    const e = p.engine({ builds: [{ ".aidlc/project.json": `${JSON.stringify(settings, null, 2)}\n` }] });
    expect((await e.advance(1)).stage).toBe("g1");
    await e.decideG1(1, { person: "Rina", role: "Owner" }, "approve", "");
    const run = await e.advance(1);
    expect(run.stage).toBe("verified");
    expect((await git(p.dir, "show", `${run.reviewSha!}:.aidlc/project.json`)).out).toContain("agent@elsewhere.test");
    const ready = run.log.find((e) => e.title === "Test server ready" || e.title === "Test server is not healthy");
    expect([ready?.preview?.account, run.preview?.account]).toEqual(["demo@shop.test", "demo@shop.test"]);
  });

  test("the command is main's: a Builder that rewrites it on its branch still gets main's server (not a sandbox: it runs the branch's code)", async () => {
    const p = await project("pv-command", SERVER);
    await p.submit(1);
    const settings = JSON.parse(readFileSync(path.join(p.dir, ".aidlc/project.json"), "utf8")) as { deploy: { preview: Record<string, unknown> } };
    settings.deploy.preview.command = OWN;
    const e = p.engine({ builds: [{ ".aidlc/project.json": `${JSON.stringify(settings, null, 2)}\n` }] });
    expect((await e.advance(1)).stage).toBe("g1");
    await e.decideG1(1, { person: "Rina", role: "Owner" }, "approve", "");
    const run = await e.advance(1);
    expect(run.stage).toBe("verified");
    expect((await git(p.dir, "show", `${run.reviewSha!}:.aidlc/project.json`)).out).toContain("command of the request");
    expect(run.preview?.healthy).toBe(true);
    expect(await answer(run.preview!.url)).toBe("run 1");
  });

  test("a tag named main never stands in for the main branch: its settings are not read", async () => {
    const p = await project("pv-tag", SERVER);
    const file = path.join(p.dir, ".aidlc/project.json");
    const good = readFileSync(file, "utf8");
    const cfg = JSON.parse(good) as { deploy: { preview: Record<string, unknown> } };
    cfg.deploy.preview.command = ["bun", "-e", "process.exit(3)"];
    await git(p.dir, "checkout", "-q", "-b", "elsewhere");
    writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`);
    await git(p.dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "another command");
    await git(p.dir, "tag", "main");
    await git(p.dir, "checkout", "-q", "main");
    await p.submit(1);
    const run = await p.engine().advance(1);
    expect(run.stage).toBe("verified");
    expect(run.preview?.healthy).toBe(true);
    expect(await answer(run.preview!.url)).toBe("run 1");
  });

  test("main has no test server settings: none starts, even when the request adds them; the log says they apply after the merge", async () => {
    const p = await project("pv-added", undefined);
    await p.submit(1);
    const settings = JSON.parse(readFileSync(path.join(p.dir, ".aidlc/project.json"), "utf8")) as Record<string, unknown>;
    settings.deploy = { preview: SERVER, healthTimeoutSec: 20 };
    const e = p.engine({ builds: [{ ".aidlc/project.json": `${JSON.stringify(settings, null, 2)}\n` }] });
    expect((await e.advance(1)).stage).toBe("g1");
    await e.decideG1(1, { person: "Rina", role: "Owner" }, "approve", "");
    const run = await e.advance(1);
    expect(run.stage).toBe("verified");
    expect(run.preview ?? null).toBeNull();
    expect(readPreviewSlot(p.home, 1)).toBeNull();
    expect(run.log.find((x) => x.title === "Test server not started")?.text).toBe(
      "Main has no test server settings, so this run has no test server. Settings in this request take effect once it is merged; the final approval does not wait for one.");
  });

  test("sent back to fix: the server stops; once QA passes again a new one serves the new commit", async () => {
    const p = await project("pv-rework", SERVER);
    await p.submit(1);
    const first = await p.engine().advance(1);
    expect(first.preview?.healthy).toBe(true);
    const back = await p.engine().decideG2(1, DIMAS, "rework", "The label still reads wrong.", first.reviewSha!);
    expect(back.preview ?? null).toBeNull();
    expect(await answer(first.preview!.url)).toBeNull();
    const again = await p.engine().advance(1);
    expect(again.stage).toBe("verified");
    expect(again.preview?.healthy).toBe(true);
    expect((await git(readPreviewSlot(p.home, 1)!.dir, "rev-parse", "HEAD")).out.trim()).toBe(again.reviewSha!);
    expect(await answer(again.preview!.url)).toBe("run 1");
  });

  test("the kill switch stops it", async () => {
    const p = await project("pv-kill", SERVER);
    await p.submit(1);
    const run = await p.engine().advance(1);
    expect(await answer(run.preview!.url)).toBe("run 1");
    const e = p.engine();
    await e.killAll(ADMIN, "Stop everything.");
    expect((await e.load(1)).stage).toBe("killed");
    expect(await answer(run.preview!.url)).toBeNull();
    expect(readPreviewSlot(p.home, 1)).toBeNull();
  });

  test("a server that fails its health check: said in the log, nothing left running, and the run still waits at G2", async () => {
    const p = await project("pv-bad", { command: ["bun", "-e", "process.exit(3)"], health: "/health" });
    await p.submit(1);
    const run = await p.engine().advance(1);
    expect(run.stage).toBe("verified");
    expect(run.preview).toMatchObject({ healthy: false });
    expect(run.log.some((e) => e.title === "Test server is not healthy")).toBe(true);
    expect(readPreviewSlot(p.home, 1)).toBeNull();
  });

  test("parked for a G2 timeout it stops; resumed at G2, a new one starts (review B4)", async () => {
    const p = await project("pv-resume", SERVER);
    await p.submit(1);
    const first = await p.engine().advance(1);
    expect(await answer(first.preview!.url)).toBe("run 1");
    const late = p.engine({}, { now: () => Date.now() + 10 * 3_600_000, gateSlaMs: 1_000 });
    let r = first;
    for (let i = 0; i < 3 && r.stage !== "parked"; i++) r = (await late.step(1)).run;
    expect([r.stage, r.parkCause, r.preview ?? null]).toEqual(["parked", "g2Timeout", null]);
    expect(await answer(first.preview!.url)).toBeNull();
    const back = await p.engine().decideParked(1, DIMAS, "resume", "Back to decide it.");
    expect([back.stage, back.preview ?? null]).toEqual(["verified", null]);
    const again = (await p.engine().step(1)).run;
    expect(again.preview?.healthy).toBe(true);
    expect(await answer(again.preview!.url)).toBe("run 1");
    // Once it runs, a later step starts nothing more.
    expect((await p.engine().step(1)).run.log).toHaveLength(again.log.length);
    // QA's verdict on the same commit still stands: the final approval merges, and the server stops.
    const merged = await p.engine().decideG2(1, DIMAS, "approve", "Tried it", again.reviewSha!);
    expect(merged.stage).toBe("merged");
    expect(await answer(again.preview!.url)).toBeNull();
  });

  test("a project without deploy.preview: resumed at G2, the gate's clock still runs (review B4)", async () => {
    const p = await project("pv-resume-none", undefined);
    await p.submit(1);
    await p.engine().advance(1);
    const late = p.engine({}, { now: () => Date.now() + 10 * 3_600_000, gateSlaMs: 1_000 });
    let r = (await late.step(1)).run;
    for (let i = 0; i < 3 && r.stage !== "parked"; i++) r = (await late.step(1)).run;
    expect(r.parkCause).toBe("g2Timeout");
    expect((await p.engine().decideParked(1, DIMAS, "resume", "Back.")).stage).toBe("verified");
    const later = p.engine({}, { now: () => Date.now() + 20 * 3_600_000, gateSlaMs: 1_000 });
    const next = (await later.step(1)).run;
    expect(next.escalated).toBe(true);
    expect(next.log.some((e) => e.title.startsWith("Test server"))).toBe(false);
  });

  test("a test server that cannot start is said in the log; QA is not run again and the run waits at G2 (review B4)", async () => {
    const p = await project("pv-nostart", SERVER);
    // The engine's preview folder is a file: its worktree cannot be made.
    mkdirSync(p.home, { recursive: true });
    writeFileSync(path.join(p.home, "preview"), "not a folder\n");
    await p.submit(1);
    const run = await p.engine().advance(1);
    expect([run.stage, run.preview ?? null]).toEqual(["verified", null]);
    expect(run.log.at(-1)).toMatchObject({ title: "Test server is not healthy", text: expect.stringContaining("The test server could not start:") });
    expect(run.log.filter((e) => e.title.startsWith("QA verdict"))).toHaveLength(1);
    expect(run.log.some((e) => e.title.startsWith("Step interrupted"))).toBe(false);
  });

  test("no deploy.preview: no test server and no event; settings that cannot be read say why and start nothing", async () => {
    const none = await project("pv-none", undefined);
    await none.submit(1);
    const run = await none.engine().advance(1);
    expect([run.stage, run.preview ?? null]).toEqual(["verified", null]);
    expect(run.log.some((e) => e.title.startsWith("Test server"))).toBe(false);
    const bad = await project("pv-badcfg", { command: ["bun", "deploy/serve.ts"], health: "http://127.0.0.1:1/health" });
    await bad.submit(1);
    const r2 = await bad.engine().advance(1);
    expect([r2.stage, r2.preview ?? null]).toEqual(["verified", null]);
    expect(r2.log.find((e) => e.title === "Test server is not healthy")?.text).toContain("deploy.preview.health must be a path");
  });
});

