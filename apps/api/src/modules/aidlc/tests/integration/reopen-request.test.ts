// A closed request opened again (PRD 1.38): whoever could decide it before it was closed. In the §12 order, inside one
// transaction after the run row's lock: the seat, the run's rule (reopenProblem), the record and its events, the decision row
// and the activity entry. No job is sent: it is paused, and going on is the decision that wakes the worker.
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { effectApplied, intakeDone, triaged, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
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
const T = Date.now();
const LIGHT = { title: "Fix typo in a label", text: "The label says Recieve." };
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
const reopen = (who: Who, id: string, body: object = { reason: "" }) => call("POST", `${f.base}/runs/${id}/reopen`, { token: f.token[who], body });
const detail = async (who: Who, id: string) => json(await call("GET", `${f.base}/runs/${id}`, { token: f.token[who] }));
const record = async (id: string) => (await db.select({ r: aidlcRuns.record }).from(aidlcRuns).where(eq(aidlcRuns.id, id)))[0]!.r as RunRecord;
const entries = () => db.select().from(activity).where(eq(activity.action, "aidlc.reopen"));
const decisions = () => db.select().from(aidlcDecisions);

/** A request this person stopped and then closed. */
async function closed(n: number, who: Who) {
  const id = await place(n);
  expect((await stop(who, id)).status).toBe(200);
  expect((await decide(who, id, "close", "Not now.")).status).toBe(200);
  return id;
}

describe("open a closed request again", () => {
  it("paused where it was closed, with the reason; written down as their decision, and it goes on only once they say so", async () => {
    const id = await closed(1, "rina");
    expect(await detail("rina", id)).toMatchObject({ stage: "rejected", viewer: { reopen: true, stop: false } });
    const r = await reopen("rina", id, { reason: "Needed after all." });
    expect(r.status).toBe(200);
    expect(await json(r)).toMatchObject({ stage: "parked", viewer: { reopen: false, blocked: { parked: null } }, waitingFor: { you: true } });
    const { run } = await record(id);
    expect(run).toMatchObject({ stage: "parked", closed: false, parkCause: "stopped", from: "building" });
    expect([run.log.at(-1)!.title, run.log.at(-1)!.person]).toEqual(["Request reopened", f.ids.rina]);
    expect((await entries()).map((a) => a.after)).toEqual([{ role: "Owner", reason: "Needed after all." }]);
    expect((await decisions()).filter((d) => d.choice === "reopen")).toMatchObject([{ gate: "parked", personId: f.ids.rina, reason: "Needed after all.", runId: id }]);
    expect((await decide("rina", id, "resume")).status).toBe(200);
    expect((await record(id)).run).toMatchObject({ stage: "building", parkCause: null });
  });

  it("only whoever could decide it before: not another member, not the sender of one a Product Owner stopped, nobody signed out; nothing changes", async () => {
    const mine = await closed(1, "rina"), owens = await closed(2, "owen");
    for (const [who, id] of [["dimas", mine], ["obi", mine], ["mira", mine], ["rina", owens]] as const) {
      expect([who, (await reopen(who, id)).status]).toEqual([who, 403]);
      if (who !== "mira") expect((await detail(who, id)).viewer.reopen).toBe(false);
    }
    expect((await call("POST", `${f.base}/runs/${mine}/reopen`, { body: { reason: "" } })).status).toBe(401);
    expect((await call("POST", `${f.base}/runs/${mine}/reopen`, { token: f.superadmin, body: { reason: "" } })).status).toBe(403);
    expect([(await record(mine)).run.stage, (await entries()).length]).toEqual(["rejected", 0]);
    expect((await reopen("ana", owens)).status).toBe(200);
    expect((await reopen("owen", mine)).status).toBe(200);
  });

  it("two at once open it once; one that is not closed is refused; an unknown request is 404", async () => {
    const id = await closed(1, "owen");
    expect((await Promise.all([reopen("owen", id), reopen("ana", id)])).map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await json(await reopen("owen", id))).toMatchObject({ error: { code: "invalid_state", message: "This request is not closed, so there is nothing to reopen." } });
    expect(await entries()).toHaveLength(1);
    expect((await reopen("owen", Bun.randomUUIDv7())).status).toBe(404);
    expect((await reopen("owen", "not-an-id")).status).toBe(404);
  });

  it("a reason too long or an unknown field is 400; an archived project opens nothing", async () => {
    const id = await closed(1, "owen");
    expect((await reopen("owen", id, { reason: "x".repeat(2001) })).status).toBe(400);
    expect((await reopen("owen", id, { reason: "", resume: true })).status).toBe(400);
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    expect((await detail("owen", id)).viewer.reopen).toBe(false);
    expect(await json(await reopen("owen", id))).toMatchObject({ error: { code: "space_archived" } });
  });
});
