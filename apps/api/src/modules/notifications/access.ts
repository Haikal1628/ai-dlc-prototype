import { and, eq, sql } from "drizzle-orm";
import type { InTx } from "../../kernel/db";
import { appPermissions, permsOf, rolesOf } from "../auth";
import { memberships } from "../spaces";
import { users } from "../users";
import type { NotificationDefinition, NotificationSubject } from "./registry";

/**
 * The person as they may receive this event now, or null: an active account, in the event's space (or where the type says
 * it reaches them, `spaces`), allowed by its `visible` and `eligible`, with the event as they may see it (`personal`). Fanout and email both ask it, each at its own time.
 */
export async function recipientNow(tx: InTx, def: NotificationDefinition, eventId: string, subject: NotificationSubject, userId: string) {
  const [user] = await tx.select({ id: users.id, name: users.name, email: users.email, roles: rolesOf(users.id), perms: permsOf(users.id) }).from(users).where(and(eq(users.id, userId), eq(users.isActive, true)));
  if (!user) return null;
  const { spaceId } = subject;
  if (spaceId && !(await memberships(tx, user)).has(spaceId) && !(await def.spaces?.(tx, user))?.includes(spaceId)) return null;
  const who = { user: { id: user.id, roles: user.roles }, perms: appPermissions(user.perms) };
  const [allowed] = await tx.select({ ok: def.visible(who, sql`${subject.id}::uuid`, sql`${spaceId}::uuid`, sql`${eventId}::uuid`) }).from(users).where(eq(users.id, user.id));
  if (!allowed?.ok || (def.eligible && !(await def.eligible(tx, who, subject)))) return null;
  const payload = def.personal ? (await def.personal(tx, who))(subject.payload) : subject.payload;
  return payload === null ? null : { user, subject: { ...subject, payload } };
}
