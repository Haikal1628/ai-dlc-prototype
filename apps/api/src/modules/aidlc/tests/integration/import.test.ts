// Import a recorded run (plan WB, design ruling on WB 4c): a project Admin sends an engine log's events; each line is
// checked (parseEvent, sequence) and the first bad one refuses the whole import by its line number; the run is stored
// read-only, labelled Recorded run, with the stage its events show or "recorded" and why.
import { beforeEach, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { toEvents } from "@starterkit/shared/aidlc/events";
import { buildReady, ciResult, intakeDone, newRun, qaResult, triaged, withReviewSha, type RunState } from "@starterkit/shared/aidlc/run";
import { call } from "../../../../../test/helpers/app";
import { boss, QUEUES } from "../../../../kernel/jobs";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { aidlcArtifacts, aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
beforeEach(async () => {
  f = await aidlcFixture();
  await db.insert(aidlcProjects).values({ id: Bun.randomUUIDv7(), spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app" });
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const T = 1_797_431_617_191, M = { cost: 0.25, ms: 1000 };
const run = (): RunState => withReviewSha(qaResult(ciResult(buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice.", requester: "Rina", at: T }), T), T), T, M), true, T, 500), "PASS", T, M), "c".repeat(40));
const lines = (r: RunState) => JSON.parse(JSON.stringify(toEvents(r))) as Record<string, unknown>[];
const send = (token: string, body: object) => call("POST", `${f.base}/runs/import`, { token, body });

describe("import a recorded run", () => {
  it("the project Admin imports a log: read-only, Recorded run, its stage, its origin kept; recorded, no worker queued", async () => {
    const r = await send(f.token.ana, { title: "Greet the user", events: lines(run()) });
    expect(r.status).toBe(201);
    const made = await json(r);
    expect(made).toMatchObject({ number: 1, title: "Greet the user", source: "recorded", stage: "verified", run: { requester: "Rina" } });
    expect((await db.select().from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, made.id))).length).toBe(lines(run()).length);
    const [art] = await db.select().from(aidlcArtifacts).where(eq(aidlcArtifacts.runId, made.id));
    expect(art).toMatchObject({ kind: "events", path: ".aidlc/runs/1/events.jsonl" });
    expect(art!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect((await db.select().from(activity).where(eq(activity.action, "aidlc.import"))).length).toBe(1);
    expect((await (await boss()).findJobs(QUEUES.aidlcAdvance, { key: made.id })).length).toBe(0);
    const d = await call("POST", `${f.base}/runs/${made.id}/decisions`, { token: f.token.eko, body: { gate: "g2", choice: "approve", reason: "", sha: "c".repeat(40) } });
    expect(d.status).toBe(409);
  });

  it("a log that shows no stage is stored as stage recorded, with the reason in the run", async () => {
    const r = run(), cut = lines(r).slice(0, 3);
    const made = await json(await send(f.token.ana, { title: "Cut short", events: cut }));
    expect(made.stage).toBe("recorded");
    const [row] = await db.select().from(aidlcRuns).where(eq(aidlcRuns.id, made.id));
    expect((row!.record as { recorded: { stage: null; reason: string } }).recorded).toMatchObject({ stage: null, reason: "The log holds no event that names a waiting or final stage." });
    // Outside the engine the stage is the row's: "recorded" with the reason, never the record's internal "intake".
    const got = await json(await call("GET", `${f.base}/runs/${made.id}`, { token: f.token.obi }));
    expect(got).toMatchObject({ stage: "recorded", recorded: { stage: null, reason: "The log holds no event that names a waiting or final stage." }, run: { stage: "recorded" } });
    expect(JSON.stringify(got)).not.toContain('"intake"');
  });

  it("the first bad line refuses the whole log by its number (400), nothing written; only the project Admin imports", async () => {
    const l = lines(run());
    const bad = await send(f.token.ana, { title: "Bad", events: [l[0], { ...l[1], seq: 5 }, l[2]] });
    expect([bad.status, (await json(bad)).error.message]).toEqual([400, "Line 2 has seq 5; the log must count up from 1 without a gap (expected 2)."]);
    expect((await send(f.token.ana, { title: "Bad", events: [l[0], { nope: 1 }] })).status).toBe(400);
    expect((await send(f.token.dimas, { title: "Greet", events: l })).status).toBe(403);
    expect((await send(f.token.ana, { title: "", events: l })).status).toBe(400);
    expect(await db.select().from(aidlcRuns)).toHaveLength(0);
  });

  it("a log over the 64 KB body limit is 400", async () => {
    const l = lines(run());
    const big = Array.from({ length: 60 }, () => l).flat().map((e, i) => ({ ...e, seq: i + 1 }));
    expect(JSON.stringify({ title: "Big", events: big }).length).toBeGreaterThan(64 * 1024);
    expect((await send(f.token.ana, { title: "Big", events: big })).status).toBe(400);
    expect(await db.select().from(aidlcRuns)).toHaveLength(0);
  });
});
