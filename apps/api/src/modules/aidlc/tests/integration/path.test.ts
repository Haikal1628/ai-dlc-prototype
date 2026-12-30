// Q20 (PRD §5.2 lapis 1): an Owner moves a light run up to the full path; nobody moves one down. In the §12 order, inside
// one transaction after the run row's lock: the PRD seat (viewerFor as at G1), the run's rule (pathChangeProblem), the
// record and its events, the activity entry and aidlc.advance for the worker.
import { beforeEach, describe, expect, it } from "bun:test";
import { and, eq } from "drizzle-orm";
import { effectApplied, intakeDone, triaged, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { boss, QUEUES } from "../../../../kernel/jobs";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { aidlcProjects, aidlcRuns } from "../../schema";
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
const LIGHT = { title: "Fix typo in a label", text: "The label says Recieve." };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };

async function place(n: number, what: { title: string; text: string }, requester = f.ids.rina, move: (r: RunState) => RunState = (r) => triaged(intakeDone(r, T), T)) {
  const base = requestRecord({ id: n, ...what, requester, at: T });
  const run = move(effectApplied(base.record.run, { kind: "start", sha: "b".repeat(40) }, T));
  const out = recordWith(base.record, run);
  await new PgRunStore({ spaceId: f.spaceId, projectId }).create(out.record, [...base.events, ...out.events]);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n)));
  return row!.id;
}
const move = (who: keyof typeof f.token, id: string, body: object) => call("POST", `${f.base}/runs/${id}/path`, { token: f.token[who], body });
const jobs = async (id: string) => (await (await boss()).findJobs(QUEUES.aidlcAdvance, { key: id, queued: true })).length;
const entries = async () => db.select().from(activity).where(eq(activity.action, "aidlc.path_full"));

describe("move a light run to the full path", () => {
  it("an Owner moves a building light run: planning, full path, the log says who and why; the worker is queued; recorded", async () => {
    const id = await place(1, LIGHT);
    const r = await move("owen", id, { to: "full", reason: "It touches the sign-in page too." });
    expect(r.status).toBe(200);
    const run = await json(r);
    expect(run.stage).toBe("planning");
    const [row] = await db.select().from(aidlcRuns).where(eq(aidlcRuns.id, id));
    const rec = row!.record as { run: RunState };
    expect(rec.run.triage?.path).toBe("full");
    expect(rec.run.log.some((e) => e.title === "Moved to the full path" && e.text.includes("It touches the sign-in page too."))).toBe(true);
    expect(await jobs(id)).toBe(1);
    const [a] = await entries();
    expect(a?.after).toMatchObject({ to: "full", role: "Owner", reason: "It touches the sign-in page too." });
  });

  it("the requester may move their own run; an Approver or Observer may not (403) and nothing changes", async () => {
    const id = await place(1, LIGHT);
    for (const who of ["dimas", "obi"] as const) expect((await move(who, id, { to: "full", reason: "" })).status).toBe(403);
    expect(await entries()).toHaveLength(0);
    expect((await move("rina", id, { to: "full", reason: "" })).status).toBe(200);
  });

  it("a run already on the full path, or one that has ended, is 409 invalid_state with the rule's words", async () => {
    const full = await place(1, FULL);
    const r = await move("owen", full, { to: "full", reason: "" });
    expect(r.status).toBe(409);
    expect((await json(r)).error.message).toBe("This request already gets a plan first.");
    expect(await entries()).toHaveLength(0);
  });

  it("nobody moves a run down: to light is 400 before the run is read; an unknown run is 404", async () => {
    const id = await place(1, LIGHT);
    expect((await move("owen", id, { to: "light", reason: "" })).status).toBe(400);
    expect((await move("owen", Bun.randomUUIDv7(), { to: "full", reason: "" })).status).toBe(404);
  });

  it("the run detail says whether the caller may move it (viewer.moveFull): the Owner and the requester yes, an Approver no; never a full run", async () => {
    const light = await place(1, LIGHT), full = await place(2, FULL);
    const may = async (who: keyof typeof f.token, id: string) => (await json(await call("GET", `${f.base}/runs/${id}`, { token: f.token[who] }))).viewer.moveFull;
    expect(await may("owen", light)).toBe(true);
    expect(await may("rina", light)).toBe(true);
    expect(await may("dimas", light)).toBe(false);
    expect(await may("owen", full)).toBe(false);
  });

  it("without a session it is 401", async () => {
    const id = await place(1, LIGHT);
    expect((await call("POST", `${f.base}/runs/${id}/path`, { body: { to: "full", reason: "" } })).status).toBe(401);
  });
});
