// A version in main that is not live, released again from the project's page (PRD 19.6 R-3), and a release turned back before
// it began (R-1): which request is offered, who may ask, what is written down, and which version counts as live meanwhile.
import { beforeEach, describe, expect, it, setDefaultTimeout } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { releaseBlocked, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { spaces } from "../../../spaces";
import { aidlcDecisions, aidlcProjects, aidlcRuns } from "../../schema";
import { deployHome } from "../../service";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

// Making the test data takes longer than bun's 5 s on a busy laptop.
setDefaultTimeout(120_000);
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
const T = Date.now() - 100_000;
const SHA = (n: number) => String(n).repeat(40);

/** A request merged at `at` minutes, then at `stage`; `version` false: a project with no deploy set up. */
async function place(n: number, at: number, stage: RunState["stage"], extra: Partial<RunState> = {}, version = true) {
  const base = requestRecord({ id: n, title: `Change ${n}`, text: "t", requester: f.ids.rina, at: T });
  const merged = { actor: "Orchestrator" as const, title: "Merged", text: `Merged into main as ${SHA(n).slice(0, 7)}.`, at: T + at, ...(version ? { version: SHA(n) } : {}) };
  const out = recordWith(base.record, { ...base.record.run, stage, applying: null, at: T + at, log: [...base.record.run.log, merged], ...extra } as RunState);
  await new PgRunStore({ spaceId: f.spaceId, projectId }).create(out.record, [...base.events, ...out.events]);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n)));
  return row!.id;
}
const again = (who: Who, id: string, body: object = { reason: "" }) => call("POST", `${f.base}/runs/${id}/release-again`, { token: f.token[who], body });
const decide = (who: Who, id: string, body: object) => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token[who], body });
const offered = async (who: Who) => (await json(await call("GET", `${f.base}/project`, { token: f.token[who] }))).releasable;
const record = async (id: string) => (await db.select({ r: aidlcRuns.record }).from(aidlcRuns).where(eq(aidlcRuns.id, id)))[0]!.r as RunRecord;
const entries = () => db.select().from(activity).where(eq(activity.action, "aidlc.release_again"));

describe("a version in main that is not live", () => {
  it("is offered on the project and goes to the test server, with the reason; written down as a release decision", async () => {
    const id = await place(7, 1, "rolledBack");
    expect(await offered("rina")).toEqual({ run: 7, runId: id, title: "Change 7", stage: "rolledBack", may: true });
    const r = await again("rina", id, { reason: "The address is free." });
    expect(r.status).toBe(200);
    expect(await json(r)).toMatchObject({ stage: "staging" });
    const { run } = await record(id);
    expect(run).toMatchObject({ stage: "staging", applying: { kind: "staging", ready: false, sha: SHA(7) } });
    expect(run.log.at(-1)).toMatchObject({ title: "Release asked again", person: f.ids.rina });
    expect((await db.select().from(aidlcDecisions)).map((d) => [d.gate, d.choice, d.boundTo, d.personId, d.reason])).toEqual([["g3", "again", SHA(7), f.ids.rina, "The address is free."]]);
    expect((await entries()).map((a) => a.after)).toEqual([{ role: "Owner", boundTo: SHA(7), reason: "The address is free." }]);
    expect(await offered("rina")).toBeNull();
  });

  it("the one merged last, whatever its number; one that was never set up to go live is none", async () => {
    const last = await place(5, 9, "merged"), before = await place(6, 3, "rejected", { closed: true });
    await place(8, 12, "merged", {}, false);
    expect(await offered("owen")).toMatchObject({ run: 5, runId: last });
    expect(await json(await again("owen", before))).toMatchObject({ error: { code: "invalid_state", reason: { key: "refusal.releaseNewer", values: { n: 5 } } } });
    expect((await again("owen", last)).status).toBe(200);
  });

  it("an app nobody has tried is not released this way either, and holds no older version up; once tried it is", async () => {
    const older = await place(6, 1, "merged"), id = await place(7, 2, "merged", { untried: { kind: "flutter", missing: ["Flutter"] } });
    expect(await json(await again("owen", id))).toMatchObject({ error: { code: "invalid_state", reason: { key: "refusal.releaseUntried" } } });
    expect(await offered("owen")).toMatchObject({ run: 6, runId: older });
    const { untried: _tried, ...run } = (await record(id)).run;
    await db.update(aidlcRuns).set({ record: { ...await record(id), run } }).where(eq(aidlcRuns.id, id));
    expect(await offered("owen")).toMatchObject({ run: 7, runId: id });
    expect((await again("owen", id)).status).toBe(200);
  });

  it("one whose rollback never finished says so: production may still run it", async () => {
    const id = await place(7, 1, "rejected", { parkCause: "rollbackFailed", from: "live", closed: true });
    expect(await offered("rina")).toMatchObject({ run: 7, runId: id, unfinished: true });
    // Asked again and cancelled since: the run says nothing of it any more, this computer's record does. No older one is rolled back past it.
    await db.update(aidlcRuns).set({ record: { ...await record(id), run: { ...(await record(id)).run, stage: "merged", parkCause: null } } }).where(eq(aidlcRuns.id, id));
    expect((await offered("rina")).unfinished).toBeUndefined();
    const home = path.join(deployHome(projectId), "deploy"), older = await place(6, 0, "live");
    mkdirSync(home, { recursive: true });
    try {
      writeFileSync(path.join(home, "production.json"), JSON.stringify({ run: 7, sha: SHA(7) }));
      expect(await offered("rina")).toMatchObject({ run: 7, unfinished: true });
      expect(await json(await decide("owen", older, { gate: "rollback", reason: "Back." }))).toMatchObject({ error: { code: "invalid_state", message: expect.stringContaining("request 7 is live now") } });
    } finally { rmSync(deployHome(projectId), { recursive: true, force: true }); }
  });

  it("a request brought in from another computer's log holds no release up", async () => {
    const waits = await place(6, 1, "g3"), other = await place(8, 5, "live");
    await db.update(aidlcRuns).set({ source: "recorded" }).where(eq(aidlcRuns.id, other));
    expect((await json(await call("GET", `${f.base}/runs/${waits}`, { token: f.token.owen }))).viewer.blocked.release?.code).not.toBe("newerLive");
  });

  it("an older one parked or waiting on its way there does not go over a newer one that is live", async () => {
    const waits = await place(6, 1, "g3"), parked = await place(7, 2, "parked", { from: "staging", parkCause: "gate" }), newest = await place(8, 5, "live");
    const newer = { error: { code: "invalid_state", message: expect.stringContaining("Request 8 brought a newer version") } };
    expect(await json(await decide("owen", waits, { gate: "g3", choice: "release", reason: "Go." }))).toMatchObject(newer);
    expect(await json(await decide("ana", parked, { gate: "parked", choice: "resume", reason: "The key is here." }))).toMatchObject(newer);
    expect(await json(await call("GET", `${f.base}/runs/${waits}`, { token: f.token.owen }))).toMatchObject({ viewer: { blocked: { release: { code: "newerLive", run: 8 } } } });
    // The newer one rolled back is out of the way.
    await db.update(aidlcRuns).set({ stage: "rolledBack" }).where(eq(aidlcRuns.id, newest));
    expect((await decide("ana", parked, { gate: "parked", choice: "resume", reason: "The key is here." })).status).toBe(200);
  });

  it("nothing is offered while the last one is live or on its way", async () => {
    await place(6, 1, "rejected", { closed: true });
    const id = await place(7, 2, "live");
    expect(await offered("owen")).toBeNull();
    expect(await json(await again("owen", id))).toMatchObject({ error: { reason: { key: "refusal.releaseNotNow" } } });
  });

  it("only whoever may release it; not signed out, not in an archived or stopped project; two at once ask once", async () => {
    const id = await place(7, 1, "merged");
    expect((await call("POST", `${f.base}/runs/${id}/release-again`, { body: { reason: "" } })).status).toBe(401);
    for (const who of ["dimas", "obi", "mira"] as const) expect([who, (await again(who, id)).status]).toEqual([who, 403]);
    expect((await offered("dimas")).may).toBe(false);
    expect((await again("owen", id, { reason: "", now: true })).status).toBe(400);
    expect((await again("owen", "not-an-id")).status).toBe(404);
    expect((await again("owen", Bun.randomUUIDv7())).status).toBe(404);
    await db.update(aidlcProjects).set({ killedAt: new Date(), killReason: "Stop." }).where(eq(aidlcProjects.id, projectId));
    expect((await json(await again("owen", id))).error.message).toContain("The kill switch is on");
    await db.update(aidlcProjects).set({ killedAt: null }).where(eq(aidlcProjects.id, projectId));
    await db.update(spaces).set({ status: "archived" }).where(eq(spaces.id, f.spaceId));
    expect([(await again("owen", id)).status, (await offered("owen")).may]).toEqual([409, false]);
    await db.update(spaces).set({ status: "active" }).where(eq(spaces.id, f.spaceId));
    expect(await entries()).toEqual([]);
    expect((await Promise.all([again("owen", id), again("rina", id)])).map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await entries()).toHaveLength(1);
  });
});

describe("a release turned back before it began", () => {
  it("leaves the version before as the live one, still to roll back, and the app a person turned off stays off", async () => {
    const live = await place(1, 1, "g3"), next = await place(2, 5, "g3");
    const release = (id: string) => decide("owen", id, { gate: "g3", choice: "release", reason: "Go." });
    const settle = async (id: string, move: (r: RunState) => RunState) => {
      const rec = await record(id), out = recordWith(rec, move(rec.run));
      await new PgRunStore({ spaceId: f.spaceId, projectId }).save(out.record, out.events, rec.seq);
    };
    expect((await release(live)).status).toBe(200);
    await settle(live, (r) => ({ ...r, stage: "live", applying: null }));
    const off = { by: f.ids.owen, at: 1, reason: "Wrong prices." };
    await db.update(aidlcProjects).set({ liveOff: off }).where(eq(aidlcProjects.id, projectId));
    expect((await release(next)).status).toBe(200);
    await settle(next, (r) => releaseBlocked(r, { kind: "keys", keys: ["DEPLOY_TOKEN"] }, Date.now()));
    expect((await db.select({ o: aidlcProjects.liveOff }).from(aidlcProjects).where(eq(aidlcProjects.id, projectId)))[0]!.o).toEqual(off);
    const page = await json(await call("GET", `${f.base}/runs/${next}`, { token: f.token.owen }));
    expect(page).toMatchObject({ stage: "g3", production: { run: 1, sha: SHA(1) }, viewer: { blocked: { g3: null, release: null } } });
    expect((await decide("owen", live, { gate: "rollback", reason: "Users report errors." })).status).toBe(200);
  });
});
