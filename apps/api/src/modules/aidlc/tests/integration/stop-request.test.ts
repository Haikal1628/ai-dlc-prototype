// A person stops one request (PRD 1.34): whoever sent it, a Product Owner or an Admin. In the §12 order, inside one
// transaction after the run row's lock: the seat (viewerFor, act "stop"), the run's rule (stopProblem), the record and its
// events, the decision row, the activity entry and aidlc.advance for the worker, which gives the run's turn back.
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { askQuestion, buildReady, effectApplied, intakeDone, planReady, triaged, withBaseline, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { boss, QUEUES } from "../../../../kernel/jobs";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { spaces } from "../../../spaces";
import { aidlcDecisions, aidlcProjects, aidlcRuns } from "../../schema";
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
type Who = keyof typeof f.token;
const T = Date.now(), M = { cost: 0.1, ms: 1000 };
const LIGHT = { title: "Fix typo in a label", text: "The label says Recieve." };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const building = (r: RunState) => triaged(intakeDone(effectApplied(r, { kind: "start", sha: "b".repeat(40) }, T), T), T);

async function place(n: number, move: (r: RunState) => RunState = building, what = LIGHT, open: RunRecord["open"] = null) {
  const base = requestRecord({ id: n, ...what, requester: f.ids.rina, at: T });
  const out = recordWith(base.record, move(base.record.run));
  await new PgRunStore({ spaceId: f.spaceId, projectId }).create({ ...out.record, open }, [...base.events, ...out.events]);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n)));
  return row!.id;
}
const stop = (who: Who, id: string, body: object = { reason: "" }) => call("POST", `${f.base}/runs/${id}/stop`, { token: f.token[who], body });
const decide = (who: Who, id: string, choice: string, reason = "") => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token[who], body: { gate: "parked", choice, reason } });
const detail = async (who: Who, id: string) => json(await call("GET", `${f.base}/runs/${id}`, { token: f.token[who] }));
const record = async (id: string) => (await db.select({ r: aidlcRuns.record }).from(aidlcRuns).where(eq(aidlcRuns.id, id)))[0]!.r as RunRecord;
const jobs = async (id: string) => (await (await boss()).findJobs(QUEUES.aidlcAdvance, { key: id, queued: true })).length;
const entries = () => db.select().from(activity).where(eq(activity.action, "aidlc.stop"));
const decisions = () => db.select().from(aidlcDecisions);

describe("stop one request", () => {
  it("the person who sent it stops it: paused where it was, with the reason; written down as their decision, and the worker woken to give its turn back", async () => {
    const id = await place(1);
    const waits = async () => (await json(await call("GET", "/v1/aidlc/decisions?tab=waitingForMe&pageSize=100", { token: f.token.rina }))).items;
    expect(await waits()).toEqual([]);
    const r = await stop("rina", id, { reason: "Wrong page." });
    expect(r.status).toBe(200);
    expect(await json(r)).toMatchObject({ stage: "parked", viewer: { stop: false, blocked: { parked: null } }, waitingFor: { you: true } });
    const { run } = await record(id);
    expect(run).toMatchObject({ stage: "parked", parkCause: "stopped", from: "building", stoppedBy: f.ids.rina });
    expect(run.log.slice(-2).map((e) => [e.title, e.person ?? null])).toEqual([["Request stopped", f.ids.rina], ["Run parked", null]]);
    expect(await jobs(id)).toBe(1);
    // It stands among their decisions, and never comes due.
    expect(await waits()).toMatchObject([{ runId: id, kind: "parked", dueAt: null }]);
    expect((await entries()).map((a) => a.after)).toEqual([{ role: "Owner", reason: "Wrong page." }]);
    expect(await decisions()).toMatchObject([{ gate: "kill", choice: "kill", personId: f.ids.rina, roleAt: "Requester", reason: "Wrong page.", runId: id }]);
  });

  it("a Product Owner and an Admin stop anyone's; another member, a person without a part here and nobody signed in do not, and nothing changes", async () => {
    const id = await place(1);
    for (const who of ["dimas", "obi", "mira"] as const) expect((await stop(who, id)).status).toBe(403);
    expect((await json(await stop("dimas", id))).error.message).toBe("Dimas cannot decide whether this request stops: it is decided by the requester, a Product Owner or an Admin.");
    expect((await call("POST", `${f.base}/runs/${id}/stop`, { body: { reason: "" } })).status).toBe(401);
    expect([(await record(id)).run.stage, (await entries()).length, (await decisions()).length]).toEqual(["building", 0, 0]);
    const other = await place(2);
    expect((await stop("owen", id)).status).toBe(200);
    expect((await stop("ana", other)).status).toBe(200);
    const third = await place(3);
    expect((await call("POST", `${f.base}/runs/${third}/stop`, { token: f.superadmin, body: { reason: "" } })).status).toBe(200);
    expect((await decisions()).map((d) => d.role).sort()).toEqual(["Admin", "Admin", "Owner"]);
  });

  it("an agent at work is written down as cut off: no step stays open and the cost is a lower bound", async () => {
    const id = await place(1, building, LIGHT, { agent: "Builder", attempt: 2 });
    expect((await stop("owen", id)).status).toBe(200);
    const rec = await record(id);
    expect([rec.open, rec.lost, rec.run.costLowerBound]).toEqual([null, { Builder: 1 }, true]);
    expect(rec.run.log.slice(-3).map((e) => e.title)).toEqual(["Request stopped", "Step interrupted, cost unknown", "Run parked"]);
  });

  it("before its first step and at the AI's question too; the first step it had not taken yet is still due once it goes on", async () => {
    const sent = await place(1, (r) => r);
    expect((await stop("rina", sent)).status).toBe(200);
    expect((await record(sent)).run).toMatchObject({ stage: "parked", from: "intake", applying: { kind: "start" } });
    expect((await decide("rina", sent, "resume")).status).toBe(200);
    expect((await record(sent)).run).toMatchObject({ stage: "intake", applying: { kind: "start" }, parkCause: null });
    const asked = await place(2, (r) => askQuestion(building(r), "Builder", { text: "Which label?", options: [], blocking: true }, T));
    expect((await stop("rina", asked)).status).toBe(200);
    expect((await decide("rina", asked, "resume")).status).toBe(200);
    expect((await record(asked)).run).toMatchObject({ stage: "needsInput", question: { text: "Which label?" } });
  });

  it("the sender's own stop is theirs to undo; what a Product Owner or an Admin stopped is not, and the page says who decides", async () => {
    const [mine, theirs, admins] = [await place(1), await place(2), await place(3)];
    await stop("rina", mine); await stop("owen", theirs); await stop("ana", admins);
    expect((await decide("rina", mine, "resume", "Go on.")).status).toBe(200);
    expect((await record(mine)).run).toMatchObject({ stage: "building", parkCause: null });
    for (const id of [theirs, admins]) {
      expect((await decide("rina", id, "resume")).status).toBe(403);
      expect(await detail("rina", id)).toMatchObject({ viewer: { stop: false, blocked: { parked: { code: "needsRole" } } }, waitingFor: { you: false, names: ["Owen"] } });
    }
    expect((await decide("owen", theirs, "resume")).status).toBe(200);
    expect((await decide("ana", admins, "close")).status).toBe(200);
    expect((await record(admins)).run).toMatchObject({ stage: "rejected", closed: true });
  });

  it("nothing to stop: a plan that waits for its approval, one paused already, one that ended; an unknown request is 404", async () => {
    const g1 = await place(1, (r) => withBaseline(planReady(building(r), T, M), "a".repeat(64)), FULL);
    const r = await stop("owen", g1);
    expect([r.status, (await json(r)).error.message]).toEqual([409, "This request waits for a decision or is being released, so no AI is stopped here. Decide it on its card."]);
    const twice = await place(2);
    await stop("rina", twice);
    expect(await json(await stop("rina", twice))).toMatchObject({ error: { code: "invalid_state", message: "This request is paused already." } });
    await decide("rina", twice, "close");
    expect(await json(await stop("rina", twice))).toMatchObject({ error: { code: "invalid_state", message: "This request has ended." } });
    expect((await stop("owen", Bun.randomUUIDv7())).status).toBe(404);
    expect((await stop("owen", "not-an-id")).status).toBe(404);
    expect(await entries()).toHaveLength(1);
  });

  it("the page offers it to those who may, while the AI works and not at a decision (viewer.stop)", async () => {
    const id = await place(1, (r) => buildReady(building(r), T, M)), g1 = await place(2, (r) => withBaseline(planReady(building(r), T, M), "a".repeat(64)), FULL);
    const may = async (who: Who, run: string) => (await detail(who, run)).viewer.stop;
    expect([await may("rina", id), await may("owen", id), await may("ana", id), await may("dimas", id), await may("obi", id)]).toEqual([true, true, true, false, false]);
    expect(await may("owen", g1)).toBe(false);
  });

  it("a reason too long or an unknown field is 400; an archived project takes no stop", async () => {
    const id = await place(1);
    expect((await stop("owen", id, { reason: "x".repeat(2001) })).status).toBe(400);
    expect((await stop("owen", id, { reason: "", close: true })).status).toBe(400);
    expect((await stop("owen", id, {})).status).toBe(200);
    const next = await place(2);
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    expect(await json(await stop("owen", next))).toMatchObject({ error: { code: "space_archived" } });
  });
});
