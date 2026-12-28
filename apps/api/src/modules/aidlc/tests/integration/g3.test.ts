// PRD 8.6 step 3, kontrak G3: G3 (release, hold, cancel) and a rollback through the decision route, in the §12 order. The
// route stores the decision and queues the worker, which applies the deploy step (the engine's own tests cover that part).
import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { createFixture } from "@starterkit/engine/src/fixture";
import { git } from "@starterkit/engine/src/git";
import {
  buildReady, ciResult, rollbackFailed, decideG1, decideG2, decideG3, decideRollback, deployReadiness, effectApplied, intakeDone, planReady, productionChecked, qaResult, stagingChecked, triaged,
  withBaseline, withReviewSha, type RunState,
} from "@starterkit/shared/aidlc/run";
import { recordWith, requestRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { boss, QUEUES } from "../../../../kernel/jobs";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { withSpace } from "../../../spaces";
import { recordDecision } from "../../decisions";
import { aidlcDecisions, aidlcMemberFlags, aidlcProjects, aidlcRuns } from "../../schema";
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
const T = Date.now(), M = { cost: 0.1, ms: 1000 };
const BASELINE = "a".repeat(64), SHA = "c".repeat(40), HEAD = "d".repeat(40);
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const healthy = (target: "staging" | "production") => ({ target, url: `http://127.0.0.1:${target === "staging" ? 4801 : 4802}/health`, status: 200, ms: 3, ok: true, checks: 1 });

async function place(n: number, move: (r: RunState) => RunState, requester = f.ids.rina) {
  const base = requestRecord({ id: n, ...FULL, requester, at: T });
  const run = move(effectApplied(base.record.run, { kind: "start", sha: "b".repeat(40) }, T));
  const out = recordWith(base.record, run);
  await new PgRunStore({ spaceId: f.spaceId, projectId }).create(out.record, [...base.events, ...out.events]);
  const [row] = await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, n)));
  return row!.id;
}
/** Merged with deploy settings as `merged`, its readiness checked and its test server healthy: waiting at G3. */
const atG3 = (merged: string) => (r: RunState) => {
  let x = decideG1(withBaseline(planReady(triaged(intakeDone(r, T), T), T, M), BASELINE), { person: f.ids.owen, role: "Owner" }, "approve", "", T)!;
  x = effectApplied(x, { kind: "lock", sha: HEAD }, T);
  x = withReviewSha(qaResult(ciResult(buildReady(x, T, M), true, T, 500), "PASS", T, M), SHA);
  x = decideG2(x, { person: f.ids.dimas, role: "Approver" }, "approve", "", T, undefined, SHA)!;
  x = effectApplied(x, { kind: "merge", sha: merged }, T, { deploy: true });
  x = deployReadiness(x, { config: true, secrets: [] }, T);
  return stagingChecked(x, healthy("staging"), T);
};
/** Released and healthy in production. */
const OWNER = () => ({ person: f.ids.owen, role: "Owner" as const });
const live = (merged: string) => (r: RunState) => productionChecked(decideG3(atG3(merged)(r), OWNER(), "release", "", T)!, healthy("production"), T);
const decide = (who: keyof typeof f.token, id: string, body: object) => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token[who], body });
const jobs = async (id: string) => (await (await boss()).findJobs(QUEUES.aidlcAdvance, { key: id, queued: true })).length;
const stored = async (id: string) => (await db.select().from(aidlcRuns).where(eq(aidlcRuns.id, id)))[0]!;
/** The release decision row the route writes, for runs placed as live without going through it. */
const released = async (id: string, sha: string) => recordDecision(db as never, {
  spaceId: f.spaceId, runId: id, events: [], fallbackSeq: 1, gate: "g3", choice: "release", personId: f.ids.owen, role: "Owner", boundTo: sha, reason: "Checked",
});

describe("G3 through the decision route", () => {
  it("an Owner releases: the run waits for the worker's release of the merged commit; the decision row names that commit", async () => {
    const merged = "e".repeat(40), id = await place(1, atG3(merged));
    expect((await stored(id)).stage).toBe("g3");
    const r = await decide("owen", id, { gate: "g3", choice: "release", reason: "Checked on the test server" });
    expect(r.status).toBe(200);
    const run = await json(r);
    expect(run).toMatchObject({ stage: "releasing", run: { applying: { kind: "release", sha: merged } } });
    expect(run.viewer.blocked.g3).toMatchObject({ code: "applying" });
    const [row] = await db.select().from(aidlcDecisions).where(eq(aidlcDecisions.runId, id));
    expect(row).toMatchObject({ gate: "g3", choice: "release", boundTo: merged, role: "Owner" });
    expect(await jobs(id)).toBe(1);
    expect((await db.select().from(activity).where(eq(activity.action, "aidlc.decide"))).at(-1)?.after).toMatchObject({ gate: "g3", choice: "release", boundTo: merged });
  });

  it("another Member or a member without an AI-DLC role cannot decide the release approval; the requester may (PRD 0.78, 1.09); cancelling needs a reason", async () => {
    const id = await place(1, atG3("e".repeat(40)));
    expect((await decide("dimas", id, { gate: "g3", choice: "release", reason: "" })).status).toBe(403);
    expect((await decide("mira", id, { gate: "g3", choice: "release", reason: "" })).status).toBe(403);
    // Rina sent the request: she is past the role check, so her cancel is refused for its missing reason, not for who she is.
    expect((await decide("rina", id, { gate: "g3", choice: "cancel", reason: "" })).status).toBe(400);
    expect((await decide("owen", id, { gate: "g3", choice: "cancel", reason: "" })).status).toBe(400);
    expect((await decide("owen", id, { gate: "g3", choice: "ship", reason: "" })).status).toBe(400);
    expect((await stored(id)).stage).toBe("g3");
    expect(await db.select().from(aidlcDecisions)).toHaveLength(0);
  });

  it("hold keeps the test server; cancel stops it and the run ends merged once the worker has; an Admin may decide", async () => {
    const id = await place(1, atG3("e".repeat(40)));
    expect(await json(await decide("owen", id, { gate: "g3", choice: "hold", reason: "" }))).toMatchObject({ stage: "g3", run: { applying: null } });
    const c = await json(await decide("ana", id, { gate: "g3", choice: "cancel", reason: "Not this week" }));
    expect(c).toMatchObject({ stage: "g3", run: { applying: { kind: "stopStaging" } } });
    expect((await db.select().from(aidlcDecisions).where(eq(aidlcDecisions.runId, id))).map((x) => [x.choice, x.role])).toEqual([["hold", "Owner"], ["cancel", "Admin"]]);
  });

  it("G3 on a run that is not at G3 is refused (409), nothing stored", async () => {
    const id = await place(1, (r) => intakeDone(r, T));
    const r = await decide("owen", id, { gate: "g3", choice: "release", reason: "" });
    expect(r.status).toBe(409);
    expect(await db.select().from(aidlcDecisions)).toHaveLength(0);
  });

  it("the run page lists G3 as waiting for the Owner, and the Decisions page counts it", async () => {
    const id = await place(1, atG3("e".repeat(40)));
    const run = await json(await call("GET", `${f.base}/runs/${id}`, { token: f.token.owen }));
    expect(run.viewer.blocked).toMatchObject({ g3: null, rollback: { code: "notAt", d: "rollback" } });
    const page = await json(await call("GET", "/v1/aidlc/decisions", { token: f.token.owen }));
    expect(page.counts.g3).toBe(1);
    expect(page.items[0].dueAt).toBeNull();
    expect(page.items.map((x: { kind: string }) => x.kind)).toEqual(["g3"]);
  });
});

describe("a release the project refuses (review of step 3)", () => {
  it("the kill switch on: Release is refused and blocked on the page, hold and cancel still go", async () => {
    const id = await place(1, atG3("e".repeat(40)));
    await db.update(aidlcProjects).set({ killedAt: new Date(), killedBy: f.ids.ana, killReason: "Stop everything" }).where(eq(aidlcProjects.id, projectId));
    const page = await json(await call("GET", `${f.base}/runs/${id}`, { token: f.token.owen }));
    expect(page.viewer.blocked).toMatchObject({ g3: null, release: { code: "killSwitchOn" } });
    const r = await decide("owen", id, { gate: "g3", choice: "release", reason: "" });
    expect([r.status, (await json(r)).error.message]).toEqual([409, "The kill switch is on: nothing is released until the project Admin turns it off."]);
    expect((await stored(id)).stage).toBe("g3");
    expect((await decide("owen", id, { gate: "g3", choice: "hold", reason: "" })).status).toBe(200);
    expect((await decide("owen", id, { gate: "g3", choice: "cancel", reason: "Stopped" })).status).toBe(200);
  });

  it("another run releasing, or the release in production rolling back: Release is refused, naming that run", async () => {
    const a = await place(1, (r) => decideG3(atG3("e".repeat(40))(r), OWNER(), "release", "", T)!);
    const b = await place(2, atG3("f".repeat(40)));
    expect((await stored(a)).stage).toBe("releasing");
    const page = await json(await call("GET", `${f.base}/runs/${b}`, { token: f.token.owen }));
    expect(page.viewer.blocked.release).toEqual({ code: "productionBusy", run: 1 });
    const r = await decide("owen", b, { gate: "g3", choice: "release", reason: "" });
    expect([r.status, (await json(r)).error.message]).toEqual([409, "Production is being changed by request 1: release once it has finished."]);

    const c = await place(3, (r) => decideRollback(live("1".repeat(40))(r), OWNER(), "Broke it", T)!);
    await released(c, "1".repeat(40));
    await db.update(aidlcRuns).set({ stage: "live" }).where(eq(aidlcRuns.id, a));
    expect((await stored(c)).record).toMatchObject({ run: { applying: { kind: "rollback" } } });
    expect((await json(await call("GET", `${f.base}/runs/${b}`, { token: f.token.owen }))).viewer.blocked.release).toEqual({ code: "productionBusy", run: 3 });
    expect((await decide("owen", b, { gate: "g3", choice: "release", reason: "" })).status).toBe(409);
  });

  it("the release in production parked with its rollback unfinished: Release is refused; that run's resume goes", async () => {
    const a = await place(1, (r) => rollbackFailed(decideRollback(live("1".repeat(40))(r), OWNER(), "Broke it", T)!, "The command failed.", T));
    await released(a, "1".repeat(40));
    const b = await place(2, atG3("f".repeat(40)));
    expect((await stored(a)).stage).toBe("parked");
    expect((await json(await call("GET", `${f.base}/runs/${b}`, { token: f.token.owen }))).viewer.blocked.release).toEqual({ code: "productionBusy", run: 1 });
    expect((await decide("owen", b, { gate: "g3", choice: "release", reason: "" })).status).toBe(409);
    expect((await decide("ana", a, { gate: "parked", choice: "resume", reason: "Try again" })).status).toBe(200);
  });
});

describe("a rollback through the decision route", () => {
  it("a run at G3 names the release in production now, the version a failed release puts back; none yet is null", async () => {
    const page = async (id: string) => json(await call("GET", `${f.base}/runs/${id}`, { token: f.token.owen }));
    const b = await place(2, atG3("f".repeat(40)));
    expect((await page(b)).production).toBeNull();
    const a = await place(1, live("e".repeat(40)));
    await released(a, "e".repeat(40));
    expect((await page(b)).production).toEqual({ run: 1, sha: "e".repeat(40) });
    expect("production" in (await page(a))).toBe(false);
  });

  it("a requester who may not approve their own request (Obi, canApproveOwn off) decides neither G3 nor a rollback (403)", async () => {
    const atGate = await place(1, atG3("e".repeat(40)), f.ids.obi);
    expect((await decide("obi", atGate, { gate: "g3", choice: "release", reason: "" })).status).toBe(403);
    const merged = "f".repeat(40), inProduction = await place(2, live(merged), f.ids.obi);
    await released(inProduction, merged);
    expect((await decide("obi", inProduction, { gate: "rollback", reason: "Wrong label on the page" })).status).toBe(403);
    expect(await db.select().from(aidlcDecisions).where(eq(aidlcDecisions.personId, f.ids.obi))).toHaveLength(0);
    // The flag is what refuses him: with it on he is past the role check (a cancel without a reason is 400, not 403).
    await withSpace({ spaceIds: [f.spaceId], userId: null }, (tx) => tx.update(aidlcMemberFlags).set({ canApproveOwn: true }).where(eq(aidlcMemberFlags.userId, f.ids.obi)));
    expect((await decide("obi", atGate, { gate: "g3", choice: "cancel", reason: "" })).status).toBe(400);
  });

  it("an Owner rolls back the release in production, with a reason; the worker is queued", async () => {
    const merged = "e".repeat(40), id = await place(1, live(merged));
    await released(id, merged);
    expect((await decide("owen", id, { gate: "rollback", reason: "" })).status).toBe(400);
    const r = await decide("owen", id, { gate: "rollback", reason: "Wrong label on the page" });
    expect(r.status).toBe(200);
    expect(await json(r)).toMatchObject({ stage: "live", run: { applying: { kind: "rollback" } } });
    expect(await jobs(id)).toBe(1);
  });

  it("only the latest release: an older live run is refused and its page says which run is live now", async () => {
    const a = await place(1, live("e".repeat(40))), b = await place(2, live("f".repeat(40)));
    await released(a, "e".repeat(40));
    await released(b, "f".repeat(40));
    const page = await json(await call("GET", `${f.base}/runs/${a}`, { token: f.token.owen }));
    expect(page.viewer.blocked.rollback).toEqual({ code: "notLatestRelease", run: 2 });
    const r = await decide("owen", a, { gate: "rollback", reason: "Old one" });
    expect([r.status, (await json(r)).error.message]).toEqual([409, "Only the latest release can be rolled back: request 2 is live now."]);
    expect((await stored(a)).record).toMatchObject({ run: { applying: null } });
    expect((await decide("owen", b, { gate: "rollback", reason: "Broke the greeting" })).status).toBe(200);
  });

  it("once the newer release was rolled back, the older one is in production again and may roll back", async () => {
    const a = await place(1, live("e".repeat(40)));
    const b = await place(2, (r) => effectApplied(decideRollback(live("f".repeat(40))(r), OWNER(), "Broke it", T)!, { kind: "rollback", sha: "e".repeat(40) }, T));
    await released(a, "e".repeat(40));
    await released(b, "f".repeat(40));
    expect((await stored(b)).stage).toBe("rolledBack");
    expect((await decide("owen", a, { gate: "rollback", reason: "Back to before both" })).status).toBe(200);
  });
});

describe("a request merged where no deploy was set up (kontrak G3 section 9)", () => {
  const SCRATCH = path.resolve(import.meta.dir, "../../../../../../..", ".superpowers", "scratch"), REPO = `aidlc-g3-tests/${process.pid}`, dir = path.join(SCRATCH, REPO);
  const gone = () => rmSync(dir, { recursive: true, force: true });
  afterAll(gone);
  /** Merged by the final approval; the engine found no deploy settings on main. */
  const merged = (r: RunState) => {
    const x = decideG2(withReviewSha(qaResult(ciResult(buildReady(effectApplied(decideG1(withBaseline(planReady(triaged(intakeDone(r, T), T), T, M), BASELINE), { person: f.ids.owen, role: "Owner" }, "approve", "", T)!,
      { kind: "lock", sha: HEAD }, T), T, M), true, T, 500), "PASS", T, M), SHA), { person: f.ids.dimas, role: "Approver" }, "approve", "", T, undefined, SHA)!;
    return effectApplied(x, { kind: "merge", sha: "e".repeat(40) }, T, { deploy: false });
  };
  const page = async (id: string) => json(await call("GET", `${f.base}/runs/${id}`, { token: f.token.rina }));
  /** The project's main with these deploy settings, whatever branch its folder shows. */
  const settings = async (deploy: unknown) => {
    const file = path.join(dir, ".aidlc/project.json"), { deploy: _, ...rest } = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    writeFileSync(file, JSON.stringify(deploy === undefined ? rest : { ...rest, deploy }));
    await git(dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "Deploy settings");
  };
  const target = (port: number) => ({ command: ["bun", "src/serve.ts"], health: `http://127.0.0.1:${port}/health` });

  it("its page says whether main has working deploy settings by now, so nobody sets them up twice; no other request's page does", async () => {
    gone();
    await createFixture(dir);
    await db.update(aidlcProjects).set({ repoPath: REPO }).where(eq(aidlcProjects.id, projectId));
    const id = await place(1, merged);
    expect(await page(id)).toMatchObject({ stage: "merged", deployReady: false });
    await settings({ staging: target(4801), production: target(4802) });
    expect((await page(id)).deployReady).toBe(true);
    // Settings the engine can't use, or a test server per request alone, set up no deploy.
    await settings({ staging: target(4801) });
    expect((await page(id)).deployReady).toBe(false);
    await settings({ preview: { command: ["bun", "src/serve.ts"], health: "/health" } });
    expect((await page(id)).deployReady).toBe(false);
    gone();
    expect((await page(id)).deployReady).toBe(false);
    expect(await page(await place(2, atG3("e".repeat(40))))).not.toHaveProperty("deployReady");
  }, 60_000);
});
