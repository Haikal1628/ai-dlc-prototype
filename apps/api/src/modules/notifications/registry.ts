import { and, eq, exists, isNull, or, type SQL, type SQLWrapper, sql } from "drizzle-orm";
import type { z } from "zod";
import type { NotificationCategory } from "@starterkit/shared/notifications";
import { isSuperadmin, type PermissionName } from "@starterkit/shared/permissions";
import { db, type InTx, type Tx } from "../../kernel/db";
import { one } from "../../kernel/pagination";
import type { Ctx } from "../auth";
import { spaceMembers } from "../spaces";
import { notificationEvents } from "./schema";

export type NotificationPrincipal = { user: { id: string; roles: readonly string[] }; perms: ReadonlySet<PermissionName> };
export type NotificationSubject = { id: string; spaceId: string | null; payload: unknown };
export type NotificationDefinition = {
  type: string; version: number; module: string; category: NotificationCategory; schema: z.ZodType;
  email: boolean;
  audience: (tx: InTx, ctx: Ctx | null, event: NotificationSubject) => Promise<string[]>;
  visible: (who: NotificationPrincipal, subjectId: SQLWrapper, spaceId: SQLWrapper, eventId: SQLWrapper) => SQL;
  /** Spaces where this type reaches the person without a membership there (an app-wide role); none by default. */
  spaces?: (tx: Tx, user: { id: string; roles: readonly string[] }) => Promise<string[]>;
  eligible?: (tx: InTx, who: NotificationPrincipal, event: NotificationSubject) => Promise<boolean>;
  render: (event: NotificationSubject) => { title: string; body: string; href: string | null };
};
const definitions = new Map<string, NotificationDefinition>();
const key = (type: string, version: number) => `${type}@${version}`;
/** Explicit composition in the API, seed and worker. Re-registering the same definition is idempotent. */
export function registerNotifications(defs: readonly NotificationDefinition[]): void {
  for (const def of defs) {
    const k = key(def.type, def.version), existing = definitions.get(k);
    if (!/^[a-z][a-z0-9_.]+$/.test(def.type) || !Number.isSafeInteger(def.version) || def.version < 1) throw new Error("Invalid notification definition");
    if (existing && existing !== def) throw new Error(`Duplicate notification definition ${k}`);
    definitions.set(k, def);
  }
}
export const notificationDefinition = (type: string, version = 1) => definitions.get(key(type, version));
/** Every space some type reaches this person in beyond their memberships, for the inbox's scope. */
export async function reachedSpaces(tx: Tx, user: { id: string; roles: readonly string[] }): Promise<string[]> {
  const asked = new Set([...definitions.values()].flatMap((d) => (d.spaces ? [d.spaces] : [])));
  return [...new Set((await Promise.all([...asked].map((f) => f(tx, user)))).flat())];
}
/** The same SQL predicate protects counts, lists, item changes, and worker delivery. Unknown types fail closed. */
export function visibleNotification(who: NotificationPrincipal, columns: { eventId: SQLWrapper; type: SQLWrapper; subjectId: SQLWrapper; spaceId: SQLWrapper }): SQL {
  // The scope may be wider than the memberships (`reachedSpaces`): a type that did not ask for that stays inside them.
  const member = isSuperadmin(who.user.roles) ? undefined : or(isNull(columns.spaceId), exists(db.select(one).from(spaceMembers).where(and(eq(spaceMembers.spaceId, columns.spaceId), eq(spaceMembers.userId, who.user.id)))));
  return or(...[...definitions.values()].map((d) => and(eq(columns.type, d.type), d.spaces ? undefined : member, exists(db.select({ id: notificationEvents.id }).from(notificationEvents).where(and(eq(notificationEvents.id, columns.eventId), eq(notificationEvents.schemaVersion, d.version)))), d.visible(who, columns.subjectId, columns.spaceId, columns.eventId)))) ?? sql`false`;
}
