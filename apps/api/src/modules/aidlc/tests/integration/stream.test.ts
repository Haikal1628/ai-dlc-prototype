// The run event stream (design ruling on WB 4c D): invalidation only, `{id, seq}` of a run that changed in this space,
// after commit; never event content. The session and the reader's aidlc.view are rechecked on every flush.
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { effectApplied, intakeDone, planReady, triaged, withBaseline, type RunState } from "@starterkit/shared/aidlc/run";
import { makeEvent } from "@starterkit/shared/aidlc/events";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call, platformAdmin } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { roles, userRoles } from "../../../rbac";
import { spaceMembers } from "../../../spaces";
import { users } from "../../../users";
import { aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { activitySink } from "../../activity";
import { closeAidlcStreams, runChanged } from "../../stream";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let a: string, b: string;
const T = Date.now(), M = { cost: 0.1, ms: 1 };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const BASELINE = "a".repeat(64);
async function place(spaceId: string, projectId: string, n: number, move: (r: RunState) => RunState) {
  const base = requestRecord({ id: n, ...FULL, requester: f.ids.rina, at: T });
  const out = recordWith(base.record, move(effectApplied(base.record.run, { kind: "start", sha: "b".repeat(40) }, T)));
  await new PgRunStore({ spaceId, projectId }).create(out.record, [...base.events, ...out.events]);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n)));
  return row!.id;
}
const atG1 = (r: RunState) => withBaseline(planReady(triaged(intakeDone(r, T), T), T, M), BASELINE);
beforeEach(async () => {
  f = await aidlcFixture();
  a = Bun.randomUUIDv7(); b = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([
    { id: a, spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app" },
    { id: b, spaceId: f.otherSpaceId, name: "Other app", repoPath: "other-app" },
  ]);
});
afterEach(closeAidlcStreams);

async function next(reader: Pick<ReadableStreamDefaultReader<Uint8Array>, "read">, ms = 2000) {
  let timer: ReturnType<typeof setTimeout>;
  try {
    const chunk = await Promise.race([reader.read(), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("SSE frame timed out")), ms); })]);
    return chunk.done ? "closed" : new TextDecoder().decode(chunk.value);
  } finally { clearTimeout(timer!); }
}
async function open(token: string) {
  const r = await call("GET", `${f.base}/stream`, { token });
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("text/event-stream");
  expect(r.headers.get("cache-control")).toContain("no-store");
  const reader = r.body!.getReader();
  expect(await next(reader)).toBe("event: sync\ndata: {}\n\n");
  return reader;
}

describe("GET /v1/spaces/:spaceId/aidlc/stream", () => {
  it("guards: no session 401, a non-UUID space 404, a member with no AI-DLC role 403; at most 8 per user (429)", async () => {
    expect((await call("GET", `${f.base}/stream`)).status).toBe(401);
    expect((await call("GET", "/v1/spaces/nope/aidlc/stream", { token: f.token.obi })).status).toBe(404);
    expect((await call("GET", `${f.base}/stream`, { token: f.token.mira })).status).toBe(403);
    const readers = [];
    for (let i = 0; i < 8; i++) readers.push(await open(f.token.obi));
    expect((await call("GET", `${f.base}/stream`, { token: f.token.obi })).status).toBe(429);
    for (const r of readers) await r.cancel();
  });

  it("a decision in this space: one frame with only the run's id and seq, after commit; another space's run sends nothing", async () => {
    const id = await place(f.spaceId, a, 1, atG1);
    await place(f.otherSpaceId, b, 1, atG1); // before the stream opens: no frame expected from it
    const reader = await open(f.token.obi);
    const other = place(f.otherSpaceId, b, 2, atG1);
    const decided = await call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "g1", choice: "approve", reason: "", version: BASELINE } });
    expect(decided.status).toBe(200);
    await other;
    const frame = await next(reader);
    const [, data] = /^event: run\ndata: (.*)\n\n$/.exec(frame) ?? [];
    const body = JSON.parse(data!) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["id", "seq"]);
    const [row] = await db.select({ seq: aidlcRuns.seq }).from(aidlcRuns).where(eq(aidlcRuns.id, id));
    expect(body).toEqual({ id, seq: row!.seq });
    await expect(next(reader, 300)).rejects.toThrow("SSE frame timed out");
    await reader.cancel();
  });

  it("an edit with its patch (PRD 0.59): the frame still holds only id and seq; the patch is read through the event page", async () => {
    const id = await place(f.spaceId, a, 1, atG1);
    const store = new PgRunStore({ spaceId: f.spaceId, projectId: a });
    const reader = await open(f.token.obi);
    const rec = (await store.load(1))!;
    const seq = rec.seq + 1;
    const patch = "diff --git a/src/a.js b/src/a.js\n@@ -1 +1 @@\n-old\n+const marker = 'PATCH-BODY';";
    await store.save({ ...rec, seq }, [makeEvent({ run: 1, seq, at: T, actor: "Builder", kind: "edit", title: "Edited src/a.js", text: "", policyVersion: rec.run.policyVersion, file: "src/a.js", patch })], rec.seq);
    const frame = await next(reader);
    expect(frame).not.toContain("PATCH-BODY");
    expect(frame).not.toContain("patch");
    expect(JSON.parse(/^event: run\ndata: (.*)\n\n$/.exec(frame)![1]!)).toEqual({ id, seq });
    await reader.cancel();
    const page = await (await call("GET", `${f.base}/runs/${id}/events?sort=-seq`, { token: f.token.obi })).json() as { items: { event: { patch?: string } }[] };
    expect(page.items[0]!.event.patch).toBe(patch);
  });

  it("a task list event (See the work): the frame holds only id and seq; the list is read through the event page", async () => {
    const id = await place(f.spaceId, a, 1, atG1);
    const store = new PgRunStore({ spaceId: f.spaceId, projectId: a });
    const reader = await open(f.token.obi);
    const rec = (await store.load(1))!;
    const seq = rec.seq + 1;
    const tasks = [{ title: "TASK-MARKER", done: true }, { title: "Second", done: false }];
    await store.save({ ...rec, seq }, [makeEvent({ run: 1, seq, at: T, actor: "Orchestrator", kind: "step", title: "Task list updated", text: "1 of 2 done.", policyVersion: rec.run.policyVersion, tasks })], rec.seq);
    const frame = await next(reader);
    expect(frame).not.toContain("TASK-MARKER");
    expect(JSON.parse(/^event: run\ndata: (.*)\n\n$/.exec(frame)![1]!)).toEqual({ id, seq });
    await reader.cancel();
    const page = await (await call("GET", `${f.base}/runs/${id}/events?sort=-seq`, { token: f.token.obi })).json() as { items: { event: { tasks?: unknown } }[] };
    expect(page.items[0]!.event.tasks).toEqual(tasks);
  });

  it("live activity: an `activity` frame with only the run's id and seq, never the block; the block is read through its page", async () => {
    const id = await place(f.spaceId, a, 1, atG1);
    const reader = await open(f.token.obi);
    const sink = activitySink({ spaceId: f.spaceId, runId: id });
    sink.push("Builder", "Writing src/BLOCK-MARKER.ts");
    await sink.close();
    const frame = await next(reader);
    expect(frame).not.toContain("BLOCK-MARKER");
    expect(JSON.parse(/^event: activity\ndata: (.*)\n\n$/.exec(frame)![1]!)).toEqual({ id, seq: 1 });
    await reader.cancel();
    const page = await (await call("GET", `${f.base}/runs/${id}/activity`, { token: f.token.obi })).json() as { items: { block: string }[] };
    expect(page.items.map((x) => x.block)).toEqual(["Writing src/BLOCK-MARKER.ts"]);
  });

  it("a rolled-back change sends nothing", async () => {
    const id = await place(f.spaceId, a, 1, atG1);
    const reader = await open(f.token.obi);
    await expect(db.transaction(async (tx) => { await runChanged(tx, f.spaceId, id, 99); throw new Error("rollback"); })).rejects.toThrow("rollback");
    await expect(next(reader, 300)).rejects.toThrow("SSE frame timed out");
    await reader.cancel();
  });

  it("a reader who lost aidlc.view is told so on the next change and the stream closes", async () => {
    const id = await place(f.spaceId, a, 1, atG1);
    const reader = await open(f.token.obi);
    await db.delete(spaceMembers).where(and(eq(spaceMembers.spaceId, f.spaceId), eq(spaceMembers.userId, f.ids.obi)));
    await db.transaction((tx) => runChanged(tx, f.spaceId, id, 5));
    expect(await next(reader)).toBe("event: access-ended\ndata: {}\n\n");
    expect(await next(reader)).toBe("closed");
  });
  it("the app's Admin, no member of the space, stays connected; a role taken away refuses the next connection (23 Dec 2026)", async () => {
    const id = await place(f.spaceId, a, 1, atG1), admin = await platformAdmin();
    const reader = await open(admin);
    await db.transaction((tx) => runChanged(tx, f.spaceId, id, 5));
    expect(await next(reader)).toBe(`event: run\ndata: ${JSON.stringify({ id, seq: 5 })}\n\n`);
    const [r] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "Admin"));
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.username, "platform"));
    await db.delete(userRoles).where(and(eq(userRoles.userId, u!.id), eq(userRoles.roleId, r!.id)));
    expect((await call("GET", `${f.base}/stream`, { token: admin })).status).toBe(403);
  });
});
