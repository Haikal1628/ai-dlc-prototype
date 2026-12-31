// PRD 8.6: the worker's look at the live apps, which stored state it goes by and what it leaves for the page and the people.
// How an app is asked and started again is the engine's, with tests of its own (`apps/engine/test/live-watch.test.ts`).
import { afterAll, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { readSlot, stopOwn, writeSlot } from "@starterkit/engine/src/deploy";
import { createFixture } from "@starterkit/engine/src/fixture";
import { git, ORCHESTRATOR } from "@starterkit/engine/src/git";
import type { LiveCheck } from "@starterkit/shared/aidlc/live-check";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import type { AidlcProjectDto, AidlcRunDetailDto } from "@starterkit/shared/contracts/aidlc";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { boss } from "../../../../kernel/jobs";
import { trySessionLock } from "../../../../kernel/locks";
import { activity } from "../../../audit";
import { fanoutNotification, notificationEvents, notificationItems, registerNotifications } from "../../../notifications";
import { spaces } from "../../../spaces";
import { recordDecision } from "../../decisions";
import { liveHandlers, liveWatch, lookAtLive, type Look } from "../../live-watch";
import { sweepNotices } from "../../notice-sweep";
import { aidlcNotifications } from "../../notifications";
import { aidlcProjects, aidlcRuns } from "../../schema";
import { deployHome, reposRoot } from "../../service";
import { aidlcHandlers, startLiveWatch } from "../../worker";
import { PgRunStore } from "../../store";
import { aidlcFixture, onlyAnaIsAdmin, type Person } from "./fixture";

setDefaultTimeout(60_000);
registerNotifications(aidlcNotifications);
const SHA = "e".repeat(40), repo = path.join(reposRoot()!, "live-watch-app"), made = [repo];
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
let f: Awaited<ReturnType<typeof aidlcFixture>>, projectId: string;
beforeEach(async () => {
  f = await aidlcFixture();
  await onlyAnaIsAdmin(f.ids.ana);
  projectId = Bun.randomUUIDv7();
  mkdirSync(path.join(repo, ".git"), { recursive: true });
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: "live-watch-app" });
  const deploy = path.join(deployHome(projectId), "deploy");
  made.push(deployHome(projectId));
  mkdirSync(deploy, { recursive: true });
  writeFileSync(path.join(deploy, "production.json"), "{}");
});
const NOW = Date.now();
const check = (c: Partial<LiveCheck> = {}): LiveCheck => ({ run: 1, sha: SHA, ok: true, at: NOW, since: NOW, why: null, detail: null, restartedAt: null, tries: 0, next: null, missed: false, ...c });
/** One round of the worker with an engine that answers `c`; what it was asked with. */
async function round(c: LiveCheck | null, signal = new AbortController().signal) {
  const asked: Parameters<Look>[0][] = [];
  await lookAtLive(db, async (x) => { asked.push(x); return c; }, signal);
  return asked;
}
const kept = async () => (await db.select({ c: aidlcProjects.liveCheck }).from(aidlcProjects).where(eq(aidlcProjects.id, projectId)))[0]!.c;
const turn = (body: object, who: Person = "owen") => call("POST", `${f.base}/project/live`, { token: f.token[who], body });
/** A request as it stands, released by Owen when `released`. */
async function request(n: number, set: Partial<RunState> & { stage: RunState["stage"] }, released = false) {
  const base = requestRecord({ id: n, title: "Add a due date", text: "Show when a task is due.", requester: f.ids.rina, at: NOW });
  const out = recordWith(base.record, { ...base.record.run, applying: null, ...set });
  await new PgRunStore({ spaceId: f.spaceId, projectId, source: "live" }).create(out.record, [...base.events, ...out.events]);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n)));
  if (released) await recordDecision(db as never, { spaceId: f.spaceId, runId: row!.id, events: [], fallbackSeq: 1, gate: "g3", choice: "release", personId: f.ids.owen, role: "Owner", boundTo: SHA, reason: "Checked" });
  return row!.id;
}

describe("the worker's look at a live app", () => {
  it("what it saw stays with the project, is handed to the next look, and is written again only when it changed or a minute has passed", async () => {
    expect((await round(check()))[0]).toMatchObject({ repo, home: deployHome(projectId), was: null });
    expect(await kept()).toEqual(check());
    expect((await round(check({ at: NOW + 30_000 })))[0]!.was).toEqual(check());
    expect((await kept())!.at).toBe(NOW);
    await round(check({ at: NOW + 60_000 }));
    expect((await kept())!.at).toBe(NOW + 60_000);
    await round(check({ at: NOW + 61_000, ok: false, why: "failed", detail: "exited with code 1." }));
    expect(await kept()).toMatchObject({ ok: false, why: "failed" });
    // Nothing is live any more.
    await round(null);
    expect(await kept()).toBeNull();
  });

  it.each([
    ["a release", { stage: "releasing", applying: { kind: "release", by: "x", sha: SHA } }],
    ["a rollback", { stage: "live", applying: { kind: "rollback", by: "x", sha: SHA } }],
    ["a rollback left unfinished", { stage: "parked", from: "live", parkCause: "rollbackFailed" }],
  ] as const)("%s has production: nobody else starts anything there", async (_what, set) => {
    await request(1, set as unknown as Partial<RunState> & { stage: RunState["stage"] });
    expect(await round(check())).toHaveLength(0);
  });

  it("the step that changes production holds its lock: the look waits for the next round", async () => {
    await trySessionLock(db.$client, "aidlcProduction", projectId, async () => { expect(await round(check())).toHaveLength(0); });
    expect(await round(check())).toHaveLength(1);
  });

  it("an archived project's app is looked at like any other; a project that never released is not; one that fails does not keep the others", async () => {
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    expect(await round(null)).toHaveLength(1);
    await db.update(spaces).set({ status: "active" }).where(eq(spaces.id, f.spaceId));
    await lookAtLive(db, async () => { throw new Error("git is gone"); }, new AbortController().signal);
    expect(await kept()).toBeNull();
    rmSync(path.join(deployHome(projectId), "deploy/production.json"));
    expect(await round(check())).toHaveLength(0);
  });

  it("the worker as it runs: an app whose process ended with the computer answers again, with its key, and the page's state is stored", async () => {
    const slug = `live-app-${process.pid}`, dir = path.join(reposRoot()!, slug), home = deployHome(projectId);
    made.push(dir);
    await createFixture(dir);
    const free = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") }), url = `http://127.0.0.1:${free.port}/health`;
    await free.stop(true);
    writeFileSync(path.join(dir, "serve.ts"), 'Bun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), fetch: () => new Response(`${process.env.AIDLC_DEPLOY_SHA} ${process.env.APP_KEY}`) });');
    const settings = path.join(dir, ".aidlc/project.json");
    writeFileSync(settings, JSON.stringify({ ...JSON.parse(readFileSync(settings, "utf8")), deploy: {
      staging: { command: ["bun", "serve.ts"], health: "http://127.0.0.1:12000/health" }, production: { command: ["bun", "serve.ts"], health: url, secrets: ["APP_KEY"] }, healthTimeoutSec: 20,
    } }));
    await git(dir, "add", "-A");
    await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "Set up deploy");
    const sha = (await git(dir, "rev-parse", "HEAD")).out.trim(), ended = Bun.spawn([process.execPath, "-e", "0"]);
    await ended.exited;
    writeSlot(home, "production", { run: 1, sha, pid: ended.pid, startedAt: Date.now(), dir: null, at: Date.now() });
    writeFileSync(path.join(home, "deploy/secrets.json"), JSON.stringify({ APP_KEY: "key-value" }));
    await db.update(aidlcProjects).set({ repoPath: slug }).where(eq(aidlcProjects.id, projectId));
    const stop = startLiveWatch(db);
    try {
      while (!(await kept())) await Bun.sleep(100);
      expect(await kept()).toMatchObject({ run: 1, sha, ok: true, restartedAt: expect.any(Number) });
      expect(await (await fetch(url)).text()).toBe(`${sha} key-value`);
      // The worker goes, the app stays.
      await stop();
      expect((await fetch(url)).status).toBe(200);
      // A person turns it off, and on again: the job the page's button sends does it, not the next round.
      await request(1, { stage: "live" }, true);
      const job = () => aidlcHandlers(db)["aidlc.live"]({ id: "j", data: { spaceId: f.spaceId, projectId } });
      expect((await turn({ on: false, reason: "Wrong prices on the page." })).status).toBe(200);
      await job();
      expect(await kept()).toMatchObject({ ok: false, why: "off" });
      expect(await fetch(url).then(() => "answers", () => "gone")).toBe("gone");
      expect((await turn({ on: true })).status).toBe(200);
      await job();
      expect(await kept()).toMatchObject({ ok: true, why: null, restartedAt: null });
      expect(await (await fetch(url)).text()).toBe(`${sha} key-value`);
    } finally {
      await stop();
      await stopOwn(readSlot(home, "production")!);
    }
  });

  it("looks as soon as the worker starts; a worker that stops ends the look under way", async () => {
    let signal: AbortSignal | undefined;
    const stop = liveWatch(db, (x) => { signal = x.signal; return new Promise((done) => x.signal.addEventListener("abort", () => done(x.was))); }, 3_600_000);
    while (!signal) await Bun.sleep(10);
    await stop();
    expect(signal.aborted).toBe(true);
    expect(await kept()).toBeNull();
  });
});

describe("turning the live app off and on", () => {
  /** The engine's record of the version in production: its own process, or one a deploy script put live (no process). */
  const slot = (pid: number | null, run = 1) => writeSlot(deployHome(projectId), "production", { run, sha: SHA, pid, startedAt: null, dir: null, at: NOW });
  const row = async () => (await db.select().from(aidlcProjects).where(eq(aidlcProjects.id, projectId)))[0]!;
  const said = async (r: Response) => [r.status, ((await r.json()) as { error: { message: string } }).error.message];
  const page = async (id: string, who: Person) => (await (await call("GET", `${f.base}/runs/${id}`, { token: f.token[who] })).json()) as AidlcRunDetailDto;

  it("the Product Owner turns it off with a reason: the next look is told so, the pages say who and why, and it is in the activity log once", async () => {
    const id = await request(1, { stage: "live" }, true);
    slot(4_000_000);
    expect((await call("GET", `${f.base}/project`, { token: f.token.rina })).status).toBe(200);
    const out = (await (await turn({ on: false, reason: "Wrong prices on the page." })).json()) as AidlcProjectDto;
    expect(out.liveApp).toMatchObject({ run: 1, runId: id, ours: true, check: null, off: { byName: expect.stringContaining("Owen"), reason: "Wrong prices on the page.", at: expect.any(Number) } });
    expect((await turn({ on: false, reason: "Again." })).status).toBe(200);
    expect((await row()).liveOff).toMatchObject({ by: f.ids.owen, reason: "Wrong prices on the page." });
    expect((await round(check({ ok: false, why: "off" })))[0]).toMatchObject({ off: true });
    expect(await page(id, "owen")).toMatchObject({ liveCheck: { ok: false, why: "off" }, liveOff: { reason: "Wrong prices on the page." }, liveSwitch: true });
    expect((await page(id, "rina")).liveSwitch).toBe(false);
    // The Admin turns it on.
    expect(((await (await turn({ on: true }, "ana")).json()) as AidlcProjectDto).liveApp).toMatchObject({ off: null, check: { why: "off" } });
    expect((await round(check()))[0]).toMatchObject({ off: false });
    const log = (await db.select({ before: activity.before, after: activity.after }).from(activity).where(eq(activity.action, "aidlc.project_live")).orderBy(activity.id));
    expect(log).toEqual([{ before: { on: true }, after: { on: false, reason: "Wrong prices on the page." } }, { before: { on: false }, after: { on: true } }]);
  });

  it("not without a session, by a Member or without a reason; not when nothing is live, when a script put it live, or during a release", async () => {
    const off = { on: false, reason: "Wrong prices on the page." };
    expect((await call("POST", `${f.base}/project/live`, { body: off })).status).toBe(401);
    expect((await turn(off, "rina")).status).toBe(403);
    expect((await turn({ on: false })).status).toBe(400);
    expect((await turn({ on: false, reason: "  " })).status).toBe(400);
    expect(await said(await turn(off))).toEqual([409, "No version of this project is live, so there is nothing to turn off."]);
    slot(null);
    expect((await said(await turn(off)))[1]).toContain("own deploy script put the app live");
    slot(4_000_000);
    await request(1, { stage: "releasing", applying: { kind: "release", by: "x", sha: SHA } } as never);
    expect(await said(await turn(off))).toEqual([409, "A release or a rollback of this project is under way. Try again once it is done."]);
    expect((await row()).liveOff).toBeNull();
  });

  it("an archived project's app can be turned off, and on again only once the project is restored", async () => {
    const id = await request(1, { stage: "live" }, true);
    slot(4_000_000);
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    expect((await page(id, "owen")).liveSwitch).toBe(true);
    expect((await turn({ on: false, reason: "Nobody uses it." })).status).toBe(200);
    expect((await page(id, "owen")).liveSwitch).toBe(false);
    expect((await turn({ on: true })).status).toBe(409);
    expect((await row()).liveOff).not.toBeNull();
    await db.update(spaces).set({ status: "active" }).where(eq(spaces.id, f.spaceId));
    expect((await turn({ on: true })).status).toBe(200);
  });

  it("a rollback decided while it is off turns it on: the version before is to run", async () => {
    await request(1, { stage: "live" }, true);
    const id = await request(2, { stage: "live" }, true);
    slot(4_000_000, 2);
    expect((await turn({ on: false, reason: "Wrong prices on the page." })).status).toBe(200);
    expect((await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "rollback", reason: "Wrong prices." } })).status).toBe(200);
    expect((await row()).liveOff).toBeNull();
  });

  it("while something else has production, the job comes back soon instead of being lost", async () => {
    const asked: boolean[] = [], job = liveHandlers(db, async (x) => { asked.push(x.off); return null; })["aidlc.live"], data = { spaceId: f.spaceId, projectId };
    const waiting = async () => (await (await boss()).findJobs("aidlc.live", { key: projectId, queued: true })).length;
    const had = await waiting();
    await trySessionLock(db.$client, "aidlcProduction", projectId, () => job({ id: "j", data }));
    expect([asked.length, (await waiting()) - had]).toEqual([0, 1]);
    await job({ id: "j", data });
    expect(asked).toEqual([false]);
    // Deleted meanwhile: nothing to do, and no error.
    await job({ id: "j", data: { ...data, projectId: Bun.randomUUIDv7() } });
  });
});

describe("what people see of it", () => {
  const seen = async (id: string) => ((await (await call("GET", `${f.base}/runs/${id}`, { token: f.token.rina })).json()) as Pick<AidlcRunDetailDto, "liveCheck">).liveCheck;

  it("the page of the version that is live says how it is; another request's page does not", async () => {
    const old = await request(1, { stage: "live" }, true), now = await request(2, { stage: "live" }, true);
    expect(await seen(now)).toBeNull();
    await round(check({ run: 2, ok: false, why: "taken" }));
    expect(await seen(now)).toEqual({ ok: false, at: NOW, since: NOW, why: "taken", detail: null, restartedAt: null });
    expect(await seen(old)).toBeUndefined();
    // Another version is in production by now than the one that was looked at.
    await round(check({ run: 1 }));
    expect(await seen(now)).toBeNull();
  });

  const told = async () => { await sweepNotices(db); return db.select().from(notificationEvents).where(eq(notificationEvents.type, "aidlc.live_down")); };
  const who = (ids: string[]) => (Object.keys(f.ids) as Person[]).filter((p) => ids.includes(f.ids[p])).sort();

  it("down for more than three minutes: its Product Owners and the Admin are told once, not for a short stop, and not when it is well again before it arrives", async () => {
    const id = await request(1, { stage: "live" }, true), since = Date.now() - 4 * 60_000;
    await round(check({ ok: false, why: "failed", at: Date.now(), since: Date.now() - 60_000 }));
    expect(await told()).toHaveLength(0);
    await round(check({ ok: false, why: "failed", at: Date.now(), since }));
    const [e, ...rest] = await told();
    expect(rest).toHaveLength(0);
    expect(who(e!.recipientIds)).toEqual(["ana", "owen"]);
    expect(await told()).toHaveLength(1);
    await fanoutNotification(db, { eventId: e!.id, spaceId: e!.spaceId });
    const inbox = (await (await call("GET", "/v1/notifications", { token: f.token.owen })).json()) as { items: { title: string; body: string; href: string }[] };
    expect(inbox.items[0]).toMatchObject({ title: "The live app is down", body: "Tasks app stopped, and starting it again did not work. The worker keeps trying.", href: `/aidlc/requests/${id}` });

    // People still use the app of an archived project.
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    await round(check({ ok: false, why: "taken", at: Date.now(), since: since - 1_000 }));
    expect(await told()).toHaveLength(2);
    await db.update(spaces).set({ status: "active" }).where(eq(spaces.id, f.spaceId));
    // Turned off by a person: nobody is told.
    await round(check({ ok: false, why: "off", at: Date.now(), since: since - 2_000 }));
    expect(await told()).toHaveLength(2);

    const later = Date.now() - 200_000;
    await round(check({ ok: false, why: "unhealthy", at: Date.now(), since: later }));
    const again = (await told()).find((x) => x.eventKey === `${projectId}:${later}`)!;
    await round(check({ at: Date.now() }));
    await fanoutNotification(db, { eventId: again.id, spaceId: again.spaceId });
    expect(await db.select().from(notificationItems).where(eq(notificationItems.eventId, again.id))).toHaveLength(0);
  });
});
