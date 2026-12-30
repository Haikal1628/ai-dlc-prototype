import { and, eq, exists, isNull, or, type SQL, type SQLWrapper, sql } from "drizzle-orm";
import type { z } from "zod";
import type { NotificationCategory } from "@starterkit/shared/notifications";
import { isSuperadmin, type PermissionName } from "@starterkit/shared/permissions";
import { db, type InTx, type Tx } from "../../kernel/db";
import type { Letter } from "../../kernel/letter";
import { one } from "../../kernel/pagination";
import type { Ctx } from "../auth";
import { spaceMembers } from "../spaces";
import { defuseLinks } from "./rules";
import { notificationEvents } from "./schema";

export type NotificationPrincipal = { user: { id: string; roles: readonly string[] }; perms: ReadonlySet<PermissionName> };
export type NotificationSubject = { id: string; spaceId: string | null; payload: unknown };
export type NotificationDefinition = {
  type: string; version: number; module: string; category: NotificationCategory; schema: z.ZodType;
  /** Whether it goes out by email too; a function says it per event: the payload as the email words it, null for none. */
  email: boolean | ((payload: unknown) => unknown);
  audience: (tx: InTx, ctx: Ctx | null, event: NotificationSubject) => Promise<string[]>;
  visible: (who: NotificationPrincipal, subjectId: SQLWrapper, spaceId: SQLWrapper, eventId: SQLWrapper) => SQL;
  /** Spaces where this type reaches the person without a membership there (an app-wide role); none by default. */
  spaces?: (tx: Tx, user: { id: string; roles: readonly string[] }) => Promise<string[]>;
  /**
   * For a type whose payload names more than one thing (a summary): what of it this person may be shown now, null when
   * nothing is left. Asked when it is delivered, mailed and read, so a stored item never shows what they lost since.
   */
  personal?: (tx: Tx, who: NotificationPrincipal) => Promise<(payload: unknown) => unknown>;
  eligible?: (tx: InTx, who: NotificationPrincipal, event: NotificationSubject) => Promise<boolean>;
  render: (event: NotificationSubject) => { title: string; body: string; href: string | null };
  /** The email's own words, warmer than the inbox's line (`kernel/letter.ts`); without them it says what the inbox says. */
  letter?: (event: NotificationSubject) => NoticeLetter;
};
/** `subject` is logged with the email: it never holds words a person wrote (a request's title, a name). */
export type NoticeLetter = Pick<Letter, "picture" | "heading" | "text" | "about"> & { subject: string; button: string };
/** People write titles and names: a line break or control character in one must not make a line of its own (an email's link). */
const oneLine = (s: string) => s.replace(/[\s\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu, " ").trim();
/** What a notification says, the only way its text is made: one line for the title, one for the body. */
export function renderNotice(def: NotificationDefinition, event: NotificationSubject) {
  const { title, body, href } = def.render(event);
  return { title: oneLine(title), body: oneLine(body), href };
}
/** What its email says: the type's own letter, else the inbox's words. Every line people may have written in loses its links. */
export function noticeLetter(def: NotificationDefinition, event: NotificationSubject): NoticeLetter {
  const clean = (s: string) => defuseLinks(oneLine(s));
  if (!def.letter) {
    const { title, body } = renderNotice(def, event);
    return { subject: clean(title), picture: "team", heading: clean(title), text: [clean(body)], button: "Open it in the app" };
  }
  const l = def.letter(event);
  return { ...l, subject: clean(l.subject), heading: clean(l.heading), text: l.text.map(clean),
    ...(l.about ? { about: { title: clean(l.about.title), ...(l.about.where ? { where: clean(l.about.where) } : {}) } } : {}) };
}
/** What an email of this event says, or null: none goes out. */
export const mailPayload = (def: NotificationDefinition, payload: unknown): unknown => (typeof def.email === "function" ? def.email(payload) : def.email ? payload : null);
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
/** The types that must be narrowed to the reader (`personal`). */
export const personalTypes = () => [...definitions.values()].filter((d) => d.personal);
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
