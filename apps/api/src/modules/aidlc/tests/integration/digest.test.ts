// F-A12, owner's decision of 23 Dec 2026: what did not block anyone comes in one summary a day at 08:00 Asia/Jakarta, per
// person, from the runs' own events; nothing new, no summary; two workers send one.
import { beforeEach, expect, it, setDefaultTimeout } from "bun:test";
import { and, asc, eq } from "drizzle-orm";
import { recordWith, requestRecord, type RunRecord } from "@starterkit/shared/aidlc/store";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { call } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import { decryptSecret } from "../../../../kernel/crypto";
import { boss, JOB_TZ } from "../../../../kernel/jobs";
import { activity } from "../../../audit";
import { fanoutNotification, notificationEvents as events, notificationItems, registerNotifications } from "../../../notifications";
import { spaceMembers } from "../../../spaces";
import { DIGEST_CRON, digestEnd, sendDigests } from "../../digest";
import { aidlcNotifications } from "../../notifications";
import { aidlcProjects, aidlcRuns } from "../../schema";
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
  tasks = Bun.randomUUIDv7(); other = Bun.randomUUIDv7();
  await db.insert(aidlcProjects).values([{ id: tasks, spaceId: f.spaceId, name: "Tasks app", repoPath: "digest/a" }, { id: other, spaceId: f.otherSpaceId, name: "Other app", repoPath: "digest/b" }]);
  await db.insert(spaceMembers).values({ spaceId: f.otherSpaceId, userId: f.ids.mira, role: "aidlc_owner" });
});
async function run(o: { by?: Person; number?: number; project?: string; source?: "simulation" | "recorded"; log: { title: string; at: number; person?: Person }[]; stage?: RunState["stage"] }) {
  const projectId = o.project ?? tasks, number = o.number ?? 1;
  const store = new PgRunStore({ spaceId: projectId === tasks ? f.spaceId : f.otherSpaceId, projectId, source: o.source ?? "simulation" });
  const out = requestRecord({ id: number, title: "Add a due date", text: "Show it.", requester: f.ids[o.by ?? "rina"], at: o.log[0]!.at - H });
  const rec = out.record as RunRecord;
  const next = recordWith(rec, { ...rec.run, applying: null, stage: o.stage ?? "merged", log: [...rec.run.log, ...o.log.map((l) => ({ actor: l.person ? "Owner" as const : "Orchestrator" as const, ...(l.person ? { person: f.ids[l.person] } : {}), title: l.title, text: "", at: l.at }))] });
  await store.create(next.record, [...out.events, ...next.events]);
  return (await db.select({ id: aidlcRuns.id }).from(aidlcRuns).where(and(eq(aidlcRuns.projectId, projectId), eq(aidlcRuns.number, number))))[0]!.id;
}
const digests = async () => (await db.select().from(events).where(eq(events.type, "aidlc.daily_digest")).orderBy(asc(events.id)));
const def = aidlcNotifications.find((d) => d.type === "aidlc.daily_digest")!;
const text = (e: typeof events.$inferSelect) => def.render({ id: e.subjectId, spaceId: null, payload: JSON.parse(decryptSecret(e.payloadEnc, `notification:${e.id}:payload`)) });
const people = async () => (await digests()).map((e) => (Object.keys(f.ids) as Person[]).find((p) => f.ids[p] === e.subjectId)).sort();
const of = async (p: Person) => (await digests()).filter((e) => e.subjectId === f.ids[p]).map(text);

it("runs at 08:00 in Jakarta, and its window ends there however late it runs", async () => {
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

it("nothing new, nothing sent: waits, steps going well, a recorded run and news after 08:00 are not in it", async () => {
  await run({ stage: "g1", log: [{ title: "Waiting for G1", at: END - H }, { title: "CI green", at: END - H }] });
  await run({ number: 2, source: "recorded", log: [{ title: "Merged", at: END - H }] });
  await run({ number: 3, log: [{ title: "Merged", at: END + 1 }] });
  expect(await sendDigests(db, END)).toBe(0);
  expect(await digests()).toHaveLength(0);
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

it("someone who left the project before it was delivered gets nothing", async () => {
  await run({ log: [{ title: "Merged", at: END - H }] });
  await sendDigests(db, END);
  await db.delete(spaceMembers).where(eq(spaceMembers.userId, f.ids.rina));
  for (const e of await digests()) await fanoutNotification(db, { eventId: e.id, spaceId: null });
  expect((await db.select().from(notificationItems)).map((x) => x.recipientId).sort()).toEqual([f.ids.ana, f.ids.owen].sort());
});
