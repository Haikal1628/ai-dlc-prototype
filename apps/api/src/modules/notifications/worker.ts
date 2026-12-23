import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../../kernel/db";
import { type JobHandler, QUEUES } from "../../kernel/jobs";
import { withSpace } from "../spaces";
import { recipientNow } from "./access";
import { queueEmail, reconcile, sendEmail, TOO_OLD_MS } from "./email";
import { eventSubject } from "./publish";
import { inboxChanged } from "./realtime";
import { mailPayload, notificationDefinition, renderNotice } from "./registry";
import { notificationEvents as events, notificationInboxState as states, notificationItems as items } from "./schema";

const Job = z.object({ eventId: z.uuid(), spaceId: z.uuid().nullable() });
/** A batch and its checkpoint commit together. Retries and concurrent workers cannot duplicate inbox items. */
export async function fanoutNotification(on: Tx, input: unknown): Promise<void> {
  const job = Job.parse(input);
  let more = true;
  while (more) more = await withSpace({ spaceIds: job.spaceId ? [job.spaceId] : [], userId: null }, async tx => {
    const [event] = await tx.select().from(events).where(eq(events.id, job.eventId)).for("update");
    if (!event || event.status !== "pending") return false;
    const def = notificationDefinition(event.type, event.schemaVersion);
    if (!def || event.spaceId !== job.spaceId) {
      await tx.update(events).set({ status: "quarantined" }).where(eq(events.id, event.id));
      return false;
    }
    if (event.expiresAt <= new Date()) {
      await tx.update(events).set({ status: "complete" }).where(eq(events.id, event.id));
      return false;
    }
    const subject = eventSubject(def, event);
    const audience = event.recipientIds.slice(event.processed, event.processed + 100);
    for (const id of [...audience].sort()) {
      const to = await recipientNow(tx, def, event.id, subject, id);
      if (!to) continue;
      const { user } = to, rendered = renderNotice(def, to.subject);
      await tx.insert(states).values({ userId: user.id }).onConflictDoNothing();
      const [state] = await tx.update(states).set({ lastSeq: sql`${states.lastSeq} + 1` }).where(eq(states.userId, user.id)).returning();
      const added = await tx.insert(items).values({ id: Bun.randomUUIDv7(), eventId: event.id, recipientId: user.id, spaceId: event.spaceId,
        type: event.type, module: def.module, subjectId: event.subjectId, category: def.category, ...rendered,
        inboxSeq: state!.lastSeq, expiresAt: event.expiresAt }).onConflictDoNothing().returning({ id: items.id });
      if (added.length) await inboxChanged(tx, user.id);
      // An event found again after a day (`reconcile`) still reaches the inbox, not a mailbox.
      if (added.length && event.createdAt.getTime() + TOO_OLD_MS > Date.now() && mailPayload(def, to.subject.payload) !== null) await queueEmail(tx, event.id, user.id, event.spaceId);
    }
    const processed = event.processed + audience.length;
    const pending = processed < event.recipientIds.length;
    await tx.update(events).set({ processed, status: pending ? "pending" : "complete" }).where(eq(events.id, event.id));
    return pending;
  }, on);
}
/** `mail` false (the worker has no mail settings): emails wait in their queue, and past a day are closed as not sent. */
export const notificationHandlers = (on: Tx, mail = true): Partial<Record<typeof QUEUES.notificationFanout | typeof QUEUES.notificationEmail | typeof QUEUES.notificationReconcile, JobHandler>> => ({
  [QUEUES.notificationFanout]: async job => { await fanoutNotification(on, job.data); },
  ...(mail && { [QUEUES.notificationEmail]: async (job: { data: unknown }) => { await sendEmail(on, job.data); } }),
  [QUEUES.notificationReconcile]: async () => { await reconcile(on, mail); },
});
