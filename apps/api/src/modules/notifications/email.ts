import { and, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { mailConfig } from "../../kernel/config";
import type { InTx, Tx } from "../../kernel/db";
import { enqueue, QUEUES } from "../../kernel/jobs";
import { hello, writeLetter } from "../../kernel/letter";
import { type Mail, submitMail } from "../../kernel/mailer";
import { spaces, withSpace } from "../spaces";
import { recipientNow } from "./access";
import { eventSubject } from "./publish";
import { mailPayload, noticeLetter, notificationDefinition, renderNotice } from "./registry";
import { defuseLinks, nextAllowedAt, retryAt, smtpFailure } from "./rules";
import { notificationAttempts as attempts, notificationDeliveries as deliveries, notificationEvents as events } from "./schema";
import { notificationPreference } from "./service";

const Job = z.object({ deliveryId: z.uuid(), spaceId: z.uuid().nullable() });
type Job = z.infer<typeof Job>;
/** Longer than the mailer's own timeouts together (10 s a step): past it, the worker that was sending is gone. */
const LEASE_MS = 90_000;

/** An email that could not go out within this long says nothing useful any more: closed as not sent. */
export const TOO_OLD_MS = 24 * 3_600_000;
/** Why they got it and how to stop it. */
const NOTE = "You get this because you work on projects here. To turn emails off, open the bell in the app and choose Notification settings.";
/** Work due this long ago has lost its job: the sweep queues it again. */
const LOST_MS = 5 * 60_000;
const SWEEP_MAX = 500;

/** The email of one inbox item, written with it (fanout); whether it goes out is decided when it is sent. */
export async function queueEmail(tx: InTx, eventId: string, recipientId: string, spaceId: string | null): Promise<void> {
  const id = Bun.randomUUIDv7();
  const made = await tx.insert(deliveries).values({ id, eventId, recipientId, spaceId }).onConflictDoNothing().returning({ id: deliveries.id });
  if (made.length) await enqueue(QUEUES.notificationEmail, { deliveryId: id, spaceId } satisfies Job, { key: id, tx });
}

/**
 * Sends one email: a letter (`kernel/letter.ts`) with one link into the app, nothing to decide from the mail. Claimed under a lease in one
 * transaction, sent outside it, recorded in another, so a retried job never sends twice; when a worker died while sending,
 * nobody knows, and it is left at `unknown` rather than sent again. Their email preference, quiet hours and right to see it
 * are read at this moment.
 */
export async function sendEmail(on: Tx, input: unknown, now: () => Date = () => new Date(), send: (m: Mail) => Promise<void> = submitMail): Promise<void> {
  const job = Job.parse(input), scope = { spaceIds: job.spaceId ? [job.spaceId] : [], userId: null };
  const { APP_URL } = mailConfig();
  const again = (tx: InTx, startAfter: Date) => enqueue(QUEUES.notificationEmail, job, { key: job.deliveryId, startAfter, tx });
  const claimed = await withSpace(scope, async (tx) => {
    const [d] = await tx.select().from(deliveries).where(eq(deliveries.id, job.deliveryId)).for("update");
    if (!d) return null;
    const end = (status: "unknown" | "expired" | "suppressed", code: string) => tx.update(deliveries).set({ status, code, fence: null, leaseUntil: null }).where(eq(deliveries.id, d.id));
    if (d.status === "sending") {
      if (d.leaseUntil && d.leaseUntil > now()) await again(tx, d.leaseUntil);
      else await end("unknown", "worker_lost");
      return null;
    }
    if (d.status !== "pending" && d.status !== "retry_wait") return null;
    const [event] = await tx.select().from(events).where(eq(events.id, d.eventId));
    const def = event && notificationDefinition(event.type, event.schemaVersion);
    if (d.createdAt.getTime() + TOO_OLD_MS <= now().getTime()) { await end("expired", "too_old"); return null; }
    if (!event || !def?.email || event.expiresAt <= now()) { await end("expired", "expired"); return null; }
    const pref = await notificationPreference(d.recipientId, tx);
    if (!pref.email) { await end("suppressed", "preference"); return null; }
    const allowed = nextAllowedAt(pref, now());
    if (allowed > now()) {
      await tx.update(deliveries).set({ nextAttemptAt: allowed }).where(eq(deliveries.id, d.id));
      await again(tx, allowed);
      return null;
    }
    const to = await recipientNow(tx, def, event.id, eventSubject(def, event), d.recipientId);
    if (!to) { await end("suppressed", "not_eligible"); return null; }
    const payload = mailPayload(def, to.subject.payload);
    if (payload === null) { await end("suppressed", "no_email"); return null; }
    const told = { ...to.subject, payload }, { href } = renderNotice(def, told), { subject, button, ...letter } = noticeLetter(def, told), fence = crypto.randomUUID(), number = d.attempts + 1;
    await tx.update(deliveries).set({ status: "sending", attempts: number, fence, leaseUntil: new Date(now().getTime() + LEASE_MS) }).where(eq(deliveries.id, d.id));
    const words = writeLetter(hello(defuseLinks(to.user.name)), { ...letter, ...(href ? { button: { label: button, url: new URL(href, APP_URL).href } } : {}), note: NOTE });
    return { fence, number, mail: { to: to.user.email, subject, ...words } };
  }, on);
  if (!claimed) return;
  let outcome: "accepted" | "retry" | "unknown" | "failed" = "accepted", code: string | null = null;
  try {
    await send(claimed.mail);
  } catch (e) {
    outcome = smtpFailure(e);
    const x = e as { code?: unknown; responseCode?: unknown } | null;
    code = String(x?.responseCode ?? x?.code ?? "error").slice(0, 40);
  }
  await withSpace(scope, async (tx) => {
    const next = outcome === "retry" ? retryAt(claimed.number, now()) : null;
    const status = outcome === "retry" ? (next ? "retry_wait" : "failed") : outcome;
    const mine = await tx.update(deliveries).set({ status, code, fence: null, leaseUntil: null, ...(next ? { nextAttemptAt: next } : {}) })
      .where(and(eq(deliveries.id, job.deliveryId), eq(deliveries.fence, claimed.fence))).returning({ id: deliveries.id });
    if (!mine.length) return;
    await tx.insert(attempts).values({ id: Bun.randomUUIDv7(), deliveryId: job.deliveryId, spaceId: job.spaceId, number: claimed.number, outcome: status, code });
    if (next) await again(tx, next);
  }, on);
}

/**
 * What lost its job on the way (a crash, a queue that was down), every 5 minutes: events not fanned out and emails past
 * their time are queued again (an event however old: someone may have been added to it since), and an email older than a day is closed as not sent instead of going out late. A job too
 * many does nothing: the event's checkpoint and the delivery's claim decide.
 */
export async function sendMissed(on: Tx, mail = true, now = new Date(), max = SWEEP_MAX): Promise<void> {
  const ids = (await on.select({ id: spaces.id }).from(spaces)).map((x) => x.id);
  const ago = (ms: number) => new Date(now.getTime() - ms), waiting = inArray(deliveries.status, ["pending", "retry_wait"]);
  await withSpace({ spaceIds: ids, userId: null }, async (tx) => {
    await tx.update(deliveries).set({ status: "expired", code: "too_old" }).where(and(waiting, lt(deliveries.createdAt, ago(TOO_OLD_MS))));
    // The ones tried longest ago first: one that fails every time goes to the back.
    const due = mail ? await tx.select({ id: deliveries.id, spaceId: deliveries.spaceId }).from(deliveries)
      .where(or(and(waiting, lt(deliveries.nextAttemptAt, ago(LOST_MS))), and(eq(deliveries.status, "sending"), lt(deliveries.leaseUntil, now)))).orderBy(deliveries.nextAttemptAt).limit(max) : [];
    for (const d of due) {
      await tx.update(deliveries).set({ nextAttemptAt: now }).where(eq(deliveries.id, d.id));
      await enqueue(QUEUES.notificationEmail, { deliveryId: d.id, spaceId: d.spaceId } satisfies Job, { key: d.id, tx });
    }
    // An event doesn't say when it was last tried: a random share each time, so ones that always fail don't keep the others out.
    const lost = await tx.select({ id: events.id, spaceId: events.spaceId }).from(events)
      .where(and(eq(events.status, "pending"), lt(events.createdAt, ago(LOST_MS)), gt(events.expiresAt, now))).orderBy(sql`random()`).limit(max);
    for (const e of lost) await enqueue(QUEUES.notificationFanout, { eventId: e.id, spaceId: e.spaceId }, { key: e.id, tx });
  }, on);
}
