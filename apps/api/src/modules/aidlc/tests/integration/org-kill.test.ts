// Q4, PRD decision 30 and 4.2: the organisation's kill switch. The app's Admins (global role Admin or Superadmin, not the
// project's Product Owner) stop AI in every project at once, with a reason everyone sees; while it is on no agent step runs
// anywhere, and a new request waits until it is off (stopped-queue.test.ts). Anyone signed in reads it (the stop line shows to everyone).
import { afterAll, beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { rmSync } from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { createFixture } from "@starterkit/engine/src/fixture";
import { stubAgents } from "@starterkit/engine/src/stub";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { aidlcOrg, aidlcProjects, aidlcRuns } from "../../schema";
import { advanceRun } from "../../worker";
import { aidlcFixture } from "./fixture";

setDefaultTimeout(120_000);
const SCRATCH = path.resolve(import.meta.dir, "../../../../../../..", ".superpowers", "scratch");
const DIR = `aidlc-worker-tests/org-${process.pid}`;
const URL = "/v1/aidlc/kill";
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
const stop = (token: string, on = true, reason = "Wrong database in the test settings.") => call("POST", URL, { token, body: { on, reason } });

describe("the organisation's kill switch (Q4)", () => {
  it("anyone signed in reads it; nobody signed out does", async () => {
    expect((await call("GET", URL, {})).status).toBe(401);
    const r = await call("GET", URL, { token: f.token.obi });
    expect(r.status).toBe(200);
    expect(await json(r)).toEqual({ on: false, at: null, byName: null, reason: null, canChange: false });
    expect((await json(await call("GET", URL, { token: admin }))).canChange).toBe(true);
  });

  it("only the app's Admins change it: a project's Product Owner or Member is 403 and nothing changes", async () => {
    for (const who of ["owen", "rina"] as const) expect((await stop(f.token[who])).status, who).toBe(403);
    expect(await db.select().from(aidlcOrg)).toHaveLength(0);
  });

  it("a body without a reason is 400", async () => {
    expect((await call("POST", URL, { token: admin, body: { on: true } })).status).toBe(400);
    expect((await call("POST", URL, { token: admin, body: { on: true, reason: " " } })).status).toBe(400);
  });

  it("on: who, when and why; an activity entry; a second press changes nothing", async () => {
    const r = await stop(admin);
    expect(r.status).toBe(200);
    const body = await json(r);
    expect(body).toMatchObject({ on: true, byName: "Platform Admin", reason: "Wrong database in the test settings.", canChange: true });
    expect(typeof body.at).toBe("string");
    expect((await json(await call("GET", URL, { token: f.token.obi }))).on).toBe(true);
    expect((await stop(admin)).status).toBe(200);
    const logged = await db.select().from(activity).where(eq(activity.action, "aidlc.kill_org"));
    expect(logged).toHaveLength(1);
    expect(logged[0]!.after).toEqual({ reason: "Wrong database in the test settings." });
  });

  it("while on, a new request waits (aiStopped org), and a run already started parks at its next step with the reason", async () => {
    const sent = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED });
    expect(sent.status).toBe(201);
    const id = (await json(sent)).id as string;
    await advanceRun(db, { spaceId: f.spaceId, runId: id }, { agents: () => stubAgents() });
    expect((await stop(f.superadmin)).status).toBe(200);
    const waits = await call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED });
    expect([waits.status, (await json(waits)).aiStopped]).toEqual([201, "org"]);
    await advanceRun(db, { spaceId: f.spaceId, runId: id }, { agents: () => stubAgents() });
    const [row] = await db.select().from(aidlcRuns).where(and(eq(aidlcRuns.id, id)));
    expect(row!.stage).toBe("parked");
    expect((row!.record as { run: { parkCause: string } }).run.parkCause).toBe("killSwitch");
    expect(JSON.stringify(row!.record)).toContain("Wrong database in the test settings.");
  });

  it("a run stopped with its project alone is resumed by its Product Owner; one stopped by the organisation only by an Admin", async () => {
    const step = (id: string) => advanceRun(db, { spaceId: f.spaceId, runId: id }, { agents: () => stubAgents() });
    const resume = (id: string, token: string) => call("POST", `${f.base}/runs/${id}/decisions`, { token, body: { gate: "parked", choice: "resume", reason: "Fixed." } });
    const parked = async (stopIt: () => Promise<unknown>, turnOn: () => Promise<unknown>) => {
      const id = (await json(await call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED }))).id as string;
      await step(id);
      await stopIt();
      await step(id);
      await turnOn();
      expect((await json(await call("GET", `${f.base}/runs/${id}`, { token: f.token.owen }))).run).toMatchObject({ stage: "parked", parkCause: "killSwitch" });
      return id;
    };
    const project = (killedAt: Date | null) => db.update(aidlcProjects).set({ killedAt, killReason: killedAt ? "Wrong files." : null }).where(eq(aidlcProjects.spaceId, f.spaceId));
    const own = await parked(() => project(new Date()), () => project(null));
    expect((await resume(own, f.token.rina)).status).not.toBe(200);
    expect((await resume(own, f.token.owen)).status).toBe(200);
    const both = await parked(async () => { await project(new Date()); await stop(admin); }, async () => { await project(null); await stop(admin, false); });
    expect((await resume(both, f.token.owen)).status).not.toBe(200);
    expect((await resume(both, admin)).status).toBe(200);
  });

  it("off: runs may start again; the lift has its own activity entry", async () => {
    await stop(admin);
    const r = await stop(admin, false, "Settings fixed.");
    expect(await json(r)).toEqual({ on: false, at: null, byName: null, reason: null, canChange: true });
    expect(await db.select().from(activity).where(eq(activity.action, "aidlc.kill_org_lift"))).toHaveLength(1);
    expect((await call("POST", `${f.base}/runs`, { token: f.token.rina, body: NEED })).status).toBe(201);
  });
});
