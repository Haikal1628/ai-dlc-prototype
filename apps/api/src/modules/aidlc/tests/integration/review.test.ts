// PRD 11.1: a person checks QA's result (`humanReview`), the label Results' "Did the AI reviewer miss a problem?" counts.
// The seat of the final approval, read again under the run row's lock; the verdict named must be QA's latest in the
// store; no job, no decision row; refused on a recorded run and while the run works.
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { REFUSALS } from "@starterkit/shared/aidlc/refusals";
import { buildReady, ciResult, decideG1, effectApplied, intakeDone, planReady, qaResult, triaged, withBaseline, withReviewSha, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { boss, QUEUES } from "../../../../kernel/jobs";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { aidlcDecisions, aidlcProjects, aidlcRunEvents, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

let f: Awaited<ReturnType<typeof aidlcFixture>>;
let projectId: string;
beforeEach(async () => {
  f = await aidlcFixture();
  projectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Tasks app", repoPath: "tasks-app" });
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const T = Date.now();
const M = { cost: 0.1, ms: 1000 };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };

async function place(n: number, move: (r: RunState) => RunState, source: "live" | "recorded" = "live") {
  const base = requestRecord({ id: n, ...FULL, requester: f.ids.rina, at: T });
  const run = move(effectApplied(base.record.run, { kind: "start", sha: "b".repeat(40) }, T));
  const out = recordWith(base.record, run);
  await new PgRunStore({ spaceId: f.spaceId, projectId, source }).create(out.record, [...base.events, ...out.events]);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n)));
  return row!.id;
}
const building = (r: RunState) => {
  const g1 = withBaseline(planReady(triaged(intakeDone(r, T), T), T, M), "a".repeat(64));
  return effectApplied(decideG1(g1, { person: f.ids.owen, role: "Owner" }, "approve", "", T)!, { kind: "lock", sha: "d".repeat(40) }, T);
};
const judged = (verdict: "PASS" | "FAIL") => (r: RunState) => withReviewSha(qaResult(ciResult(buildReady(building(r), T, M), true, T, 500), verdict, T, M), "c".repeat(40));
const verified = judged("PASS");

const detail = async (who: keyof typeof f.token, id: string) => json(await call("GET", `${f.base}/runs/${id}`, { token: f.token[who] }));
const check = (who: keyof typeof f.token, id: string, body: object) => call("POST", `${f.base}/runs/${id}/review`, { token: f.token[who], body });
/** The seq of QA's latest verdict in the store, read straight from the table. */
const verdictSeq = async (id: string) => {
  const rows = await db.select().from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, id));
  return Math.max(...rows.filter((x) => (x.event as { title: string }).title.startsWith("QA verdict: ")).map((x) => x.seq));
};
const results = async () => (await json(await call("GET", "/v1/aidlc/admin/results", { token: f.token.ana }))).total.falsePass;

describe("check QA's result (PRD 11.1)", () => {
  it("the Product Owner checks a verified run blind: logged against the stored verdict, counted in Results; no job, no decision row", async () => {
    const id = await place(1, verified);
    const seq = await verdictSeq(id);
    const before = await detail("owen", id);
    expect(before.viewer.review).toEqual({ verdictSeq: seq, pass: true, mine: null });
    const r = await check("owen", id, { label: "qaMissed", blind: true, note: "The CSV has no header row.", verdictSeq: seq });
    expect(r.status).toBe(200);
    const after = await json(r);
    expect(after.viewer.review.mine).toBe("qaMissed");
    expect(after.stage).toBe("verified");
    const entry = (after.run.log as { title: string; review?: unknown; text: string }[]).findLast((e) => e.title === "Human review")!;
    expect(entry.review).toEqual({ label: "qaMissed", blind: true, verdictSeq: seq });
    expect(entry.text).toContain("The CSV has no header row.");
    expect(await db.select().from(aidlcDecisions)).toHaveLength(0);
    expect((await (await boss()).findJobs(QUEUES.aidlcAdvance, { key: id, queued: true })).length).toBe(0);
    const [a] = await db.select().from(activity).where(eq(activity.action, "aidlc.review"));
    expect(a?.after).toMatchObject({ label: "qaMissed", blind: true, verdictSeq: seq, role: "Approver" });
    expect(await results()).toEqual({ missed: 1, labelled: 1 });
  });

  it("a check does not move the run: when it last moved stays, so an old run does not come back as the latest one", async () => {
    const id = await place(1, verified);
    const moved = new Date(T - 40 * 86_400_000);
    await db.update(aidlcRuns).set({ updatedAt: moved }).where(eq(aidlcRuns.id, id));
    expect((await check("owen", id, { label: "confirmed", blind: true, verdictSeq: await verdictSeq(id) })).status).toBe(200);
    const [row] = await db.select({ at: aidlcRuns.updatedAt, seq: aidlcRuns.seq }).from(aidlcRuns).where(eq(aidlcRuns.id, id));
    expect(row!.at).toEqual(moved);
    expect(row!.seq).toBe((await db.select().from(aidlcRunEvents).where(eq(aidlcRunEvents.runId, id))).length);
  });

  it("a check made after reading QA's result is kept but not counted; taking it back removes the counted one", async () => {
    const id = await place(1, verified);
    const seq = await verdictSeq(id);
    expect((await check("rina", id, { label: "confirmed", blind: false, verdictSeq: seq })).status).toBe(200);
    expect(await results()).toEqual({ missed: 0, labelled: 0 });
    expect((await check("owen", id, { label: "confirmed", blind: true, verdictSeq: seq })).status).toBe(200);
    expect(await results()).toEqual({ missed: 0, labelled: 1 });
    expect((await check("owen", id, { label: "retracted", blind: true, verdictSeq: seq })).status).toBe(200);
    expect(await results()).toEqual({ missed: 0, labelled: 0 });
  });

  it("a Member who did not send it, or one without the permission, may not (403); the detail offers them nothing", async () => {
    const id = await place(1, verified);
    const seq = await verdictSeq(id);
    for (const who of ["dimas", "obi"] as const) {
      expect((await check(who, id, { label: "confirmed", blind: true, verdictSeq: seq })).status, who).toBe(403);
      expect((await detail(who, id)).viewer.review, who).toBeNull();
    }
    expect(await db.select().from(activity).where(eq(activity.action, "aidlc.review"))).toHaveLength(0);
  });

  it("an older verdict, a take-back with nothing to take back, a working run and a recorded run are 409 invalid_state", async () => {
    const id = await place(1, verified);
    const seq = await verdictSeq(id);
    const old = await check("owen", id, { label: "confirmed", blind: true, verdictSeq: seq - 1 });
    expect(old.status).toBe(409);
    expect((await json(old)).error.message).toBe(REFUSALS["refusal.reviewStale"]);
    expect((await check("owen", id, { label: "retracted", blind: true, verdictSeq: seq })).status).toBe(409);

    const working = await place(2, judged("FAIL"));
    expect((await detail("owen", working)).viewer.review).toBeNull();
    const w = await check("owen", working, { label: "confirmed", blind: true, verdictSeq: await verdictSeq(working) });
    expect(w.status).toBe(409);
    expect((await json(w)).error.message).toBe(REFUSALS["refusal.reviewWorking"]);

    const recorded = await place(3, verified, "recorded");
    expect((await check("owen", recorded, { label: "confirmed", blind: true, verdictSeq: await verdictSeq(recorded) })).status).toBe(409);
    expect(await db.select().from(activity).where(eq(activity.action, "aidlc.review"))).toHaveLength(0);
  });

  it("a run QA has not judged offers no check and is refused", async () => {
    const id = await place(1, (r) => withBaseline(planReady(triaged(intakeDone(r, T), T), T, M), "a".repeat(64)));
    expect((await detail("owen", id)).viewer.review).toBeNull();
    expect((await check("owen", id, { label: "confirmed", blind: true, verdictSeq: 1 })).status).toBe(409);
  });

  it("a label the contract lacks or a long note is 400 before the run is read; an unknown run is 404; no session is 401", async () => {
    const id = await place(1, verified);
    expect((await check("owen", Bun.randomUUIDv7(), { label: "other", blind: true, verdictSeq: 1 })).status).toBe(400);
    expect((await check("owen", id, { label: "confirmed", blind: true, note: "x".repeat(2001), verdictSeq: 1 })).status).toBe(400);
    expect((await check("owen", Bun.randomUUIDv7(), { label: "confirmed", blind: true, verdictSeq: 1 })).status).toBe(404);
    expect((await call("POST", `${f.base}/runs/${id}/review`, { body: { label: "confirmed", blind: true, verdictSeq: 1 } })).status).toBe(401);
  });
});
