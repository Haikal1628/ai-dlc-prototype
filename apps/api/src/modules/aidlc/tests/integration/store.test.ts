// The Postgres RunStore (DEC-066, WB 3): the shared RUN_STORE_CONTRACT, run on the API's test database, plus what only a
// database can get wrong: two writers from one read, a store bound to another space, a stored event that no longer parses.
import { afterAll, describe, expect, it } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { contractEvents as evs, contractRecord as rec, RUN_STORE_CONTRACT } from "@starterkit/shared/aidlc/store-contract";
import { asAppRole } from "../../../../../test/helpers/app-role";
import { db } from "../../../../kernel/db";
import { spaces } from "../../../spaces/schema";
import { aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";

const made: string[] = [];
/** A fresh space with one AI-DLC project, and a store bound to it. */
async function fresh(): Promise<{ store: PgRunStore; spaceId: string; projectId: string }> {
  const spaceId = Bun.randomUUIDv7(), projectId = Bun.randomUUIDv7();
  made.push(spaceId);
  await db.insert(spaces).values({ id: spaceId, code: `st-${spaceId.slice(-12)}`, name: `Store ${spaceId.slice(-6)}` });
  await db.insert(aidlcProjects).values({ id: projectId, spaceId, name: "Tasks app", repoPath: "/scratch/tasks" });
  return { store: new PgRunStore({ spaceId, projectId }), spaceId, projectId };
}
afterAll(async () => {
  if (made.length) await db.delete(spaces).where(inArray(spaces.id, made));
});

describe("RunStore contract: Postgres store", () => {
  for (const [name, check] of Object.entries(RUN_STORE_CONTRACT)) it(name, () => check(async () => (await fresh()).store));
});

describe("Postgres store: what only a database can get wrong", () => {
  it("two saves from the same read, at once: exactly one is written, the other is a StaleWrite", async () => {
    const { store } = await fresh();
    await store.create(rec(1, 1), evs(1, 1, 1));
    const out = await Promise.allSettled([
      store.save({ ...rec(1, 2), findings: ["first"] }, evs(1, 2, 1), 1),
      store.save({ ...rec(1, 2), findings: ["second"] }, evs(1, 2, 1), 1),
    ]);
    expect(out.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    const lost = out.find((o) => o.status === "rejected") as PromiseRejectedResult;
    expect((lost.reason as Error).name).toBe("StaleWrite");
    expect((await store.events(1)).events.map((e) => e.seq)).toEqual([1, 2]);
  });

  it("a store bound to another space sees none of this space's runs, even with the same project id", async () => {
    const a = await fresh(), b = await fresh();
    await a.store.create(rec(1, 1), evs(1, 1, 1));
    // As the app role: the test database's superuser skips row level security.
    const seen = await db.transaction(async (tx) => {
      await asAppRole(tx);
      const wrong = new PgRunStore({ spaceId: b.spaceId, projectId: a.projectId, on: tx });
      const right = new PgRunStore({ spaceId: a.spaceId, projectId: a.projectId, on: tx });
      return [await wrong.ids(), await wrong.load(1), await right.ids()];
    });
    expect(seen).toEqual([[], null, [1]]);
  });

  it("keeps the requester, title and stage as columns the lists read", async () => {
    const { store, projectId } = await fresh();
    await store.create(rec(1, 1), evs(1, 1, 1));
    const [row] = await db.select().from(aidlcRuns).where(eq(aidlcRuns.projectId, projectId));
    expect(row).toMatchObject({ number: 1, title: "Run 1", requester: "Rina", stage: "intake", seq: 1 });
  });

  it("a stored event that no longer parses is counted as refused, never guessed", async () => {
    const { store, projectId } = await fresh();
    await store.create(rec(1, 2), evs(1, 1, 2));
    const [run] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(eq(aidlcRuns.projectId, projectId));
    await db.delete(aidlcRunEvents).where(eq(aidlcRunEvents.runId, run!.id));
    await db.insert(aidlcRunEvents).values([
      { spaceId: (await db.select({ s: aidlcRuns.spaceId }).from(aidlcRuns).where(eq(aidlcRuns.id, run!.id)))[0]!.s, runId: run!.id, seq: 1, at: new Date(), event: evs(1, 1, 1)[0] },
      { spaceId: (await db.select({ s: aidlcRuns.spaceId }).from(aidlcRuns).where(eq(aidlcRuns.id, run!.id)))[0]!.s, runId: run!.id, seq: 2, at: new Date(), event: { broken: true } },
    ]);
    expect(await store.events(1)).toMatchObject({ refused: 1, events: [{ seq: 1 }] });
  });
});
