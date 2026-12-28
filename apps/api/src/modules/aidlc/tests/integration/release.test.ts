// The whole way of a request as people and the worker take it (PRD 8.6, kontrak G3): sent, approved and released through the
// routes, its steps done by the worker's own handler, until its version answers on this computer; then a second release and
// the way back. The agents are stubs; git, the database, the deploy commands and the app are real.
import { afterEach, beforeEach, expect, it, setDefaultTimeout } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readPreviewSlot, readSlot, stopOwn } from "@starterkit/engine/src/deploy";
import { createFixture } from "@starterkit/engine/src/fixture";
import { git, ORCHESTRATOR } from "@starterkit/engine/src/git";
import { stubAgents } from "@starterkit/engine/src/stub";
import { EVENT_TITLES } from "@starterkit/shared/aidlc/event-titles";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcEventDto, AidlcRunDetailDto } from "@starterkit/shared/contracts/aidlc";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { aidlcProjects } from "../../schema";
import { deployHome, reposRoot } from "../../service";
import { advanceRun } from "../../worker";
import { aidlcFixture, type Person } from "./fixture";

setDefaultTimeout(180_000);
const KEY = "key-9c1d-only-production-has-it", slug = `release-app-${process.pid}`, dir = path.join(reposRoot()!, slug);
/** Says which version runs, and whether it was handed the key. */
const SERVE = 'Bun.serve({ hostname: process.env.HOST, port: Number(process.env.PORT), fetch: () => new Response(`${process.env.AIDLC_DEPLOY_SHA} ${process.env.APP_KEY ? "with key" : "no key"}`) }); console.log(`key ${process.env.APP_KEY}`);';
let f: Awaited<ReturnType<typeof aidlcFixture>>, projectId: string, staging: string, production: string;
const freePort = async () => { const s = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("") }), url = `http://127.0.0.1:${s.port}/health`; await s.stop(true); return url; };
const answer = (url: string) => fetch(url, { signal: AbortSignal.timeout(2_000) }).then((r) => r.text(), () => null);
const main = async () => (await git(dir, "rev-parse", "main")).out.trim();

beforeEach(async () => {
  f = await aidlcFixture();
  projectId = Bun.randomUUIDv7();
  [staging, production] = [await freePort(), await freePort()];
  await createFixture(dir);
  mkdirSync(path.join(dir, "deploy"));
  writeFileSync(path.join(dir, "deploy/serve.ts"), SERVE);
  const settings = path.join(dir, ".aidlc/project.json"), command = ["bun", "deploy/serve.ts"];
  writeFileSync(settings, JSON.stringify({ ...JSON.parse(readFileSync(settings, "utf8")), deploy: { staging: { command, health: staging }, production: { command, health: production, secrets: ["APP_KEY"] }, healthTimeoutSec: 20 } }));
  await git(dir, "add", "-A");
  await git(dir, ...ORCHESTRATOR, "commit", "-q", "-m", "Set up deploy");
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: slug, live: true });
});
afterEach(async () => {
  const home = deployHome(projectId);
  for (const s of [readSlot(home, "staging"), readSlot(home, "production"), readPreviewSlot(home, 1), readPreviewSlot(home, 2)]) if (s?.pid != null) await stopOwn(s);
  for (const d of [dir, home]) rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

const json = async <T,>(r: Response, status = 200): Promise<T> => { const body: unknown = await r.json(); expect([r.status, status === r.status ? null : body]).toEqual([status, null]); return body as T; };
const read = async (id: string) => { const d = await json<AidlcRunDetailDto>(await call("GET", `${f.base}/runs/${id}`, { token: f.token.rina })); return { ...d, run: d.run as unknown as RunState }; };
const log = async (id: string) => (await json<{ items: AidlcEventDto[] }>(await call("GET", `${f.base}/runs/${id}/events?pageSize=100`, { token: f.token.rina }))).items;
/** What the queue does with a request's jobs, until it waits for a person. */
async function work(id: string) {
  for (let i = 0; i < 60; i++) if (!(await advanceRun(db, { spaceId: f.spaceId, runId: id }, { agents: () => stubAgents(), live: true, liveAgents: async () => stubAgents() })).more) return read(id);
  throw new Error("the request did not settle");
}
const decide = async (who: Person, id: string, body: object) => { await json(await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token[who], body })); return work(id); };
/** A request from sending it to the merge the Product Owner approves, and what the worker does with it from there. */
async function merged() {
  const { id } = await json<{ id: string }>(await call("POST", `${f.base}/runs`, { token: f.token.rina, body: { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." } }), 201);
  const checked = await work(id);
  expect(checked.stage).toBe("verified");
  return { id, at: await decide("owen", id, { gate: "g2", choice: "approve", reason: "", sha: checked.run.reviewSha! }) };
}

it("a request goes live with its key, the next one replaces it, and a rollback puts the first back", async () => {
  // A key nobody filled in: the request waits on the Admin, who does so on the project's Settings and lets it go on.
  const a = await merged();
  expect([a.at.stage, a.at.run.parkCause]).toEqual(["parked", "deployNotReady"]);
  await json(await call("PUT", `${f.base}/project/deploy-keys`, { token: f.token.ana, body: { name: "APP_KEY", value: KEY } }));
  expect((await decide("ana", a.id, { gate: "parked", choice: "resume", reason: "" })).stage).toBe("g3");
  const first = await main();
  expect([await answer(staging), await answer(production)]).toEqual([`${first} no key`, null]);

  expect((await decide("owen", a.id, { gate: "g3", choice: "release", reason: "Checked on the test server" })).stage).toBe("live");
  expect([await answer(staging), await answer(production)]).toEqual([null, `${first} with key`]);

  const b = await merged(), second = await main();
  expect(b.at.stage).toBe("g3");
  expect(await answer(production)).toBe(`${first} with key`);
  expect((await decide("owen", b.id, { gate: "g3", choice: "release", reason: "" })).stage).toBe("live");
  expect([second !== first, await answer(production)]).toEqual([true, `${second} with key`]);

  expect((await decide("owen", b.id, { gate: "rollback", reason: "The greeting is wrong" })).stage).toBe("rolledBack");
  expect(await answer(production)).toBe(`${first} with key`);
  expect((await read(a.id)).stage).toBe("live");

  // The page's log tells it in this order, and shows the key nowhere.
  const events = await log(b.id), of = [EVENT_TITLES.g3Released, EVENT_TITLES.live, EVENT_TITLES.rolledBack] as string[];
  expect(events.map((e) => String(e.event.title)).filter((t) => of.includes(t))).toEqual(of);
  expect(JSON.stringify([events, await log(a.id)])).not.toContain(KEY);
});
