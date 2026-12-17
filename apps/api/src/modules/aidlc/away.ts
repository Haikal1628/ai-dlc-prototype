import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { awayProblem, type AwayProblem, type ProjectRole } from "@starterkit/shared/aidlc/members";
import type { AidlcAwayBody, AidlcAwayDto, AidlcAwayListQuery } from "@starterkit/shared/contracts/aidlc";
import type { InTx } from "../../kernel/db";
import { ApiError, notFound } from "../../kernel/errors";
import { one, pageQuery, sortSql } from "../../kernel/pagination";
import { recordActivity } from "../audit";
import type { Ctx } from "../auth";
import { spaceMembers } from "../spaces";
import { users } from "../users";
import { aidlcAway as a, aidlcDelegations as d } from "./schema";
import { inSpace, iso, member, people } from "./service";

/** PRD 4.4: a member marks only themselves away, optionally lending their own roles for the period; they stay in every pool. */
const WHY: Record<AwayProblem, string> = {
  notMember: "Only a member of the AI-DLC project can mark themselves away.",
  period: "The end must come after the start and after now.",
  overlap: "You are already marked away for part of this period. End that period first or pick other dates.",
  self: "You cannot lend a role to yourself.",
  delegateNotMember: "The person you lend a role to must be a member of this project.",
  notOwnRole: "You can only lend a role you hold yourself; a borrowed role cannot be lent on.",
  delegateHolds: "The person you lend a role to already holds that role.",
  roleTwice: "Lend each role to one person only.",
};
const target = (row: { id: string }, name: string) => ({ type: "aidlc_away", id: row.id, label: name });

async function dtos(tx: InTx, rows: { id: string; userId: string; name: string; startsAt: Date; endsAt: Date; endedEarlyAt: Date | null }[]): Promise<AidlcAwayDto[]> {
  const lent = rows.length
    ? await tx.select({ awayId: d.awayId, role: d.role, to: d.toUserId, toName: users.name }).from(d).innerJoin(users, eq(users.id, d.toUserId))
      .where(inArray(d.awayId, rows.map((x) => x.id))).orderBy(asc(d.role))
    : [];
  return rows.map((x) => ({
    id: x.id, userId: x.userId, name: x.name, start: iso(x.startsAt), end: iso(x.endsAt), endedEarlyAt: x.endedEarlyAt ? iso(x.endedEarlyAt) : null,
    delegations: lent.filter((l) => l.awayId === x.id).map((l) => ({ role: l.role as ProjectRole, to: l.to, toName: l.toName })),
  }));
}
const cols = { id: a.id, userId: a.userId, name: users.name, startsAt: a.startsAt, endsAt: a.endsAt, endedEarlyAt: a.endedEarlyAt };

/** The away periods not over yet in this space, for the Members tab (every project member reads them). */
export function awayPage(ctx: Ctx, q: AidlcAwayListQuery) {
  return inSpace(ctx, async (tx) => {
    const where = and(eq(a.spaceId, ctx.space!.id), gt(a.endsAt, sql`now()`));
    const page = await pageQuery({
      rows: tx.select(cols).from(a).innerJoin(users, eq(users.id, a.userId)).where(where).$dynamic(),
      count: tx.select(one).from(a).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { start: a.startsAt }, "start", a.id),
      query: q,
      map: (x) => x,
      on: tx,
    });
    return { ...page, items: await dtos(tx, page.items) };
  });
}

/**
 * Mark oneself away. The person's membership rows are locked first, so two requests of one person run one after the other
 * and the overlap check sees the first one's period.
 */
export function setAway(ctx: Ctx, b: AidlcAwayBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await member(tx, ctx);
    const spaceId = ctx.space!.id, me = actor.user.id;
    await tx.select({ userId: spaceMembers.userId }).from(spaceMembers).where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, me))).for("update");
    const { project, names } = await people(tx, spaceId);
    const others = await tx.select({ start: a.startsAt, end: a.endsAt }).from(a).where(and(eq(a.spaceId, spaceId), eq(a.userId, me), gt(a.endsAt, sql`now()`)));
    const plan = { start: Date.parse(b.start), end: Date.parse(b.end), delegations: b.delegations };
    const why = awayProblem(project, me, plan, others.map((o) => ({ start: o.start.getTime(), end: o.end.getTime() })), Date.now());
    if (why) throw new ApiError("bad_request", WHY[why]);
    const [row] = await tx.insert(a).values({ id: Bun.randomUUIDv7(), spaceId, userId: me, startsAt: new Date(plan.start), endsAt: new Date(plan.end) }).returning();
    if (b.delegations.length) {
      await tx.insert(d).values(b.delegations.map((x) => ({ id: Bun.randomUUIDv7(), spaceId, awayId: row!.id, role: x.role, toUserId: x.to })));
    }
    const name = names.get(me) ?? actor.user.name;
    const after = { start: b.start, end: b.end, delegations: b.delegations.map((x) => ({ role: x.role, to: names.get(x.to) ?? x.to })) };
    await recordActivity(tx, actor, { action: "aidlc.away_set", target: target(row!, name), after });
    return (await dtos(tx, [{ ...row!, name }]))[0]!;
  });
}

/**
 * End one's own away period now; its lent roles end with it. A period not started yet is called off: its start moves to
 * just before now as well, so the row keeps end after start.
 */
export function endAway(ctx: Ctx, id: string) {
  return inSpace(ctx, async (tx) => {
    const actor = await member(tx, ctx);
    const [x] = await tx.select().from(a).where(and(eq(a.spaceId, ctx.space!.id), eq(a.id, id))).for("update");
    if (!x) throw notFound("Away period");
    if (x.userId !== actor.user.id) throw new ApiError("forbidden", "Only the member who is away can end their away period.");
    const now = new Date();
    if (x.endsAt <= now) throw new ApiError("invalid_state", "This away period is already over.");
    const startsAt = x.startsAt < now ? x.startsAt : new Date(now.getTime() - 1);
    const [y] = await tx.update(a).set({ startsAt, endsAt: now, endedEarlyAt: now }).where(eq(a.id, x.id)).returning();
    const [who] = await tx.select({ name: users.name }).from(users).where(eq(users.id, x.userId));
    await recordActivity(tx, actor, { action: "aidlc.away_end", target: target(x, who!.name), before: { start: iso(x.startsAt), end: iso(x.endsAt) }, after: { start: iso(startsAt), end: iso(now) } });
    return (await dtos(tx, [{ ...y!, name: who!.name }]))[0]!;
  });
}
