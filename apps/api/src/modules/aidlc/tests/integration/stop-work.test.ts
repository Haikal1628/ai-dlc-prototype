// A person stops the work while a step is under way: Stop AI in the project or in every project, or an act on the run
// itself. The worker looks every two seconds and cuts the step off, so nobody pays for work that was stopped; before, an
// agent went on to the end of its step, which has no limit (PRD 1.27), and only the next step was held back.
import { afterAll, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { rmSync } from "node:fs";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { decideG1, decideParked, upgradeToFull, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import type { AgentInput } from "@starterkit/engine/src/agents";
import { createFixture } from "@starterkit/engine/src/fixture";
import { stubAgents } from "@starterkit/engine/src/stub";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { aidlcOrg, aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { advanceRun, workHome } from "../../worker";
import { aidlcFixture } from "./fixture";

setDefaultTimeout(120_000);
const SCRATCH = path.resolve(import.meta.dir, "../../../../../../..", ".superpowers", "scratch");
const DIR = `aidlc-worker-tests/stop-${process.pid}`;
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const ANA: Viewer = { person: "Ana", role: "Admin" }, OWEN: Viewer = { person: "Owen", role: "Owner" };
const CUT = "Step interrupted, cost unknown";
let f: Awaited<ReturnType<typeof aidlcFixture>>, projectId: string, id: string, n = 0;

afterAll(() => rmSync(path.join(SCRATCH, DIR), { recursive: true, force: true }));
beforeEach(async () => {
  f = await aidlcFixture();
  await db.delete(aidlcOrg);
  const repo = `${DIR}/${n++}`;
  await createFixture(path.join(SCRATCH, repo));
  projectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: repo });
  const out = requestRecord({ id: 1, ...LIGHT, requester: f.ids.rina, at: Date.now() });
  await new PgRunStore({ spaceId: f.spaceId, projectId }).create(out.record, out.events);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, 1)));
  id = row!.id;
});

type Agents = ReturnType<typeof stubAgents>;
const advance = (agents: Agents = stubAgents(), runId = id) => advanceRun(db, { spaceId: f.spaceId, runId }, { agents: () => agents });
const record = async () => (await db.select({ r: aidlcRuns.record }).from(aidlcRuns).where(eq(aidlcRuns.id, id)))[0]!.r as RunRecord;
const titles = async () => (await db.select({ e: aidlcRunEvents.event }).from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, id)).orderBy(asc(aidlcRunEvents.seq))).map((x) => (x.e as { title: string }).title);
/** What a person does to the run itself, written by someone else than its worker. */
async function act(f1: (r: RunState) => RunState | null) {
  const store = new PgRunStore({ spaceId: f.spaceId, projectId }), rec = (await store.load(1))!, out = recordWith(rec, f1(rec.run)!);
  await store.save(out.record, out.events, rec.seq);
}
async function until(stage: RunState["stage"]) {
  for (let i = 0; i < 30 && (await record()).run.stage !== stage; i++) await advance();
  expect((await record()).run.stage).toBe(stage);
}
/** The run's step with an agent (the Software Engineer) who works until somebody cuts it off; `meanwhile` runs once it is at work. */
async function cutOff(meanwhile: () => Promise<unknown>, role: "builder" | "planCheck" = "builder") {
  let begun = () => {};
  const atWork = new Promise<void>((done) => { begun = done; });
  const working = (i: AgentInput) => new Promise<never>((_, no) => {
    i.signal?.addEventListener("abort", () => no(new Error("the call was cut off")), { once: true });
    begun();
  });
  const step = advance({ ...stubAgents(), [role]: working });
  await atWork;
  const t0 = Date.now();
  await meanwhile();
  const out = await Promise.race([step, Bun.sleep(30_000).then(() => "still at work")]);
  expect(Date.now() - t0).toBeLessThan(15_000);
  return out;
}

const project = (on: boolean) => db.update(aidlcProjects).set({ killedAt: on ? new Date() : null, killReason: on ? "Wrong files." : null }).where(eq(aidlcProjects.id, projectId));
const everywhere = (on: boolean) => on ? db.insert(aidlcOrg).values({ id: true, killedAt: new Date(), killReason: "Wrong files." }) : db.delete(aidlcOrg);

describe("a person stops the work while a step is under way", () => {
  it.each([["the project", project], ["every project", everywhere]] as const)("Stop AI in %s: the agent ends within seconds and the run parks for that reason; turned on again and resumed, its step starts over", async (_, stopAi) => {
    await until("building");
    expect(await cutOff(() => stopAi(true))).toEqual({ stepped: true, more: true });
    expect(await advance()).toEqual({ stepped: false, more: false, why: "Wrong files." });
    const parked = await record();
    expect([parked.run.stage, parked.run.parkCause, parked.open, parked.run.costLowerBound]).toEqual(["parked", "killSwitch", null, true]);
    expect((await titles()).slice(-4)).toEqual(["Step started", CUT, "Kill switch is on", "Run parked"]);
    await stopAi(false);
    await act((r) => decideParked(r, ANA, "resume", "Fixed.", Date.now()));
    await until("verified");
    expect((await titles()).filter((t) => t === CUT)).toHaveLength(1);
  });

  it("turned on again before the run parked: the step just starts over", async () => {
    await until("building");
    expect(await cutOff(() => project(true))).toEqual({ stepped: true, more: true });
    await project(false);
    await until("verified");
    expect(await titles()).not.toContain("Run parked");
  });

  it("the run itself was changed meanwhile: its step ends too, that change stands, and the job is no failure", async () => {
    await until("building");
    expect(await cutOff(() => act((r) => upgradeToFull(r, OWEN, "Bigger than it looked.", Date.now())))).toEqual({ stepped: false, more: true, why: "A person changed this run while it was at work." });
    expect((await record()).run.stage).toBe("planning");
    await until("g1");
  });

  it("the plan is approved while it is still being checked: the check ends, and the work the plan asks for goes on", async () => {
    await until("building");
    await act((r) => upgradeToFull(r, OWEN, "Bigger than it looked.", Date.now()));
    await until("g1");
    expect(await cutOff(() => act((r) => decideG1(r, OWEN, "approve", "", Date.now())), "planCheck")).toEqual({ stepped: false, more: true, why: "A person changed this run while it was at work." });
    await until("verified");
  });

  it("its sender stops this one request: the agent ends within seconds, its turn goes to the next request, and once it goes on it waits for its turn and starts that step over", async () => {
    await until("building");
    const second = requestRecord({ id: 2, ...LIGHT, requester: f.ids.rina, at: Date.now() });
    await new PgRunStore({ spaceId: f.spaceId, projectId }).create(second.record, second.events);
    const [other] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, 2)));
    const send = async (what: string, body: object) => expect((await call("POST", `${f.base}/runs/${id}/${what}`, { token: f.token.rina, body })).status).toBe(200);
    const turn = async () => (await db.select({ s: aidlcProjects.slotRunId }).from(aidlcProjects).where(eq(aidlcProjects.id, projectId)))[0]!.s;
    expect(await advance(undefined, other!.id)).toMatchObject({ stepped: false, more: false });
    expect(await turn()).toBe(id);

    expect(await cutOff(() => send("stop", { reason: "Wrong page." }))).toEqual({ stepped: false, more: true, why: "A person changed this run while it was at work." });
    const paused = await record();
    expect([paused.run.stage, paused.run.parkCause, paused.run.from, paused.open, paused.run.costLowerBound]).toEqual(["parked", "stopped", "building", null, true]);
    expect((await titles()).slice(-4)).toEqual(["Step started", "Request stopped", CUT, "Run parked"]);
    expect(await advance()).toEqual({ stepped: false, more: false, why: "The run is parked: a person decides what happens next." });
    expect(await advance(undefined, other!.id)).toMatchObject({ stepped: true });
    expect(await turn()).toBe(other!.id);

    await send("decisions", { gate: "parked", choice: "resume", reason: "Carry on." });
    expect(await advance()).toMatchObject({ stepped: false, more: false });
    expect([(await record()).run.stage, (await titles()).at(-1)]).toEqual(["building", "Queued"]);
    for (let i = 0; i < 30 && (await advance(undefined, other!.id)).more; i++);
    await until("verified");
    expect((await titles()).filter((x) => x === CUT)).toHaveLength(1);
    // The step it was cut off in is the same try again: nothing counted against it.
    expect((await record()).run.totals).toEqual({ ci: 0, reworks: 0, replans: 0 });
  });

  it("closed and opened again (PRD 1.38): nothing starts by itself, and once it goes on its folder is made again from its branch, the work so far in it", async () => {
    await until("ci");
    const send = async (what: string, body: object) => expect((await call("POST", `${f.base}/runs/${id}/${what}`, { token: f.token.rina, body })).status).toBe(200);
    const head = (await record()).head, before = (await titles()).length;
    await send("stop", { reason: "" });
    await send("decisions", { gate: "parked", choice: "close", reason: "" });
    expect(await advance()).toEqual({ stepped: false, more: false, why: "The run has ended." });
    rmSync(workHome(projectId), { recursive: true, force: true });
    await send("reopen", { reason: "Needed after all." });
    expect(await advance()).toEqual({ stepped: false, more: false, why: "The run is parked: a person decides what happens next." });
    expect([(await record()).head, (await record()).run.from]).toEqual([head, "ci"]);
    await send("decisions", { gate: "parked", choice: "resume", reason: "" });
    await until("verified");
    expect((await titles()).slice(before).filter((x) => x === "Run branch created")).toEqual([]);
  });

  it("nobody stops it: a step that outlasts a few looks, with saves of its own, runs to its end", async () => {
    await until("building");
    const slow = { ...stubAgents(), builder: async (i: AgentInput) => { await Bun.sleep(5_000); expect(i.signal?.aborted).toBe(false); return stubAgents().builder(i); } };
    expect(await advance(slow)).toEqual({ stepped: true, more: true });
    expect((await record()).run.stage).toBe("ci");
    expect(await titles()).not.toContain(CUT);
  });
});
