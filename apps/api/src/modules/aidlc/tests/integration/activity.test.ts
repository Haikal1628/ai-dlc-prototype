// Live activity (PRD 12.11, plan A, design ruling 23 Dec 2026): what an agent does while a step runs, kept per run in
// aidlc_activity for the Terminal, within fixed limits, visible only inside its space, and gone after a week.
import { beforeEach, describe, expect, it } from "bun:test";
import { and, count, eq } from "drizzle-orm";
import { requestRecord } from "@starterkit/shared/aidlc/store";
import { asAppRole } from "../../../../../test/helpers/app-role";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { withSpace } from "../../../spaces";
import { ACTIVITY, activitySink, purgeActivity, RUN_SHORTENED, STEP_SHORTENED } from "../../activity";
import { BLOCK_SHORTENED } from "../../rules";
import { aidlcActivity, aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let runId: string;
beforeEach(async () => {
  f = await aidlcFixture();
  const projectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app" });
  const base = requestRecord({ id: 1, title: "Fix a label", text: "The save button says Sumbit.", requester: f.ids.rina, at: Date.now() });
  await new PgRunStore({ spaceId: f.spaceId, projectId }).create(base.record, base.events);
  runId = (await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(eq(aidlcRuns.projectId, projectId)))[0]!.id;
});

const rows = async () =>
  (await db.select({ seq: aidlcActivity.seq, actor: aidlcActivity.actor, block: aidlcActivity.block }).from(aidlcActivity).where(eq(aidlcActivity.runId, runId))).sort((a, b) => a.seq - b.seq);
const sinkWith = (limits: Partial<typeof ACTIVITY> = {}) => activitySink({ spaceId: f.spaceId, runId }, db, { ...ACTIVITY, ...limits });

describe("live activity", () => {
  it("the limits design ruled: 4 KB a block, 64 KB a batch, 2,000 an agent attempt, 12,000 a run, kept 7 days", () => {
    expect(ACTIVITY).toMatchObject({ blockBytes: 4096, batchBytes: 65_536, perAttempt: 2000, perRun: 12_000, days: 7 });
  });

  it("blocks are kept in order, numbered from 1, and the next step goes on from there", async () => {
    const one = sinkWith();
    for (let i = 1; i <= 120; i++) one.push("Builder", `Reading src/${i}.ts`);
    await one.close();
    const two = sinkWith();
    two.push("QA", "Running the tests");
    await two.close();
    const got = await rows();
    expect(got).toHaveLength(121);
    expect(got.map((x) => x.seq)).toEqual(Array.from({ length: 121 }, (_, i) => i + 1));
    expect(got.at(-1)).toMatchObject({ actor: "QA", block: "Running the tests" });
  });

  it("a block over 4 KB is cut, and says so", async () => {
    const s = sinkWith();
    s.push("Builder", `Writing src/big.ts\n${"x".repeat(5000)}`);
    await s.close();
    const [got] = await rows();
    expect(got!.block.endsWith(BLOCK_SHORTENED)).toBe(true);
    expect(Buffer.byteLength(got!.block)).toBeLessThanOrEqual(ACTIVITY.blockBytes);
  });

  it("an agent attempt keeps its share, then one line says the rest is not shown; the next agent starts its own share", async () => {
    const s = sinkWith({ perAttempt: 3 });
    for (let i = 1; i <= 5; i++) s.push("Builder", `edit ${i}`);
    s.push("QA", "check 1");
    s.push("QA", "check 2");
    await s.close();
    expect((await rows()).map((x) => [x.actor, x.block])).toEqual([
      ["Builder", "edit 1"], ["Builder", "edit 2"], ["Builder", "edit 3"], ["Builder", STEP_SHORTENED], ["QA", "check 1"], ["QA", "check 2"],
    ]);
  });

  it("a run keeps its share across steps, then one line says the rest is not shown, and nothing more is kept", async () => {
    for (const n of [4, 4, 2]) {
      const s = sinkWith({ perRun: 5 });
      for (let i = 1; i <= n; i++) s.push("Builder", `edit ${i}`);
      await s.close();
    }
    const got = await rows();
    expect(got).toHaveLength(6);
    expect(got.at(-1)!.block).toBe(RUN_SHORTENED);
  });

  it("a batch stays within 64 KB: many large blocks are written in several inserts, none lost", async () => {
    const s = sinkWith();
    for (let i = 1; i <= 40; i++) s.push("Builder", `Writing src/${i}.ts\n${"y".repeat(4000)}`);
    await s.close();
    expect(await rows()).toHaveLength(40);
  });

  it("only the run's own space sees its activity (the app role, row level security)", async () => {
    const s = sinkWith();
    s.push("Builder", "Reading src/a.ts");
    await s.close();
    const seen = async (spaceId: string) => withSpace({ spaceIds: [spaceId], userId: null }, async (tx) => {
      await asAppRole(tx);
      return (await tx.select({ n: count() }).from(aidlcActivity))[0]!.n;
    });
    expect([await seen(f.spaceId), await seen(f.otherSpaceId)]).toEqual([1, 0]);
  });

  it("GET …/runs/:id/activity pages the blocks after a seq, for a member; 403 without an AI-DLC role; 404 for a run elsewhere", async () => {
    const s = sinkWith();
    for (let i = 1; i <= 4; i++) s.push("Builder", `edit ${i}`);
    await s.close();
    const r = await call("GET", `${f.base}/runs/${runId}/activity?after=2`, { token: f.token.rina });
    expect(r.status).toBe(200);
    const page = (await r.json()) as { items: { seq: number; actor: string; block: string; at: string }[]; total: number };
    expect([page.total, page.items.map((x) => [x.seq, x.block])]).toEqual([2, [[3, "edit 3"], [4, "edit 4"]]]);
    expect((await call("GET", `${f.base}/runs/${runId}/activity`, { token: f.token.mira })).status).toBe(403);
    expect((await call("GET", `${f.base}/runs/${Bun.randomUUIDv7()}/activity`, { token: f.token.rina })).status).toBe(404);
    expect((await call("GET", `${f.base}/runs/${runId}/activity?after=-1`, { token: f.token.rina })).status).toBe(400);
  });

  it("the janitor removes activity older than 7 days and keeps the rest", async () => {
    const s = sinkWith();
    s.push("Builder", "old");
    s.push("Builder", "new");
    await s.close();
    await db.update(aidlcActivity).set({ at: new Date(Date.now() - 8 * 86_400_000) }).where(and(eq(aidlcActivity.runId, runId), eq(aidlcActivity.seq, 1)));
    expect(await purgeActivity(db, new Date())).toBe(1);
    expect((await rows()).map((x) => x.block)).toEqual(["new"]);
  });

  it("a run past a week keeps its count: the purge leaves its last block's number (emptied), so numbers and the run limit go on", async () => {
    const s = sinkWith({ perRun: 3 });
    for (const b of ["one", "two", "three", "four"]) s.push("Builder", b);
    await s.close();
    await db.update(aidlcActivity).set({ at: new Date(Date.now() - 8 * 86_400_000) }).where(eq(aidlcActivity.runId, runId));
    await purgeActivity(db, new Date());
    // Nothing of a week ago is shown, and its blocks are gone but for the number of the last one.
    expect(await rows()).toEqual([{ seq: 4, actor: "Builder", block: "" }]);
    // The run waits a week at a gate, then goes on: still past its limit, so nothing more is stored.
    const t = sinkWith({ perRun: 3 });
    t.push("QA", "five");
    await t.close();
    expect((await rows()).map((x) => x.seq)).toEqual([4]);
  });

  it("the Terminal reads one agent's blocks, newest first on its first read; an emptied block is never listed", async () => {
    const s = sinkWith();
    for (const [who, b] of [["Planner", "p1"], ["Builder", "b1"], ["Planner", "p2"], ["Builder", "b2"]] as const) s.push(who, b);
    await s.close();
    await db.update(aidlcActivity).set({ block: "" }).where(and(eq(aidlcActivity.runId, runId), eq(aidlcActivity.seq, 2)));
    const read = async (q: string) => ((await (await call("GET", `${f.base}/runs/${runId}/activity?${q}`, { token: f.token.rina })).json()) as { items: { seq: number }[] }).items.map((x) => x.seq);
    expect(await read("actor=Builder&sort=-seq")).toEqual([4]);
    expect(await read("actor=Planner")).toEqual([1, 3]);
    expect(await read("")).toEqual([1, 3, 4]);
    expect((await call("GET", `${f.base}/runs/${runId}/activity?actor=Nobody`, { token: f.token.rina })).status).toBe(400);
  });
});
