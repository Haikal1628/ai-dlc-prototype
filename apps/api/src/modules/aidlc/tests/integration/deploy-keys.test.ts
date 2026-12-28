// Kontrak G3 section 6: the keys a project's releases need, filled in on its Settings by the app's Admin. A value goes in
// and never comes out: not in an answer, the activity log or the table; the worker alone reads it, for a deploy step.
import { afterAll, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { createFixture } from "@starterkit/engine/src/fixture";
import { git, ORCHESTRATOR } from "@starterkit/engine/src/git";
import type { LiveCheck } from "@starterkit/shared/aidlc/live-check";
import { deployReadiness, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import type { DeployKeysDto } from "@starterkit/shared/contracts/aidlc";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { boss, QUEUES } from "../../../../kernel/jobs";
import { activity } from "../../../audit";
import { spaces } from "../../../spaces";
import { deployKeyValues } from "../../deploy-keys";
import { lookAtLive } from "../../live-watch";
import { aidlcDeployKeys, aidlcProjects, aidlcRuns } from "../../schema";
import { deployHome, reposRoot } from "../../service";
import { PgRunStore } from "../../store";
import { advanceRun } from "../../worker";
import { aidlcFixture, onlyAnaIsAdmin, type Person } from "./fixture";

setDefaultTimeout(60_000);
const slug = `deploy-keys-${process.pid}`, dir = path.join(reposRoot()!, slug), VALUE = "s3cret-Value-1";
const made: string[] = [dir];
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
let f: Awaited<ReturnType<typeof aidlcFixture>>, projectId: string, url: string;
beforeEach(async () => {
  f = await aidlcFixture();
  await onlyAnaIsAdmin(f.ids.ana);
  projectId = Bun.randomUUIDv7();
  if (!existsSync(dir)) await createFixture(dir);
  await settings({ secrets: ["DEPLOY_TOKEN", "DB_URL"] });
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: slug });
  made.push(deployHome(projectId));
  mkdirSync(path.join(deployHome(projectId), "deploy"), { recursive: true });
  url = `${f.base}/project/deploy-keys`;
});
/** Main's deploy settings; null: none. */
async function settings(production: object | null) {
  const file = path.join(dir, ".aidlc/project.json"), { deploy: _old, ...rest } = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify(production ? { ...rest, deploy: { staging: { command: ["bun", "s.ts"], health: "http://127.0.0.1:12000/h" }, production: { command: ["bun", "s.ts"], health: "http://127.0.0.1:12001/h", ...production } } } : rest));
  await git(dir, "add", "-A");
  await git(dir, ...ORCHESTRATOR, "commit", "-q", "--allow-empty", "-m", "Settings");
}
const read = async (who: Person = "ana") => (await (await call("GET", url, { token: f.token[who] })).json()) as DeployKeysDto;
const put = (body: object, who: Person = "ana") => call("PUT", url, { token: f.token[who], body });
const values = () => db.transaction((tx) => deployKeyValues(tx, projectId));
const file = (x: object) => writeFileSync(path.join(deployHome(projectId), "deploy/secrets.json"), JSON.stringify(x));

describe("the deploy keys on a project's Settings", () => {
  it("names what main's settings ask for; an Admin fills one in, replaces it and removes it; the value never comes back", async () => {
    expect(await read()).toEqual({ settings: "ok", waiting: [], mayEdit: true, keys: ["DEPLOY_TOKEN", "DB_URL"].map((name) => ({ name, needed: true, from: null, at: null, byName: null })) });
    const r = await put({ name: "DEPLOY_TOKEN", value: `  ${VALUE}\n` }), text = await r.text();
    expect(r.status).toBe(200);
    expect((JSON.parse(text) as DeployKeysDto).keys[0]).toEqual({ name: "DEPLOY_TOKEN", needed: true, from: "app", at: expect.any(String), byName: "Ana" });
    expect(await values()).toEqual(new Map([["DEPLOY_TOKEN", VALUE]]));
    // Several lines stay several lines: a private key is one value.
    const pem = "-----BEGIN KEY-----\nabc\n-----END KEY-----";
    expect((await put({ name: "DEPLOY_TOKEN", value: pem })).status).toBe(200);
    expect((await values()).get("DEPLOY_TOKEN")).toBe(pem);
    const [row] = await db.select().from(aidlcDeployKeys).where(eq(aidlcDeployKeys.projectId, projectId));
    expect((await put({ name: "DEPLOY_TOKEN", value: null })).status).toBe(200);
    expect(await values()).toEqual(new Map());
    // Removing what is not there changes nothing and is not logged.
    expect((await put({ name: "DEPLOY_TOKEN", value: null })).status).toBe(200);
    const log = await db.select().from(activity).where(eq(activity.action, "aidlc.deploy_key")).orderBy(activity.id);
    expect(log.map((x) => [x.before, x.after])).toEqual([
      [{ key: "DEPLOY_TOKEN", set: false }, { key: "DEPLOY_TOKEN", set: true }], [{ key: "DEPLOY_TOKEN", set: true }, { key: "DEPLOY_TOKEN", set: true }], [{ key: "DEPLOY_TOKEN", set: true }, { key: "DEPLOY_TOKEN", set: false }],
    ]);
    for (const seen of [text, JSON.stringify(await read()), JSON.stringify(log), JSON.stringify(row)]) for (const v of [VALUE, "BEGIN KEY", "abc\\n"]) expect(seen).not.toContain(v);
  });

  it("only an Admin fills them in; the Product Owner reads which are set, a Member nothing", async () => {
    expect((await read("owen")).mayEdit).toBe(false);
    expect((await put({ name: "DB_URL", value: VALUE }, "owen")).status).toBe(403);
    expect((await call("GET", url, { token: f.token.rina })).status).toBe(403);
    expect((await put({ name: "DB_URL", value: VALUE }, "rina")).status).toBe(403);
    expect(await values()).toEqual(new Map());
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    expect((await read()).mayEdit).toBe(false);
    expect((await put({ name: "DB_URL", value: VALUE })).status).toBe(409);
  });

  it.each([
    ["a name that changes how programs run", { name: "PATH", value: VALUE }], ["the engine's own", { name: "AIDLC_LIVE", value: VALUE }], ["not a name", { name: "deploy token", value: VALUE }],
    ["too short to hide in a log", { name: "DB_URL", value: " abc " }], ["empty", { name: "DB_URL", value: "" }], ["too long", { name: "DB_URL", value: "x".repeat(8001) }],
    ["a null character", { name: "DB_URL", value: "abcd\0efgh" }], ["no value", { name: "DB_URL" }],
  ])("%s is refused, and the answer never repeats the value", async (_what, b) => {
    const r = await put(b), text = await r.text();
    expect(r.status).toBe(400);
    expect(text).not.toContain(VALUE);
    expect(await values()).toEqual(new Map());
  });

  it("the settings: none, not valid, or a folder that can't be read; a key only an earlier version used stays until it is removed", async () => {
    await put({ name: "DB_URL", value: VALUE });
    await settings({ secrets: ["DEPLOY_TOKEN"] });
    expect((await read()).keys.map((x) => [x.name, x.needed, x.from])).toEqual([["DEPLOY_TOKEN", true, null], ["DB_URL", false, "app"]]);
    await settings(null);
    expect(await read()).toMatchObject({ settings: "none", keys: [{ name: "DB_URL", needed: false }] });
    await settings({ secrets: "all of them" });
    expect((await read()).settings).toBe("broken");
    await db.update(aidlcProjects).set({ repoPath: "gone-folder" }).where(eq(aidlcProjects.id, projectId));
    expect((await read()).settings).toBe("unreadable");
  });

  it("the file on the server still counts where the page holds no value; the page's value wins, and only the page's can be removed here", async () => {
    file({ DEPLOY_TOKEN: "from-the-file", DB_URL: "" });
    expect((await read()).keys.map((x) => x.from)).toEqual(["file", null]);
    const refused = await put({ name: "DEPLOY_TOKEN", value: null });
    expect([refused.status, await refused.text()]).toEqual([409, expect.stringContaining("in a file on the server")]);
    await put({ name: "DEPLOY_TOKEN", value: VALUE });
    expect((await read()).keys[0]!.from).toBe("app");
  });

  it("a value that can't be decrypted any more, or was copied from another project, counts as not set", async () => {
    await put({ name: "DB_URL", value: VALUE });
    await db.update(aidlcDeployKeys).set({ name: "DEPLOY_TOKEN" }).where(eq(aidlcDeployKeys.projectId, projectId));
    expect(await values()).toEqual(new Map());
    expect((await read()).keys.map((x) => [x.name, x.from, x.byName])).toEqual([["DEPLOY_TOKEN", null, null], ["DB_URL", null, null]]);
  });

  it("a live app that waits for its key is looked at right away, with the key in hand", async () => {
    const down: LiveCheck = { run: 1, sha: "e".repeat(40), ok: false, at: 1, since: 1, why: "key", detail: "DB_URL", restartedAt: null, tries: 0, next: null, missed: false };
    const jobs = async () => (await (await boss()).findJobs(QUEUES.aidlcLive, { key: projectId, queued: true })).length;
    writeFileSync(path.join(deployHome(projectId), "deploy/production.json"), JSON.stringify({ run: 1, sha: down.sha, pid: 1 }));
    await put({ name: "DEPLOY_TOKEN", value: VALUE });
    expect(await jobs()).toBe(0);
    await db.update(aidlcProjects).set({ liveCheck: down }).where(eq(aidlcProjects.id, projectId));
    await put({ name: "DB_URL", value: VALUE });
    expect(await jobs()).toBe(1);
    const given: Map<string, string>[] = [];
    await lookAtLive(db, async (x) => { given.push(x.keys); return null; }, new AbortController().signal);
    expect(given).toEqual([new Map([["DEPLOY_TOKEN", VALUE], ["DB_URL", VALUE]])]);
  });

  it("a request that stopped for a missing key is named, also one whose settings main has changed since; with the key it goes on", async () => {
    await settings({ secrets: ["DEPLOY_TOKEN"] });
    const sha = (await git(dir, "rev-parse", "HEAD")).out.trim();
    const base = requestRecord({ id: 3, title: "Add a due date", text: "Show when a task is due.", requester: f.ids.rina, at: 1 });
    const staging = { ...base.record.run, stage: "staging", applying: { kind: "staging", sha, ready: false } } as unknown as RunState;
    const stopped = deployReadiness(staging, { config: true, secrets: [{ name: "DEPLOY_TOKEN", set: false }] }, 2), out = recordWith(base.record, stopped);
    expect(stopped).toMatchObject({ stage: "parked", parkCause: "deployNotReady" });
    await new PgRunStore({ spaceId: f.spaceId, projectId, source: "live" }).create(out.record, [...base.events, ...out.events]);
    const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, 3)));
    await settings({ secrets: ["DB_URL"] });
    expect(await read()).toMatchObject({ waiting: [{ id: row!.id, number: 3 }], keys: [{ name: "DB_URL", needed: true }, { name: "DEPLOY_TOKEN", needed: true, from: null }] });

    // Resumed by the Admin: the worker's readiness check finds the key the page holds.
    await settings({ secrets: ["DEPLOY_TOKEN"] });
    const merged = (await git(dir, "rev-parse", "HEAD")).out.trim();
    await git(dir, "branch", "-f", "aidlc/run-3");
    const ready = async () => {
      const run = { ...staging, applying: { kind: "staging", sha: merged, ready: false } } as unknown as RunState;
      await db.update(aidlcRuns).set({ stage: "staging", record: { ...out.record, run } as never }).where(eq(aidlcRuns.id, row!.id));
      await advanceRun(db, { spaceId: f.spaceId, runId: row!.id }, { live: false });
      return ((await db.select({ record: aidlcRuns.record }).from(aidlcRuns).where(eq(aidlcRuns.id, row!.id)))[0]!.record as unknown as { run: RunState }).run.log.findLast((e) => e.readiness)?.readiness;
    };
    expect(await ready()).toEqual({ config: true, secrets: [{ name: "DEPLOY_TOKEN", set: false }] });
    await put({ name: "DEPLOY_TOKEN", value: VALUE });
    expect(await ready()).toEqual({ config: true, secrets: [{ name: "DEPLOY_TOKEN", set: true }] });
  });
});
