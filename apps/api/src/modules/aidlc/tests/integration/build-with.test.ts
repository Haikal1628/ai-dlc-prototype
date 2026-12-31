// What a new app is built with: said once, taken over by the requests after it, and refused once the project has an app.
import { beforeEach, expect, it, setDefaultTimeout } from "bun:test";
import { and, eq, inArray } from "drizzle-orm";
import { askQuestion, effectApplied, intakeDone, planReady, triaged, withBaseline, type RunState } from "@starterkit/shared/aidlc/run";
import { recordWith, type RunRecord } from "@starterkit/shared/aidlc/store";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { activity } from "../../../audit";
import { aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture } from "./fixture";

setDefaultTimeout(120_000);
let f: Awaited<ReturnType<typeof aidlcFixture>>, projectId: string;
beforeEach(async () => {
  f = await aidlcFixture();
  projectId = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values({ id: projectId, spaceId: f.spaceId, name: "Shop", repoPath: "none", setupSource: { kind: "empty" } });
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (r: Response): Promise<any> => r.json();
const send = (more: object = {}) => call("POST", `${f.base}/runs`, { token: f.token.owen, body: { title: "A stock list", text: "A small shop wants to see what is left of every item.", ...more } });
const chosen = async () => (await json(await call("GET", `${f.base}/project`, { token: f.token.owen }))).buildWith;
const recordOf = async (id: string) => (await db.select().from(aidlcRuns).where(eq(aidlcRuns.id, id)))[0]!.record as RunRecord;
const kindOf = async (id: string) => (await recordOf(id)).run.buildWith;

it("keeps the choice on the request, tells the next form, and later requests take it over", async () => {
  expect(await chosen()).toEqual({ chosen: null });
  const open = await json(await send());
  expect(await kindOf(open.id)).toBeUndefined();
  const first = await json(await send({ buildWith: "flutter" }));
  expect(await kindOf(first.id)).toBe("flutter");
  expect(await chosen()).toEqual({ chosen: "flutter" });
  const next = await json(await send());
  expect(await kindOf(next.id)).toBe("flutter");
  const other = await send({ buildWith: "kotlin" });
  expect(other.status).toBe(409);
  expect((await json(other)).error.reason).toEqual({ key: "refusal.buildWithOther", values: { kind: "Flutter" } });
  const [log] = await db.select().from(activity).where(and(eq(activity.action, "aidlc.request"), eq(activity.targetId, first.id)));
  expect((log!.after as { buildWith?: string }).buildWith).toBe("flutter");
});

it("a closed request no longer decides; the product's plan does before any other", async () => {
  const first = await json(await send({ buildWith: "kotlin" }));
  await db.update(aidlcRuns).set({ stage: "rejected" }).where(eq(aidlcRuns.id, first.id));
  expect(await chosen()).toEqual({ chosen: null });
  const plan = await json(await send({ buildWith: "mobile" }));
  await db.update(aidlcRuns).set({ product: "idea" }).where(eq(aidlcRuns.id, plan.id));
  const later = await json(await send()), kept = await recordOf(later.id);
  await db.update(aidlcRuns).set({ record: { ...kept, run: { ...kept.run, buildWith: "web" } } }).where(eq(aidlcRuns.id, later.id));
  expect(await chosen()).toEqual({ chosen: "mobile" });
});

it("refuses the choice once the project has an app, and an unknown kind always", async () => {
  expect((await send({ buildWith: "cobol" })).status).toBe(400);
  await db.update(aidlcProjects).set({ setupSource: { kind: "folder", path: "D:/work/shop" } }).where(eq(aidlcProjects.id, projectId));
  expect(await chosen()).toBeNull();
  const r = await send({ buildWith: "web" });
  expect(r.status).toBe(409);
  expect((await json(r)).error.reason.key).toBe("refusal.buildWithBuilt");
  expect((await send()).status).toBe(201);
});

const KINDS = { text: "Which one should the app be built with?", options: ["React Native", "Flutter", "Kotlin"], blocking: true };
/** The request at the System Analyst's question about the kind. */
const asked = (id: string) => moved(id, (r, at) => askQuestion(r, "Planner", KINDS, at));
/** The request read and at work, then this. */
async function moved(id: string, next: (r: RunState, at: number) => RunState) {
  const rec = await recordOf(id), at = Date.now();
  const working = rec.run.stage === "planning" ? rec.run : triaged(intakeDone(effectApplied(rec.run, { kind: "start", sha: "b".repeat(40) }, at), at), at);
  const out = recordWith(rec, next(working, at));
  await new PgRunStore({ spaceId: f.spaceId, projectId }).save(out.record, out.events, rec.seq);
}
const answer = (id: string, words: string) => call("POST", `${f.base}/runs/${id}/decisions`, { token: f.token.owen, body: { gate: "answer", answer: words } });

it("an answer chooses the kind only when no other request chose another; its own earlier choice does not count", async () => {
  const first = await json(await send()), second = await json(await send({ buildWith: "kotlin" }));
  await asked(first.id);
  const no = await answer(first.id, "Flutter");
  expect(no.status).toBe(409);
  expect((await json(no)).error.reason).toEqual({ key: "refusal.buildWithAnswer", values: { kind: "Kotlin" } });
  expect((await recordOf(first.id)).run).toMatchObject({ stage: "needsInput" });
  await db.update(aidlcRuns).set({ stage: "rejected" }).where(eq(aidlcRuns.id, second.id));
  expect((await answer(first.id, "Flutter")).status).toBe(200);
  expect(await kindOf(first.id)).toBe("flutter");
  await asked(first.id);
  expect((await answer(first.id, "React Native")).status).toBe(200);
  expect(await chosen()).toEqual({ chosen: "mobile" });
});

it("a closed request is not opened again beside another kind; beside its own kind it is", async () => {
  const one = await json(await send({ buildWith: "flutter" }));
  expect((await call("POST", `${f.base}/runs/${one.id}/stop`, { token: f.token.owen, body: { reason: "" } })).status).toBe(200);
  expect((await call("POST", `${f.base}/runs/${one.id}/decisions`, { token: f.token.owen, body: { gate: "parked", choice: "close", reason: "Not now." } })).status).toBe(200);
  const two = await json(await send({ buildWith: "kotlin" }));
  const reopen = () => call("POST", `${f.base}/runs/${one.id}/reopen`, { token: f.token.owen, body: { reason: "" } });
  const no = await reopen();
  expect(no.status).toBe(409);
  expect((await json(no)).error.reason).toEqual({ key: "refusal.buildWithReopen", values: { kind: "Kotlin" } });
  const rec = await recordOf(two.id);
  await db.update(aidlcRuns).set({ record: { ...rec, run: { ...rec.run, buildWith: "flutter" } } }).where(eq(aidlcRuns.id, two.id));
  expect((await reopen()).status).toBe(200);
});

it("words with any other decision that choose another kind are refused beside a request that chose one", async () => {
  const first = await json(await send({ buildWith: "flutter" })), second = await json(await send());
  const small = await json(await send({ title: "Fix typo in a label", text: "The label on the list says Recieve." }));
  await moved(second.id, (r, at) => withBaseline(planReady(r, at, { cost: 0, ms: 0 }), "a".repeat(64)));
  await moved(small.id, (r) => r);
  const { baselineVersion: version, stage } = (await recordOf(second.id)).run;
  expect([stage, (await recordOf(small.id)).run.stage]).toEqual(["g1", "building"]);
  const change = (reason: string) => call("POST", `${f.base}/runs/${second.id}/decisions`, { token: f.token.owen, body: { gate: "g1", choice: "change", reason, version } });
  const full = (reason: string) => call("POST", `${f.base}/runs/${small.id}/path`, { token: f.token.owen, body: { to: "full", reason } });
  for (const no of [await change("Ganti ke Kotlin."), await full("Ganti ke Kotlin.")]) {
    expect(no.status).toBe(409);
    expect((await json(no)).error.reason).toEqual({ key: "refusal.buildWithOther", values: { kind: "Flutter" } });
  }
  expect([(await recordOf(second.id)).run.stage, await kindOf(second.id)]).toEqual(["g1", "flutter"]);
  // Nothing else stands with a kind of its own: the words decide.
  await db.update(aidlcRuns).set({ stage: "rejected" }).where(inArray(aidlcRuns.id, [first.id, small.id]));
  expect((await change("Ganti ke Kotlin.")).status).toBe(200);
  expect(await kindOf(second.id)).toBe("kotlin");
});
