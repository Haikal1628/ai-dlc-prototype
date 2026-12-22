import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { mailConfig } from "../../kernel/config";
import { decryptSecret } from "../../kernel/crypto";
import type { InTx, Tx } from "../../kernel/db";
import { enqueue, QUEUES } from "../../kernel/jobs";
import { type Mail, submitMail } from "../../kernel/mailer";
import { withSpace } from "../spaces";
import { recipientNow } from "./access";
import { notificationAad } from "./publish";
import { notificationDefinition } from "./registry";
import { nextAllowedAt, retryAt, smtpFailure } from "./rules";
import { notificationAttempts as attempts, notificationDeliveries as deliveries, notificationEvents as events } from "./schema";
import { notificationPreference } from "./service";

const Job = z.object({ deliveryId: z.uuid(), spaceId: z.uuid().nullable() });
type Job = z.infer<typeof Job>;
/** Longer than the mailer's own timeouts together (10 s a step): past it, the worker that was sending is gone. */
const LEASE_MS = 90_000;

/** The email of one inbox item, written with it (fanout); whether it goes out is decided when it is sent. */
export async function queueEmail(tx: InTx, eventId: string, recipientId: string, spaceId: string | null): Promise<void> {
  const id = Bun.randomUUIDv7();
  const made = await tx.insert(deliveries).values({ id, eventId, recipientId, spaceId }).onConflictDoNothing().returning({ id: deliveries.id });
  if (made.length) await enqueue(QUEUES.notificationEmail, { deliveryId: id, spaceId } satisfies Job, { key: id, tx });
}

/**
 * Sends one email: a plain sentence and a link into the app, nothing to decide from the mail. Claimed under a lease in one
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
    if (!event || !def?.email || event.expiresAt <= now()) { await end("expired", "expired"); return null; }
    const pref = await notificationPreference(d.recipientId, tx);
    if (!pref.email) { await end("suppressed", "preference"); return null; }
    const allowed = nextAllowedAt(pref, now());
    if (allowed > now()) {
      await tx.update(deliveries).set({ nextAttemptAt: allowed }).where(eq(deliveries.id, d.id));
      await again(tx, allowed);
      return null;
    }
    const subject = { id: event.subjectId, spaceId: event.spaceId, payload: def.schema.parse(JSON.parse(decryptSecret(event.payloadEnc, notificationAad(event.id)))) };
    const user = await recipientNow(tx, def, event.id, subject, d.recipientId);
    if (!user) { await end("suppressed", "not_eligible"); return null; }
    const { title, body, href } = def.render(subject), fence = crypto.randomUUID(), number = d.attempts + 1;
    await tx.update(deliveries).set({ status: "sending", attempts: number, fence, leaseUntil: new Date(now().getTime() + LEASE_MS) }).where(eq(deliveries.id, d.id));
    const text = `${body}\n\n${href ? `Open it in the app: ${new URL(href, APP_URL).href}\n` : ""}`;
    return { fence, number, mail: { to: user.email, subject: title, text } };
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
