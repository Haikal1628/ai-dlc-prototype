// F-A12, owner's decision of 23 Dec 2026: what did not block anyone comes in one summary a day at 08:00 Asia/Jakarta, per
// person, from the runs' own events; nothing new, no summary; two workers send one. What was reported once is not again, and
// what was not is never lost.
import { beforeEach, expect, it, setDefaultTimeout } from "bun:test";
import { and, asc, eq } from "drizzle-orm";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import { callFailed, newRun, planCheckDropped, type RunState, stepCutOff, stepInterrupted } from "@starterkit/shared/aidlc/run";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { decryptSecret } from "../../../../kernel/crypto";
import { boss, JOB_TZ } from "../../../../kernel/jobs";
import { activity } from "../../../audit";
import { clearMail, sentMail } from "../../../../kernel/mailer";
import { eventSubject, fanoutNotification, firstTime, notificationDeliveries, sendEmail, notificationEvents as events, notificationItems, registerNotifications } from "../../../notifications";
import { spaceMembers, spaces } from "../../../spaces";
import { DIGEST_CRON, digestEnd, sendDigests } from "../../digest";
import { Digest, NOTICES_FROM } from "../../notice-types";
import { aidlcNotifications } from "../../notifications";
import { aidlcOrg, aidlcProjects, aidlcRuns } from "../../schema";
import { PgRunStore } from "../../store";
import { aidlcFixture, onlyAnaIsAdmin, type Person } from "./fixture";

setDefaultTimeout(60_000);
registerNotifications(aidlcNotifications);
const H = 3_600_000, DAY = 24 * H;
/** Today's 08:00 in Jakarta, as the job at 08:00 sees it. */
const END = digestEnd(Date.now());
let f: Awaited<ReturnType<typeof aidlcFixture>>, tasks: string, other: string;
beforeEach(async () => {
  f = await aidlcFixture();
  await onlyAnaIsAdmin(f.ids.ana);
  await db.delete(aidlcOrg);
  clearMail();
  tasks = Bun.randomUUIDv7(); other = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([{ id: tasks, spaceId: f.spaceId, name: "Tasks app", repoPath: "digest/a" }, { id: other, spaceId: f.otherSpaceId, name: "Other app", repoPath: "digest/b" }]);
  await db.insert(spaceMembers).values({ spaceId: f.otherSpaceId, userId: f.ids.mira, role: "aidlc_owner" });
});
async function run(o: { by?: Person; number?: number; project?: string; source?: "live" | "simulation" | "recorded"; log: { title: string; at: number; person?: Person; text?: string }[]; stage?: RunState["stage"] }) {
  const projectId = o.project ?? tasks, number = o.number ?? 1;
  const store = new PgRunStore({ spaceId: projectId === tasks ? f.spaceId : f.otherSpaceId, projectId, source: o.source ?? "live" });
  const out = requestRecord({ id: number, title: "Add a due date", text: "Show it.", requester: f.ids[o.by ?? "rina"], at: o.log[0]!.at - H });
  const rec = out.record as RunRecord;
  const next = recordWith(rec, { ...rec.run, applying: null, stage: o.stage ?? "merged", log: [...rec.run.log, ...o.log.map((l) => ({ actor: l.person ? "Owner" as const : "Orchestrator" as const, ...(l.person ? { person: f.ids[l.person] } : {}), title: l.title, text: l.text ?? "", at: l.at }))] });
  await store.create(next.record, [...out.events, ...next.events]);
  return (await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, number))))[0]!.id;
}
const digests = async () => (await db.select().from(events).where(eq(events.type, "aidlc.daily_digest")).orderBy(asc(events.id)));
const def = aidlcNotifications.find((d) => d.type === "aidlc.daily_digest")!;
const text = (e: typeof events.$inferSelect) => def.render({ id: e.subjectId, spaceId: null, payload: JSON.parse(decryptSecret(e.payloadEnc, `notification:${e.id}:payload`)) });
const people = async () => (await digests()).map((e) => (Object.keys(f.ids) as Person[]).find((p) => f.ids[p] === e.subjectId)).sort();
const of = async (p: Person) => (await digests()).filter((e) => e.subjectId === f.ids[p]).map(text);

it("runs at 08:00 in Jakarta, and belongs to that morning however late it runs", async () => {
  const [next] = (await boss()).previewSchedule(DIGEST_CRON, { tz: JOB_TZ, count: 1 }) as unknown as (Date | string)[];
  expect(new Date(next!).toISOString()).toMatch(/T01:00:00/);
  expect(new Date(digestEnd(Date.parse("2026-12-23T01:00:00Z"))).toISOString()).toBe("2026-12-23T01:00:00.000Z");
  expect(new Date(digestEnd(Date.parse("2026-12-23T00:59:59Z"))).toISOString()).toBe("2026-12-22T01:00:00.000Z");
  expect(new Date(digestEnd(Date.parse("2026-12-23T16:00:00Z"))).toISOString()).toBe("2026-12-23T01:00:00.000Z");
});

it("the sender, the Product Owner and the Admin get one summary; nobody in another space or without a part in it", async () => {
  const id = await run({ log: [{ title: "CI failed (1/2)", at: END - 3 * H }, { title: "Merged", at: END - 2 * H }] });
  await run({ number: 2, by: "dimas", stage: "rolledBack", log: [{ title: "Live", at: END - 2 * H }, { title: "Rolled back", at: END - H }] });
  expect(await sendDigests(db, END)).toBe(4);
  expect(await people()).toEqual(["ana", "dimas", "owen", "rina"]);
  expect(await of("rina")).toEqual([{ title: "Your daily AI-DLC summary", body: "Tasks app: 1 request added to the app, 1 step failed and was tried again.", href: `/aidlc/requests/${id}` }]);
  expect(await of("dimas")).toMatchObject([{ body: "Tasks app: 1 request rolled back." }]);
  expect(await of("owen")).toMatchObject([{ body: "Tasks app: 1 request added to the app, 1 request rolled back, 1 step failed and was tried again.", href: "/aidlc/requests" }]);
  // Delivered to its person only, the app's Admin included.
  for (const e of await digests()) await fanoutNotification(db, { eventId: e.id, spaceId: null });
  expect(await db.select().from(notificationItems)).toHaveLength(4);
  const mine = (await (await call("GET", "/v1/notifications", { token: f.token.rina })).json()) as { items: { body: string }[] };
  expect(mine.items.map((x) => x.body)).toEqual(["Tasks app: 1 request added to the app, 1 step failed and was tried again."]);
});

it("nothing new, nothing sent: waits, steps going well, a recorded run and news older than a week are not in it", async () => {
  await run({ stage: "g1", log: [{ title: "Waiting for G1", at: END - H }, { title: "CI green", at: END - H }] });
  await run({ number: 2, source: "recorded", log: [{ title: "Merged", at: END - H }] });
  await run({ number: 3, log: [{ title: "Merged", at: END - 8 * DAY }] });
  expect(await sendDigests(db, END)).toBe(0);
  expect(await digests()).toHaveLength(0);
});

it("a step cut off because a person stopped the work, or whose cost only is not known, was not tried again: it is not in it, one that ended by itself is", async () => {
  const none = newRun({ id: 1, title: "Add a due date", text: "Show it.", requester: "Rina", at: 0 }), last = (r: RunState) => { const { title, text } = r.log.at(-1)!; return { title, text, at: END - H }; };
  const cut = [last(stepCutOff(none, 1, "Builder")), last(stepCutOff(none, 1, null)), last(callFailed(none, 1, "Builder", 1, null)), last(callFailed(none, 1, null, 1, null)), last(planCheckDropped(none, 1, null))];
  await run({ stage: "building", log: cut });
  expect(await sendDigests(db, END)).toBe(0);
  await run({ number: 2, stage: "building", log: [...cut, last(stepInterrupted(none, 1, "Builder", 1))] });
  expect(await sendDigests(db, END)).toBe(3);
  expect(await of("rina")).toMatchObject([{ body: "Tasks app: 1 step failed and was tried again." }]);
});

it("two workers at once, and any retry, send one per person; the next day only what is new since", async () => {
  await run({ log: [{ title: "Merged", at: END - H }] });
  await Promise.all([sendDigests(db, END), sendDigests(db, END)]);
  expect(await sendDigests(db, END + 5 * H)).toBe(0);
  expect(await digests()).toHaveLength(3);
  expect(await sendDigests(db, END + DAY)).toBe(0);
  await run({ number: 2, log: [{ title: "Merged", at: END + 2 * H }] });
  // A morning nobody was there to send it (a worker off) is caught up by the next one.
  expect(await sendDigests(db, END + 3 * DAY)).toBe(3);
  expect(await of("rina")).toMatchObject([{ body: "Tasks app: 1 request added to the app." }, { body: "Tasks app: 1 request added to the app." }]);
});

it("Stop AI lifted is in it for the project's people, but not for who lifted it; nor is one's own closing of a run", async () => {
  await db.insert(activity).values({ id: Bun.randomUUIDv7(), at: new Date(END - H), actorId: f.ids.owen, actorName: "Owen", action: "aidlc.kill_lift", targetType: "aidlc_project", targetId: tasks, targetLabel: "Tasks app" });
  await run({ stage: "rejected", log: [{ title: "G1 rejected", at: END - H, person: "ana" }] });
  await sendDigests(db, END);
  expect(await people()).toEqual(["ana", "dimas", "eko", "obi", "owen", "reza", "rina"]);
  expect(await of("ana")).toMatchObject([{ body: "Tasks app: AI turned on again." }]);
  expect(await of("owen")).toMatchObject([{ body: "Tasks app: 1 request closed." }]);
  expect(await of("rina")).toMatchObject([{ body: "Tasks app: 1 request closed, AI turned on again." }]);
});

it("a request closed and opened again since the last summary is not told as closed (PRD 1.38)", async () => {
  await run({ stage: "parked", log: [{ title: "Parked run closed", at: END - 2 * H, person: "ana" }, { title: "Request reopened", at: END - H, person: "ana" }] });
  expect(await sendDigests(db, END)).toBe(0);
});

it("someone who left the project before it was delivered gets nothing", async () => {
  await run({ log: [{ title: "Merged", at: END - H }] });
  await sendDigests(db, END);
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, f.ids.rina));
  for (const e of await digests()) await fanoutNotification(db, { eventId: e.id, spaceId: null });
  expect((await db.select().from(notificationItems)).map((x) => x.recipientId).sort()).toEqual([f.ids.ana, f.ids.owen].sort());
});

/** More events on a stored run, as a step that ends later saves them, whatever moment they carry. */
async function append(number: number, log: { title: string; at: number }[], projectId = tasks) {
  const store = new PgRunStore({ spaceId: projectId === tasks ? f.spaceId : f.otherSpaceId, projectId });
  const rec = (await store.load(number)) as RunRecord;
  const out = recordWith(rec, { ...rec.run, log: [...rec.run.log, ...log.map((l) => ({ actor: "Orchestrator" as const, title: l.title, text: "", at: l.at }))] });
  await store.save(out.record, out.events, rec.seq);
}
const deliver = async () => { for (const e of await digests()) await fanoutNotification(db, { eventId: e.id, spaceId: null }); };
const inbox = async (p: Person) => ((await (await call("GET", "/v1/notifications", { token: f.token[p] })).json()) as { items: { id: string; title: string; body: string; href: string | null }[] }).items;
const mail = async () => { for (const d of await db.select().from(notificationDeliveries)) await sendEmail(db, { deliveryId: d.id, spaceId: d.spaceId }); return sentMail(); };
const kill = (on: boolean) => call("POST", "/v1/aidlc/kill", { token: f.token.ana, body: { on, reason: "Stop." } });
const join = (person: Person) => db.insert(spaceMembers).values({ spaceId: f.otherSpaceId, userId: f.ids[person], role: "aidlc_owner" });

it("an event saved after the summary but stamped before it is in the next one, once", async () => {
  await run({ stage: "verified", log: [{ title: "CI failed (1/2)", at: END - 3 * H }] });
  await run({ number: 2, stage: "verified", log: [{ title: "Triage: full path, risk Low", at: END - 3 * H }] });
  expect(await sendDigests(db, END)).toBe(3);
  await append(1, [{ title: "Merged", at: END - 2 * H }]);
  await append(2, [{ title: "Merged", at: END - 2 * H }]);
  expect(await sendDigests(db, END + DAY)).toBe(3);
  expect(await sendDigests(db, END + 2 * DAY)).toBe(0);
  expect((await of("rina")).map((x) => x.body)).toEqual(["Tasks app: 1 step failed and was tried again.", "Tasks app: 2 requests added to the app."]);
});

it("someone who left one of two projects keeps the other's news: delivered, mailed, and in what was stored", async () => {
  await join("owen");
  await run({ log: [{ title: "Merged", at: END - H }] });
  await run({ project: other, log: [{ title: "Live", at: END - H }] });
  await sendDigests(db, END);
  await deliver();
  expect((await inbox("owen"))[0]!.body).toBe("Other app: 1 request released. Tasks app: 1 request added to the app.");
  await db.delete(spaceMembers).where(and(eq(spaceMembers.userId, f.ids.owen), eq(spaceMembers.spaceId, f.otherSpaceId)));
  const [x] = await inbox("owen");
  expect(x!.body).toBe("Tasks app: 1 request added to the app.");
  expect(((await (await call("GET", `/v1/notifications/${x!.id}`, { token: f.token.owen })).json()) as { body: string }).body).toBe(x!.body);
  const owens = (await mail()).filter((m) => m.to === "owen@example.test");
  expect(owens).toHaveLength(1);
  expect(owens[0]!.text).not.toContain("Other app");
  expect(owens[0]!.text).toContain("Tasks app");
});
it("someone who left a project before it was delivered still gets the other's", async () => {
  await join("owen");
  await run({ log: [{ title: "Merged", at: END - H }] });
  await run({ project: other, log: [{ title: "Live", at: END - H }] });
  await sendDigests(db, END);
  await db.delete(spaceMembers).where(and(eq(spaceMembers.userId, f.ids.owen), eq(spaceMembers.spaceId, f.otherSpaceId)));
  await deliver();
  expect((await inbox("owen")).map((x) => x.body)).toEqual(["Tasks app: 1 request added to the app."]);
});
it("with every project gone a stored one names nothing and links nowhere", async () => {
  await run({ log: [{ title: "Merged", at: END - H }] });
  await sendDigests(db, END);
  await deliver();
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, f.ids.rina));
  await db.insert(spaceMembers).values({ spaceId: f.otherSpaceId, userId: f.ids.rina, role: "aidlc_member" });
  expect(await inbox("rina")).toMatchObject([{ body: "Nothing in it is open to you any more.", href: null }]);
});

it("the organisation's lift is told in every project, not to who lifted it", async () => {
  await kill(true);
  await kill(false);
  expect(await sendDigests(db)).toBe(7);
  expect(await people()).toEqual(["dimas", "eko", "mira", "obi", "owen", "reza", "rina"]);
  expect(await of("mira")).toMatchObject([{ body: "Other app: AI turned on again.", href: "/aidlc/requests" }]);
});
it("AI turned on again is said only while it is on, by both switches, when it is made and when it goes out", async () => {
  const stop = (on: boolean) => call("POST", `${f.base}/project/kill`, { token: f.token.owen, body: { on, reason: "Stop." } });
  await stop(true); await stop(false); await kill(true);
  expect(await sendDigests(db)).toBe(0);
  await kill(false);
  expect(await sendDigests(db)).toBeGreaterThan(0);
  await stop(true);
  await deliver();
  // Only the other project's Product Owner: there it is on.
  expect((await db.select().from(notificationItems)).map((x) => x.recipientId)).toEqual([f.ids.mira]);
});

it("a project that can't be read, or a person whose summary fails, keeps nobody else from theirs", async () => {
  await run({ log: [{ title: "Merged", at: END - H }] });
  const bad = await run({ project: other, log: [{ title: "Merged", at: END - H }] });
  const [row] = await db.select().from(aidlcRuns).where(eq(aidlcRuns.id, bad));
  await db.update(aidlcRuns).set({ record: {} }).where(eq(aidlcRuns.id, bad));
  const was = def.audience;
  def.audience = async (...a) => { const ids = await was(...a); if (ids.includes(f.ids.rina)) throw new Error("broken"); return ids; };
  try { expect(await sendDigests(db, END).catch((e: Error) => e.message)).toContain("2 summaries were sent"); } finally { def.audience = was; }
  expect(await people()).toEqual(["ana", "owen"]);
  // The job runs again: only who has none yet, and what failed is not lost.
  await db.update(aidlcRuns).set({ record: row!.record }).where(eq(aidlcRuns.id, bad));
  expect(await sendDigests(db, END)).toBe(2);
  expect(await people()).toEqual(["ana", "mira", "owen", "rina"]);
  expect(await sendDigests(db, END + DAY)).toBe(1);
  expect((await of("ana")).map((x) => x.body)).toEqual(["Tasks app: 1 request added to the app.", "Other app: 1 request added to the app."]);
});

it("more than five projects: five are named and the others counted; one that doesn't fit is in the next, none lost", async () => {
  const ids = Array.from({ length: 90 }, (_, i) => ({ id: Bun.randomUUIDv7(), spaceId: Bun.randomUUIDv7(), name: `App ${String(i).padStart(3, "0")}` }));
  await db.insert(spaces).values(ids.map((x, i) => ({ id: x.spaceId, name: x.name, code: `DG${i}` })));
  await db.insert(aidlcProjects).values(ids.map((x) => ({ ...x, repoPath: `digest/${x.name}` })));
  await Promise.all(ids.map(async (x, i) => {
    const out = requestRecord({ id: 1, title: "Add", text: "Show.", requester: f.ids.rina, at: END - 2 * DAY });
    const rec = out.record as RunRecord;
    const next = recordWith(rec, { ...rec.run, applying: null, stage: "merged", log: [...rec.run.log, { actor: "Orchestrator", title: "Merged", text: "", at: END - DAY + i }] });
    await new PgRunStore({ spaceId: x.spaceId, projectId: x.id, source: "live" }).create(next.record, [...out.events, ...next.events]);
  }));
  const counts: number[] = [];
  for (let day = 0; day < 3; day++) await sendDigests(db, END + day * DAY);
  for (const { body } of await of("ana")) {
    expect(body.match(/1 request added/g)).toHaveLength(5);
    counts.push(5 + Number(/And news in (\d+) more projects/.exec(body)![1]));
  }
  expect(counts.length).toBeGreaterThan(1);
  // The five it names are gone, the others are not: what is left is still said.
  const e = (await digests()).find((x) => x.subjectId === f.ids.ana)!, p = Digest.parse(eventSubject(def, e).payload);
  const narrow = await db.transaction((tx) => def.personal!(tx, { user: { id: f.ids.ana, roles: ["Admin"] }, perms: new Set() } as never));
  const left = narrow({ ...p, projects: p.projects.map((x) => ({ ...x, spaceId: Bun.randomUUIDv7() })) });
  expect(def.render({ id: f.ids.ana, spaceId: null, payload: left }).body).toBe(`News in ${p.rest.length} ${p.rest.length === 1 ? "project" : "projects"}.`);
  expect(counts.reduce((a, b) => a + b, 0)).toBe(90);
}, 150_000);

it("the first summary holds only what happened after the installation's first look, and never a simulated run", async () => {
  await db.delete(events);
  await firstTime(db, NOTICES_FROM, new Date(END - 2 * H));
  await run({ log: [{ title: "Merged", at: END - 3 * H }] });
  await run({ number: 2, source: "simulation", log: [{ title: "Merged", at: END - H }] });
  expect(await sendDigests(db, END)).toBe(0);
  await append(1, [{ title: "Live", at: END - H }]);
  await sendDigests(db, END);
  expect((await of("rina")).map((x) => x.body)).toEqual(["Tasks app: 1 request released."]);
});

it("a worker that stops halfway sends no half summary; the job's retry sends the rest", async () => {
  await join("owen");
  await run({ log: [{ title: "Merged", at: END - H }] });
  await run({ project: other, log: [{ title: "Live", at: END - H }] });
  let n = 0;
  expect(await sendDigests(db, END, () => ++n > 1).catch((e: Error) => e.message)).toContain("stopping");
  expect(await digests()).toHaveLength(0);
  n = 0;
  expect(await sendDigests(db, END, () => ++n > 3).catch((e: Error) => e.message)).toContain("stopping");
  expect(await digests()).toHaveLength(1);
  await sendDigests(db, END);
  expect(await people()).toEqual(["ana", "mira", "owen", "rina"]);
  expect((await of("owen"))[0]!.body).toBe("Other app: 1 request released. Tasks app: 1 request added to the app.");
});

it("L2: a stored summary that can't be read stops nobody's, and what was reported by then is not said again", async () => {
  await run({ log: [{ title: "Merged", at: END - H }] });
  expect(await sendDigests(db, END)).toBe(3);
  const [bad] = (await digests()).filter((e) => e.subjectId === f.ids.rina);
  await db.update(events).set({ payloadEnc: "v2:not-a-value", createdAt: new Date(END) }).where(eq(events.id, bad!.id));
  await append(1, [{ title: "Live", at: END + H }]);
  expect(await sendDigests(db, END + DAY)).toBe(3);
  const next = (await digests()).filter((e) => e.id !== bad!.id && e.subjectId === f.ids.rina).map(text);
  expect(next.map((x) => x.body)).toEqual(["Tasks app: 1 request released."]);
  await db.delete(events).where(eq(events.subjectId, f.ids.owen));
  expect(await sendDigests(db, END + 2 * DAY)).toBe(1);
});
