// While AI is stopped (the project's kill switch or the organisation's, Q4), a request is still taken: it waits in the
// queue without parking and starts on its own once both switches are off, in the order requests came, under the queue's
// usual rules (one works per part, at most 5 wait). A periodic sweep (`startSweep`) starts them, so a worker that dies
// right after the switch goes off loses nothing. A run already under way parks as before (org-kill.test.ts).
import { afterAll, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { rmSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { createFixture } from "@starterkit/engine/src/fixture";
import { stubAgents } from "@starterkit/engine/src/stub";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { boss, QUEUES } from "../../../../kernel/jobs";
import { db } from "../../../../kernel/db";
import { spaces } from "../../../spaces";
import { aidlcOrg, aidlcParts, aidlcProjects, aidlcRuns } from "../../schema";
import { advanceRun, aidlcHandlers, startSweep } from "../../worker";
import { aidlcFixture } from "./fixture";

setDefaultTimeout(180_000);
const SCRATCH = path.resolve(import.meta.dir, "../../../../../../..", ".superpowers", "scratch");
const DIR = `aidlc-worker-tests/queue-${process.pid}`;
const NEED = { title: "Add a due date to tasks", text: "People want to see when a task is due." };
let f: Awaited<ReturnType<typeof aidlcFixture>>;
let admin: string;
let n = 0;
afterAll(() => rmSync(path.join(SCRATCH, DIR), { recursive: true, force: true }));
beforeEach(async () => {
  f = await aidlcFixture();
  await db.delete(aidlcOrg);
  admin = await platformAdmin();
  const repo = `${DIR}/${n++}`;
  await createFixture(path.join(SCRATCH, repo));
  await db.insert(aidlcProjects).values({ id: Bun.randomUUIDv7(), spaceId: f.spaceId, name: "Tasks app", repoPath: repo });
});
const json = async (r: Response) => (await r.json()) as Record<string, unknown>;
const send = () => call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED });
const sent = async () => {
  const r = await send();
  expect(r.status).toBe(201);
  return json(r);
};
const stopProject = async (on = true) => expect((await call("POST", `${f.base}/project/kill`, { token: f.token.ana, body: { on, reason: "Wrong test settings." } })).status).toBe(200);
const stopOrg = async (on = true) => expect((await call("POST", "/v1/aidlc/kill", { token: admin, body: { on, reason: "Wrong database in the test settings." } })).status).toBe(200);
const step = (id: string) => advanceRun(db, { spaceId: f.spaceId, runId: id }, { agents: () => stubAgents() });
const row = async (id: string) => (await db.select().from(aidlcRuns).where(eq(aidlcRuns.id, id)))[0]!;
type Held = { run: { stage: string; parkCause?: string; applying?: { kind: string } | null; log: { title: string; text?: string }[] } };
const STOPPED = "Waiting for its turn: the AI is stopped. It starts once the AI is turned on.";
/** The run's last line: what Home, the sidebar, Requests and the run page read its Queued state from. */
const last = async (id: string) => (await held(id)).run.log.at(-1);
const homeQueued = async () => ((await json(await call("GET", "/v1/aidlc/home", { token: f.token.rina }))).runs as { queued: number }).queued;
const held = async (id: string) => (await row(id)).record as Held;
const queued = async (id: string) => (await (await boss()).findJobs(QUEUES.aidlcAdvance, { key: id, queued: true })).length;
/** Started: its branch made, the start no longer pending. */
const started = async (id: string) => {
  const { run } = await held(id);
  return run.applying?.kind !== "start" && run.log.some((e) => e.title === "Run branch created");
};
/** Still waiting to start: not parked, its start not applied, Queued because AI is stopped (written when it was sent). */
async function waiting(id: string) {
  const { run } = await held(id);
  expect([run.stage, run.parkCause ?? null, run.applying?.kind]).toEqual(["intake", null, "start"]);
  expect(run.log.map((e) => e.title)).not.toContain("Run parked");
  expect(run.log.at(-1)).toMatchObject({ title: "Queued", text: STOPPED });
}

describe("a request sent before the project's parts are saved to main", () => {
  it("waits as Queued instead of being rejected, then starts by itself once the parts are written", async () => {
    const [project] = await db.select().from(aidlcProjects).where(eq(aidlcProjects.spaceId, f.spaceId));
    await db.insert(aidlcParts).values({ id: Bun.randomUUIDv7(), spaceId: f.spaceId, projectId: project!.id, key: "tasks", name: "Tasks", sentence: "The task list.", paths: ["src/"], position: 0 });
    await db.update(aidlcProjects).set({ partsWrite: "pending" }).where(eq(aidlcProjects.id, project!.id));
    const r = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: { ...NEED, part: "tasks" } });
    expect(r.status).toBe(201);
    const id = (await json(r)).id as string;
    expect((await step(id)).stepped).toBe(false);
    const { run } = await held(id);
    expect([run.stage, run.applying?.kind]).toEqual(["intake", "start"]);
    expect(run.log.at(-1)).toMatchObject({ title: "Queued", text: "Waiting for the project's parts to be saved. It starts once they are." });
    await aidlcHandlers(db)[QUEUES.aidlcPartsWrite]({ id: "x", data: { spaceId: f.spaceId, projectId: project!.id } } as never);
    expect(await queued(id)).toBe(1);
    await step(id);
    expect(await started(id)).toBe(true);
    expect((await held(id)).run.log.map((e) => e.title)).not.toContain("Area not found");
  });
});

describe("a request while AI is stopped", () => {
  it("the project stopped: taken (201, aiStopped project); its step leaves it waiting, not parked", async () => {
    await stopProject();
    const made = await sent();
    expect(made.aiStopped).toBe("project");
    await waiting(made.id as string);
    expect(await homeQueued()).toBe(1);
    expect((await step(made.id as string)).stepped).toBe(false);
    await waiting(made.id as string);
  });

  it("every project stopped: taken (201, aiStopped org); its step leaves it waiting, not parked", async () => {
    await stopOrg();
    const made = await sent();
    expect(made.aiStopped).toBe("org");
    expect((await step(made.id as string)).stepped).toBe(false);
    await waiting(made.id as string);
  });

  it("nothing stopped: aiStopped is null and no Queued line", async () => {
    const made = await sent();
    expect(made.aiStopped).toBeNull();
    expect((await last(made.id as string))?.title).toBe("Request sent");
  });

  it("AI stopped after a request queued the usual way: it stays Queued", async () => {
    const a = (await sent()).id as string;
    await step(a);
    const b = (await sent()).id as string;
    await step(b);
    expect(await last(b)).toMatchObject({ title: "Queued", text: expect.stringContaining("is ahead of it") });
    await stopProject();
    await step(a);
    expect((await row(a)).stage).toBe("parked");
    await step(b);
    expect((await last(b))?.title).toBe("Queued");
    expect(await homeQueued()).toBe(1);
    // Review C1: b took the free turn while AI was stopped; once AI is on the sweep must still start it.
    await stopProject(false);
    expect(await startSweep(db)).toContain(b);
    await step(b);
    expect(await started(b)).toBe(true);
  });

  it("stopped after it was sent but before its first step: its step marks it Queued for the AI", async () => {
    const { id } = await sent();
    await stopProject();
    await step(id as string);
    await waiting(id as string);
  });

  it("a run in a space archived meanwhile is not started when AI comes back", async () => {
    await stopOrg();
    const { id } = await sent();
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    await stopOrg(false);
    expect(await startSweep(db)).not.toContain(id);
  });

  it("AI turned on again: Queued until its step runs, then running", async () => {
    await stopProject();
    const { id } = await sent();
    await stopProject(false);
    expect((await last(id as string))?.title).toBe("Queued");
    await step(id as string);
    expect(await started(id as string)).toBe(true);
    expect((await last(id as string))?.title).not.toBe("Queued");
    expect(await homeQueued()).toBe(0);
  });

  it("both stopped, then one turned on: it still waits, and the sweep starts nothing", async () => {
    await stopProject();
    await stopOrg();
    const { id } = await sent();
    await stopProject(false);
    expect(await startSweep(db)).toEqual([]);
    await step(id as string);
    await waiting(id as string);
  });

  it("both on again: the sweep starts it and it moves on", async () => {
    await stopOrg();
    const { id } = await sent();
    await stopOrg(false);
    expect(await startSweep(db)).toEqual([id as string]);
    await step(id as string);
    expect(await started(id as string)).toBe(true);
  });

  it("several waiting: the usual limit (one works, 5 wait), started in the order they came, one at a time", async () => {
    await stopOrg();
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) ids.push((await sent()).id as string);
    const full = await send();
    expect(full.status).toBe(409);
    await stopOrg(false);
    expect(await startSweep(db)).toEqual(ids);
    for (const id of ids) await step(id);
    expect(await started(ids[0]!)).toBe(true);
    for (const id of ids.slice(1)) {
      const { run } = await held(id);
      expect([run.stage, run.parkCause ?? null, run.applying?.kind]).toEqual(["intake", null, "start"]);
      // Once AI is on its Queued line names the run ahead, not the stop any more.
      expect(run.log.at(-1)).toMatchObject({ title: "Queued", text: expect.stringMatching(/^Waiting for its turn: #\d+ is ahead of it\./) });
    }
  });

  it("the worker dies right after Turn on: the next sweep still starts each waiting run, once", async () => {
    await stopOrg();
    const ids = [(await sent()).id as string, (await sent()).id as string];
    await stopOrg(false);
    // The jobs the switch's wake sent are lost with the worker.
    const q = await boss();
    for (const id of ids) for (const j of await q.findJobs(QUEUES.aidlcAdvance, { key: id, queued: true })) await q.deleteJob(QUEUES.aidlcAdvance, j.id);
    for (const id of ids) expect(await queued(id)).toBe(0);
    expect(await startSweep(db)).toEqual(ids);
    expect(await startSweep(db)).toEqual(ids);
    for (const id of ids) expect(await queued(id)).toBe(1);
  });

  it("a run already under way still parks for a person's Resume", async () => {
    const { id } = await sent();
    await step(id as string);
    await stopProject();
    await step(id as string);
    const { run } = await held(id as string);
    expect([run.stage, run.parkCause]).toEqual(["parked", "killSwitch"]);
    expect(await startSweep(db)).toEqual([]);
  });
});
