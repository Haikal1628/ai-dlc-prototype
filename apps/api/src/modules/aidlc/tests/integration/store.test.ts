// The Postgres RunStore (DEC-066, WB 3): the shared RUN_STORE_CONTRACT, run on the API's test database, plus what only a
// database can get wrong: two writers from one read, a store bound to another space, a stored event that no longer parses.
import { afterAll, describe, expect, it } from "bun:test";
import { eq, inArray } from "drizzle-orm";
import { makeEvent } from "@starterkit/shared/aidlc/events";
import { contractEvents as evs, contractRecord as rec, RUN_STORE_CONTRACT } from "@starterkit/shared/aidlc/store-contract";
import { asAppRole } from "../../../../../test/helpers/app-role";
import { db } from "../../../../kernel/db";
import { spaces } from "../../../spaces";
import { aidlcArtifacts, aidlcProjects, aidlcQuestions, aidlcRunEvents, aidlcRuns } from "../../schema";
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

// Q6 (decision 15): the run's artifacts (path and sha256, never content) and its agent questions are rows of their own,
// written in the same transaction as the run, for live and practice runs alike (both go through this store).
describe("Postgres store: artifacts and questions as rows (Q6)", () => {
  const SHA = "a".repeat(64), SHA2 = "b".repeat(64);
  const handed = (seq: number, files: { path: string; version: string }[]) => makeEvent({ run: 1, seq, at: 1_000 + seq, actor: "Orchestrator", kind: "step",
    title: "Work handed over", text: "", policyVersion: "p", handoff: { from: "Planner", to: "Builder", artifacts: files } });
  it("each handed-over file is kept once with its path and sha256; a version that is no sha256 is not", async () => {
    const { store, spaceId } = await fresh();
    await store.create(rec(1, 1), [handed(1, [{ path: "plan.md", version: SHA }, { path: "tasks.md", version: "draft" }])]);
    await store.save(rec(1, 3), [handed(2, [{ path: "plan.md", version: SHA }]), handed(3, [{ path: "plan.md", version: SHA2 }])], 1);
    const rows = await db.select().from(aidlcArtifacts).where(eq(aidlcArtifacts.spaceId, spaceId));
    expect(rows.map((x) => [x.kind, x.path, x.sha256]).sort()).toEqual([["handoff", "plan.md", SHA], ["handoff", "plan.md", SHA2]]);
  });
  it("an agent's question is one open row; answering it fills its answer, who and when, once", async () => {
    const { store, spaceId } = await fresh();
    await store.create(rec(1, 1), evs(1, 1, 1));
    const asked = { ...rec(1, 2), run: { ...rec(1, 2).run, stage: "needsInput" as const, question: { text: "Which date format?", options: ["ISO", "Local"], blocking: true } } };
    const askEv = makeEvent({ run: 1, seq: 2, at: 2_000, actor: "Builder", kind: "step", title: "Blocking question for the Owner", text: "", policyVersion: "p" });
    await store.save(asked, [askEv], 1);
    let rows = await db.select().from(aidlcQuestions).where(eq(aidlcQuestions.spaceId, spaceId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ askedBy: "Builder", text: "Which date format?", options: ["ISO", "Local"], answer: null, answeredBy: null });
    // A later save while it is still open adds nothing.
    await store.save({ ...asked, seq: 3 }, evs(1, 3, 1), 2);
    const who = Bun.randomUUIDv7();
    const answered = { ...asked, seq: 4, run: { ...asked.run, stage: "building" as const, question: { ...asked.run.question, answer: "ISO" } } };
    await store.save(answered, [makeEvent({ run: 1, seq: 4, at: 4_000, actor: "Owner", person: who, kind: "decision", title: "Question answered", text: "", policyVersion: "p" })], 3);
    await store.save({ ...answered, seq: 5 }, evs(1, 5, 1), 4);
    rows = await db.select().from(aidlcQuestions).where(eq(aidlcQuestions.spaceId, spaceId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ answer: "ISO", answeredBy: who });
    expect(rows[0]!.answeredAt?.getTime()).toBe(4_000);
  });
});
