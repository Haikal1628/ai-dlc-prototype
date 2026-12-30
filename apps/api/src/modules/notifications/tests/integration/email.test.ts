// The email of an inbox item (`email.ts`): sent once, whatever the job does; retried only when the server surely did not take
// it; the person's own settings read when it goes out.
import { beforeEach, expect, it } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { resetData } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import type { Mail } from "../../../../kernel/mailer";
import { users } from "../../../users";
import { boss, QUEUES } from "../../../../kernel/jobs";
import { sendMissed, sendEmail } from "../../email";
import { notify } from "../../publish";
import { registerNotifications } from "../../registry";
import { notificationAttempts, notificationDeliveries as deliveries, notificationEvents as events, notificationItems, notificationPreferences } from "../../schema";
import { fanoutNotification } from "../../worker";

let userId: string, job: { deliveryId: string; spaceId: null };
let mails: Mail[];
const ok = async (m: Mail) => { mails.push(m); };
registerNotifications([{ type: "test.mailed", version: 1, module: "test", category: "activity", email: true, schema: z.object({ to: z.uuid() }),
  audience: async (_tx, _ctx, e) => [(e.payload as { to: string }).to], visible: () => sql`true`, render: () => ({ title: "Something waits", body: "One plain sentence.", href: "/aidlc" }) }]);
beforeEach(async () => {
  await resetData();
  mails = [];
  userId = (await db.select({ id: users.id }).from(users).where(eq(users.username, "viewer")))[0]!.id;
  const e = await db.transaction((tx) => notify(tx, null, { type: "test.mailed", eventKey: "one", subjectId: userId, payload: { to: userId } }));
  await fanoutNotification(db, { eventId: e.id, spaceId: null });
  await fanoutNotification(db, { eventId: e.id, spaceId: null });
  const [d, ...rest] = await db.select().from(deliveries);
  expect(rest).toHaveLength(0);
  job = { deliveryId: d!.id, spaceId: null };
});
/** Its jobs in the queue, oldest first. */
const jobs = async () => (await boss()).findJobs(QUEUES.notificationEmail, { key: job.deliveryId });
const row = async () => (await db.select().from(deliveries))[0]!;

it("two workers and a retry send one email", async () => {
  await Promise.all([sendEmail(db, job, undefined, ok), sendEmail(db, job, undefined, ok)]);
  await sendEmail(db, job, undefined, ok);
  expect(mails).toHaveLength(1);
  expect(mails[0]).toMatchObject({ subject: "Something waits" });
  expect(mails[0]!.text).toMatch(/^Hi \S+,\n\nSomething waits\.\n\nOne plain sentence\.\n\nOpen it in the app: https?:\/\/\S+\/aidlc\n\nYou get this because /);
  // One link, the app's own, and every picture it names is with it.
  expect([...mails[0]!.html!.matchAll(/href="([^"]+)"/g)].map((x) => x[1])).toEqual([expect.stringMatching(/\/aidlc$/)]);
  expect([...mails[0]!.html!.matchAll(/src="cid:([^"]+)"/g)].map((x) => x[1])).toEqual(mails[0]!.images!.map((x) => x.cid));
  expect(await row()).toMatchObject({ status: "accepted", attempts: 1, fence: null });
});

it("a refusal before the message was taken is tried again; one after it is left as unknown, never sent twice", async () => {
  await sendEmail(db, job, undefined, async () => { throw Object.assign(new Error("secret text"), { code: "ECONNECTION", command: "CONN" }); });
  expect(await row()).toMatchObject({ status: "retry_wait", attempts: 1, code: "ECONNECTION" });
  await sendEmail(db, job, undefined, async () => { throw Object.assign(new Error("lost"), { code: "ETIMEDOUT", command: "DATA" }); });
  expect(await row()).toMatchObject({ status: "unknown", attempts: 2 });
  await sendEmail(db, job, undefined, ok);
  expect(mails).toHaveLength(0);
  expect((await db.select().from(notificationAttempts)).map((a) => a.outcome).sort()).toEqual(["retry_wait", "unknown"]);
});

it("a worker that died while sending: not sent again", async () => {
  await db.update(deliveries).set({ status: "sending", fence: crypto.randomUUID(), leaseUntil: new Date(Date.now() + 60_000) });
  await sendEmail(db, job, undefined, ok);
  expect((await row()).status).toBe("sending");
  await db.update(deliveries).set({ leaseUntil: new Date(Date.now() - 1) });
  await sendEmail(db, job, undefined, ok);
  expect(await row()).toMatchObject({ status: "unknown", code: "worker_lost" });
  expect(mails).toHaveLength(0);
});

it("email off or an account no longer active: none; quiet hours: it waits for their end", async () => {
  await db.update(deliveries).set({ createdAt: new Date("2026-12-23T15:59:00Z") });
  await db.insert(notificationPreferences).values({ userId, quietStart: "21:00", quietEnd: "07:00" });
  const night = new Date("2026-12-23T16:00:00Z"); // 23:00 in Jakarta
  await sendEmail(db, job, () => night, ok);
  expect(mails).toHaveLength(0);
  expect(await row()).toMatchObject({ status: "pending", nextAttemptAt: new Date("2026-12-24T00:00:00Z") });
  const waiting = await jobs();
  expect(waiting).toHaveLength(2);
  expect(waiting.map((x) => new Date(x.startAfter).toISOString())).toContain("2026-12-24T00:00:00.000Z");
  await db.update(notificationPreferences).set({ email: false });
  await sendEmail(db, job, () => new Date("2026-12-24T00:00:00Z"), ok);
  expect(await row()).toMatchObject({ status: "suppressed", code: "preference" });
  await db.update(notificationPreferences).set({ email: true });
  await db.update(deliveries).set({ status: "pending" });
  await db.update(users).set({ isActive: false }).where(eq(users.id, userId));
  await sendEmail(db, job, () => new Date("2026-12-24T00:00:00Z"), ok);
  expect(await row()).toMatchObject({ status: "suppressed", code: "not_eligible" });
  expect(mails).toHaveLength(0);
});

it("the item queues its email, once", async () => {
  expect((await jobs()).map((x) => [x.data, x.state])).toEqual([[job, "created"]]);
});

it("an email whose job was lost is queued again; one older than a day is closed as not sent, by the sweep or the job", async () => {
  await (await boss()).deleteAllJobs(QUEUES.notificationEmail);
  await sendMissed(db);
  expect(await jobs()).toHaveLength(0); // due a moment ago: its job may still be coming
  await db.update(deliveries).set({ nextAttemptAt: new Date(Date.now() - 6 * 60_000) });
  await sendMissed(db, false);
  expect(await jobs()).toHaveLength(0); // no mail settings: nothing to queue it for
  await sendMissed(db);
  await sendMissed(db);
  expect(await jobs()).toHaveLength(1);
  const old = new Date(Date.now() - 25 * 3_600_000);
  await db.update(deliveries).set({ createdAt: old });
  await sendEmail(db, job, undefined, ok);
  expect(await row()).toMatchObject({ status: "expired", code: "too_old" });
  await db.update(deliveries).set({ status: "pending", code: null });
  await sendMissed(db, false);
  expect(await row()).toMatchObject({ status: "expired", code: "too_old" });
  expect(mails).toHaveLength(0);
});

it("a notification whose fanout job was lost is queued again", async () => {
  await (await boss()).deleteAllJobs(QUEUES.notificationFanout);
  await db.update(events).set({ status: "pending", createdAt: new Date(Date.now() - 6 * 60_000) });
  await sendMissed(db);
  expect(await (await boss()).findJobs(QUEUES.notificationFanout, { key: (await row()).eventId })).toHaveLength(1);
});

it("a lost fanout is found however old its event is; past a day it reaches the inbox, not a mailbox", async () => {
  await (await boss()).deleteAllJobs(QUEUES.notificationFanout);
  await db.delete(deliveries);
  await db.delete(notificationItems);
  await db.update(events).set({ status: "pending", processed: 0, createdAt: new Date(Date.now() - 48 * 3_600_000) });
  await sendMissed(db);
  const [e] = await db.select().from(events);
  expect(await (await boss()).findJobs(QUEUES.notificationFanout, { key: e!.id })).toHaveLength(1);
  await fanoutNotification(db, { eventId: e!.id, spaceId: e!.spaceId });
  expect(await db.select().from(notificationItems)).toHaveLength(1);
  expect(await db.select().from(deliveries)).toHaveLength(0);
});

it("L4: emails and events that fail every time keep no other from being queued again", async () => {
  const [e] = await db.select().from(events), [d] = await db.select().from(deliveries), long = new Date(Date.now() - 3_600_000);
  await db.delete(deliveries);
  const more = Array.from({ length: 5 }, () => Bun.randomUUIDv7());
  await db.insert(events).values(more.map((id) => ({ ...e!, id, eventKey: id, status: "pending", createdAt: long })));
  await db.insert(deliveries).values(more.map((eventId) => ({ ...d!, id: eventId, eventId, status: "pending", nextAttemptAt: long })));
  const queued = async (queue: "notification_email" | "notification_fanout") => { const q = await boss(); return Promise.all(more.map(async (key) => (await q.findJobs(queue, { key })).length)); };
  for (let i = 0; i < 40; i++) await sendMissed(db, true, new Date(Date.now() + i * 600_000), 2);
  expect((await queued("notification_email")).every(Boolean)).toBe(true);
  expect((await queued("notification_fanout")).every(Boolean)).toBe(true);
});
