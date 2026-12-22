// The email of an inbox item (`email.ts`): sent once, whatever the job does; retried only when the server surely did not take
// it; the person's own settings read when it goes out.
import { beforeEach, expect, it } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { resetData } from "../../../../../test/helpers/app";
import { db } from "../../../../kernel/db";
import type { Mail } from "../../../../kernel/mailer";
import { users } from "../../../users";
import { sendEmail } from "../../email";
import { notify } from "../../publish";
import { registerNotifications } from "../../registry";
import { notificationAttempts, notificationDeliveries as deliveries, notificationPreferences } from "../../schema";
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
const row = async () => (await db.select().from(deliveries))[0]!;

it("two workers and a retry send one email", async () => {
  await Promise.all([sendEmail(db, job, undefined, ok), sendEmail(db, job, undefined, ok)]);
  await sendEmail(db, job, undefined, ok);
  expect(mails).toHaveLength(1);
  expect(mails[0]).toMatchObject({ subject: "Something waits" });
  expect(mails[0]!.text).toMatch(/^One plain sentence\.\n\nOpen it in the app: https?:\/\/\S+\/aidlc\n$/);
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
  await db.insert(notificationPreferences).values({ userId, quietStart: "21:00", quietEnd: "07:00" });
  const night = new Date("2026-12-23T16:00:00Z"); // 23:00 in Jakarta
  await sendEmail(db, job, () => night, ok);
  expect(mails).toHaveLength(0);
  expect(await row()).toMatchObject({ status: "pending", nextAttemptAt: new Date("2026-12-24T00:00:00Z") });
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
