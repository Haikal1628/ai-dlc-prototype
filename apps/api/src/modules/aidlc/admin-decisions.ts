import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, or, sql, type SQL } from "drizzle-orm";
import {
  answerOf, choicesOf, DECISION_DAYS, DECISION_SERIES, decisionOutcome, seriesOf, suggestionOf, weekStarts, WEEKS_OF,
  type AuditGate, type DecisionOutcome, type DecisionSeries,
} from "@starterkit/shared/aidlc/admin-decisions";
import { costBetween, lostBetween } from "@starterkit/shared/aidlc/admin-spending";
import { cents, jakartaDayStart } from "@starterkit/shared/aidlc/caps";
import { EVENT_TITLES } from "@starterkit/shared/aidlc/event-titles";
import { parseEvent } from "@starterkit/shared/aidlc/events";
import type { AidlcSpaceRole } from "@starterkit/shared/aidlc/space-roles";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import { CSV_MAX_ROWS } from "@starterkit/shared/audit";
import type {
  AdminDecisionDetailDto, AdminDecisionDto, AdminDecisionPage, AdminDecisionQuery, AdminDecisionsDto, AdminDecisionsQuery,
} from "@starterkit/shared/contracts/aidlc-admin";
import { CSV_BOM, toCsv } from "@starterkit/ui/lib/csv";
import { appDate } from "@starterkit/ui/lib/format";
import type { InTx } from "../../kernel/db";
import { notFound } from "../../kernel/errors";
import { idParam } from "../../kernel/parse";
import { likeEscape, one, pageQuery, sortSql } from "../../kernel/pagination";
import type { Ctx } from "../auth";
import { spaceMembers, withSpace } from "../spaces";
import { users } from "../users";
import { aidlcSpaceIds, requireAppAdmin } from "./admin-access";
import { projectsOf, rangeStart } from "./admin-spending";
import { appAdminIds } from "./app-admin";
import { decidedAs } from "./rules";
import { aidlcDecisions as d, aidlcProjects as p, aidlcRunEvents as ev, aidlcRuns as r } from "./schema";

const DAY = 86_400_000, WEEK = 7 * DAY;
/** Who decided most: how many names the card lists, and the people the person filter offers. */
const TOP_DECIDERS = 5, PEOPLE_MAX = 200;

/** One decision as `roleOf` reads it: who, in which space, on which seat, who sent the request, and what it stored. */
type Seat = { personId: string; spaceId: string; seat: string; requester: string; roleAt: string | null };
/** What a person decided as; `now`: the row kept none, so it is what they are now. */
type RoleRead = { role: string; now: boolean };

/**
 * What a person decided as (design, 23 Dec 2026): the row's `role_at`, written when they decided. A row from before it
 * has none, so it is read by the same rule (`decidedAs`) from what the person is now: a Product Owner of the run's space,
 * else the request's sender, else an app Admin; "" when none holds any more.
 */
async function rolesOf(tx: InTx, seats: readonly Seat[]): Promise<(x: Seat) => RoleRead> {
  const old = seats.filter((x) => !x.roleAt);
  const people = [...new Set(old.map((x) => x.personId))], spaces = [...new Set(old.map((x) => x.spaceId))];
  const [owners, admins] = people.length ? await Promise.all([
    tx.select({ userId: spaceMembers.userId, spaceId: spaceMembers.spaceId }).from(spaceMembers)
      .where(and(eq(spaceMembers.role, OWNER_ROLE), inArray(spaceMembers.userId, people), inArray(spaceMembers.spaceId, spaces))),
    appAdminIds(tx),
  ]) : [[], []];
  const owner = new Set(owners.map((x) => `${x.spaceId}:${x.userId}`)), admin = new Set(admins);
  return (x) => (x.roleAt ? { role: x.roleAt, now: false } : {
    role: decidedAs({ seat: x.seat, owner: owner.has(`${x.spaceId}:${x.personId}`), requester: x.personId === x.requester, appAdmin: admin.has(x.personId) }) ?? "",
    now: true,
  });
}
const OWNER_ROLE: AidlcSpaceRole = "aidlc_owner";

/**
 * The person who decided, joined so that a deleted account never takes its decisions out of the audit: `users` has no row for
 * it, `aidlc_decisions` keeps the decision. Its name reads as "" (the screen and the CSV say "Deleted account").
 */
const byPerson = eq(users.id, d.personId);

const zeroSeries = () => Object.fromEntries(DECISION_SERIES.map((s) => [s, 0])) as Record<DecisionSeries, number>;

/**
 * Audit / Run decisions (Q11): the four cards over the last DECISION_DAYS days (and the days before, for the change), the
 * decisions per week by kind, and who decided most, from `aidlc_decisions` in every space that holds an AI-DLC project.
 * Counted in the database, so no decision row is read whole.
 */
export async function adminDecisions(ctx: Ctx, q: AdminDecisionsQuery, now = Date.now()): Promise<AdminDecisionsDto> {
  requireAppAdmin(ctx);
  const from = jakartaDayStart(now) - (DECISION_DAYS - 1) * DAY, before = from - DECISION_DAYS * DAY;
  const starts = weekStarts(now, WEEKS_OF[q.weeks]);
  const perWeek = (counts: Map<number, Record<DecisionSeries, number>>, totals: Map<number, number>) =>
    starts.map((s, i) => ({ start: appDate(s), total: totals.get(i) ?? 0, counts: counts.get(i) ?? zeroSeries() }));
  const empty: AdminDecisionsDto = {
    weeks: q.weeks, from: new Date(from).toISOString(), taken: 0, previous: 0, noComment: { without: 0, approvals: 0 },
    against: { against: 0, withSuggestion: 0 }, escalated: 0, perWeek: perWeek(new Map(), new Map()), topDeciders: [], projects: [], people: [],
  };
  const spaceIds = await aidlcSpaceIds();
  if (!spaceIds.length) return empty;
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const inPeriod = gte(d.decidedAt, new Date(from));
    const n = (where: SQL | undefined) => tx.select({ n: count() }).from(d).where(where).then(([x]) => x?.n ?? 0);
    const approvals = and(inPeriod, inArray(d.gate, ["g1", "g2"]), eq(d.choice, "approve"));
    // The week a decision falls in, counted from the first week's start (an index into `starts`).
    const week = sql<number>`floor((extract(epoch from ${d.decidedAt}) * 1000 - ${starts[0]!}) / ${WEEK})::int`;
    const [taken, previous, without, approved, against, withSuggestion, escalated, byWeek, top, projects, people] = await Promise.all([
      n(inPeriod), n(and(gte(d.decidedAt, new Date(before)), lt(d.decidedAt, new Date(from)))),
      n(and(approvals, eq(d.reason, ""))), n(approvals),
      n(and(inPeriod, eq(d.followedRecommendation, false))), n(and(inPeriod, isNotNull(d.followedRecommendation))),
      n(and(inPeriod, eq(d.viaEscalation, true))),
      tx.select({ week, gate: d.gate, n: count() }).from(d).where(gte(d.decidedAt, new Date(starts[0]!)))
        // By position: the week's expression binds its values again in GROUP BY, which PostgreSQL reads as another one.
        .groupBy(sql`1`, d.gate),
      tx.select({ personId: d.personId, name: users.name, n: count() }).from(d).leftJoin(users, byPerson).where(inPeriod)
        .groupBy(d.personId, users.name).orderBy(desc(count()), asc(users.name)).limit(TOP_DECIDERS),
      tx.select({ id: p.id, name: p.name }).from(p).orderBy(asc(p.name), asc(p.id)),
      tx.selectDistinct({ id: d.personId, name: users.name }).from(d).leftJoin(users, byPerson).orderBy(asc(users.name), asc(d.personId)).limit(PEOPLE_MAX),
    ]);
    // The role each of them decided as most in the period (a person may hold more than one).
    const seats = top.length
      ? await tx.select({ personId: d.personId, spaceId: d.spaceId, seat: d.role, requester: r.requester, roleAt: d.roleAt, n: count() }).from(d).innerJoin(r, eq(r.id, d.runId))
        .where(and(inPeriod, inArray(d.personId, top.map((x) => x.personId)))).groupBy(d.personId, d.spaceId, d.role, r.requester, d.roleAt)
      : [];
    const roleOf = await rolesOf(tx, seats), tally = new Map<string, Map<string, number>>();
    // Keyed by the role and whether it is read from now, so a stored "Owner" and a today's "Owner" stay apart.
    const keyOf = (x: RoleRead) => `${x.now ? 1 : 0}${x.role}`;
    for (const x of seats) {
      const mine = tally.get(x.personId) ?? new Map<string, number>(), key = keyOf(roleOf(x));
      tally.set(x.personId, mine.set(key, (mine.get(key) ?? 0) + x.n));
    }
    const most = (personId: string): RoleRead => {
      const key = [...tally.get(personId) ?? []].sort(([a, n], [b, m]) => m - n || a.localeCompare(b))[0]?.[0] ?? "0";
      return { role: key.slice(1), now: key[0] === "1" };
    };
    const counts = new Map<number, Record<DecisionSeries, number>>(), totals = new Map<number, number>();
    for (const x of byWeek) {
      if (x.week < 0 || x.week >= starts.length) continue;
      totals.set(x.week, (totals.get(x.week) ?? 0) + x.n);
      const c = counts.get(x.week) ?? zeroSeries();
      c[seriesOf(x.gate as AuditGate)] += x.n;
      counts.set(x.week, c);
    }
    return {
      ...empty, taken, previous, noComment: { without, approvals: approved }, against: { against, withSuggestion }, escalated,
      perWeek: perWeek(counts, totals), projects, people: people.map((x) => ({ id: x.id, name: x.name ?? "" })),
      topDeciders: top.map((x) => {
        const m = most(x.personId);
        return { personId: x.personId, name: x.name ?? "", role: m.role, roleNow: m.now, count: x.n };
      }),
    };
  });
}

/** The title, "#number" or the person's name. */
function search(q: string | undefined): SQL | undefined {
  const t = q?.trim();
  if (!t) return undefined;
  const n = /^#?(\d{1,9})$/.exec(t), like = "%" + likeEscape(t) + "%";
  return or(sql`${r.title} ilike ${like}`, sql`${users.name} ilike ${like}`, n ? eq(r.number, Number(n[1])) : undefined);
}

function listWhere(q: AdminDecisionQuery, now: number): SQL | undefined {
  const outcomes = q.outcome?.length ? (q.outcome as DecisionOutcome[]).flatMap(choicesOf) : null;
  return and(
    q.projectId ? eq(r.projectId, q.projectId) : undefined,
    q.range ? gte(d.decidedAt, new Date(rangeStart(q.range, now))) : undefined,
    q.kind?.length ? inArray(d.gate, q.kind) : undefined,
    outcomes ? inArray(d.choice, outcomes) : undefined,
    q.personId?.length ? inArray(d.personId, q.personId) : undefined,
    search(q.q),
  );
}

/** A list row's fields; the side panel reads the run's record too. `answerText`: an answer's own event text (`answerOf`). */
const listFields = {
  decision: d, runId: r.id, number: r.number, title: r.title,
  projectId: p.id, projectName: p.name, slaHours: p.slaHours, personName: users.name, requester: r.requester,
  answerText: sql<string | null>`${ev.event}->>'text'`,
};
const detailFields = { ...listFields, record: r.record };
type Row = {
  decision: typeof d.$inferSelect; runId: string; number: number; title: string; projectId: string; projectName: string; slaHours: number;
  personName: string | null; requester: string; answerText: string | null;
};
const seatOf = (x: Row): Seat => ({ personId: x.decision.personId, spaceId: x.decision.spaceId, seat: x.decision.role, requester: x.requester, roleAt: x.decision.roleAt });
/** The rows as the API answers them, each with the role `rolesOf` reads. */
const answered = async (tx: InTx, rows: readonly Row[]) => {
  const roleOf = await rolesOf(tx, rows.map(seatOf));
  return rows.map((x) => rowOf(x, roleOf(seatOf(x))));
};
// The same joins for both: a list page never reads the runs' records (their whole logs). An answer's own event is at its
// seq (one row: the run and seq are the events' key), read for answers only.
const answerEvent = and(eq(d.gate, "answer"), eq(ev.runId, d.runId), eq(ev.seq, d.seq));
const listRows = (tx: InTx) =>
  tx.select(listFields).from(d).innerJoin(r, eq(r.id, d.runId)).innerJoin(p, eq(p.id, r.projectId)).leftJoin(users, byPerson).leftJoin(ev, answerEvent);
const detailRows = (tx: InTx) =>
  tx.select(detailFields).from(d).innerJoin(r, eq(r.id, d.runId)).innerJoin(p, eq(p.id, r.projectId)).leftJoin(users, byPerson).leftJoin(ev, answerEvent);

const rowOf = (x: Row, role: RoleRead): AdminDecisionDto => ({
  id: x.decision.id, decidedAt: x.decision.decidedAt.toISOString(), runId: x.runId, spaceId: x.decision.spaceId, projectId: x.projectId,
  projectName: x.projectName, number: x.number, title: x.title,
  gate: x.decision.gate as AuditGate, outcome: decisionOutcome(x.decision.choice),
  personId: x.decision.personId, personName: x.personName ?? "", role: role.role, roleNow: role.now, viaEscalation: x.decision.viaEscalation, slaHours: x.slaHours,
  reason: x.decision.reason, suggestion: suggestionOf(x.decision.followedRecommendation),
  answer: x.answerText === null ? null : answerOf(x.answerText),
});

/** "All decisions" (Q11): a server list, newest first, with the filters of the page. */
export async function adminDecisionList(ctx: Ctx, q: AdminDecisionQuery, now = Date.now()): Promise<AdminDecisionPage> {
  requireAppAdmin(ctx);
  const spaceIds = await aidlcSpaceIds();
  if (!spaceIds.length) {
    if (q.projectId) throw notFound("AI-DLC project");
    return { items: [], total: 0, page: q.page, pageSize: q.pageSize };
  }
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    await projectsOf(tx, q.projectId);
    const where = listWhere(q, now);
    const page = await pageQuery({
      rows: listRows(tx).where(where).$dynamic(),
      count: tx.select(one).from(d).innerJoin(r, eq(r.id, d.runId)).leftJoin(users, byPerson).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { decidedAt: d.decidedAt }, "-decidedAt", d.id),
      query: q, map: (x: Row) => x, on: tx,
    });
    return { ...page, items: await answered(tx, page.items) };
  });
}

/** The CSV's words (the screen's English words). */
const GATE_TEXT: Record<AuditGate, string> = {
  g1: "Plan approval", g2: "Final approval", g3: "Release approval", rollback: "Roll back", answer: "Question from the AI", parked: "Paused", kill: "Stop this request",
};
const OUTCOME_TEXT: Record<DecisionOutcome, string> = {
  approved: "Approved", sentBack: "Sent back", rejected: "Rejected", answered: "Answered", tryAgain: "Chose: try again", newPlan: "Chose: new plan",
  closed: "Closed", reopened: "Reopened", releaseAsked: "Release asked again", appChecked: "App checked again", released: "Released", held: "Held", cancelled: "Cancelled", rolledBack: "Rolled back", stopped: "Stopped",
};
const SUGGESTION_TEXT = { followed: "Followed", wentAgainst: "Went against", none: "No suggestion" } as const;

/** CSV text (with BOM) of "All decisions" as filtered: newest first, at most CSV_MAX_ROWS rows. */
export async function adminDecisionListCsv(ctx: Ctx, q: AdminDecisionQuery, now = Date.now()): Promise<string> {
  requireAppAdmin(ctx);
  const head = ["When (UTC)", "Request", "Title", "Project", "Decision", "Outcome", "Who", "Role", "By an Admin after the deadline", "Reason", "AI suggestion"];
  const spaceIds = await aidlcSpaceIds();
  if (!spaceIds.length) {
    if (q.projectId) throw notFound("AI-DLC project");
    return CSV_BOM + toCsv([head]);
  }
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    await projectsOf(tx, q.projectId);
    const rows = await listRows(tx).where(listWhere(q, now)).orderBy(desc(d.decidedAt), desc(d.id)).limit(CSV_MAX_ROWS);
    return CSV_BOM + toCsv([head, ...(await answered(tx, rows)).map((x) => [
      x.decidedAt, `#${x.number}`, x.title, x.projectName, GATE_TEXT[x.gate], x.outcome ? OUTCOME_TEXT[x.outcome] : "",
      x.personName || "Deleted account", x.roleNow && x.role ? `${x.role} (now)` : x.role, x.viaEscalation ? "yes" : "no",
      x.answer !== null ? `Answer: ${x.answer}` : x.reason, SUGGESTION_TEXT[x.suggestion],
    ])]);
  });
}

/** The event that opens each decision: the wait is measured from it. A rollback and the kill switch wait on nothing. */
const OPENED_BY: Partial<Record<AuditGate, string | readonly string[]>> = {
  g1: EVENT_TITLES.waitingG1, g2: EVENT_TITLES.waitingG2, g3: EVENT_TITLES.waitingG3, answer: EVENT_TITLES.blockingQuestion, parked: [EVENT_TITLES.runParked, EVENT_TITLES.requestReopened],
};
/** How many events the panel shows before and after the decision's own. */
const AROUND_BEFORE = 4, AROUND_AFTER = 2;
/** How far back the opening event is looked for. */
const OPENER_LOOKBACK = 200;

/** One decision for the side panel (Q11): what was in front of the person, the wait, and the run's events around it. */
export async function adminDecision(ctx: Ctx, rawId: string | undefined): Promise<AdminDecisionDetailDto> {
  requireAppAdmin(ctx);
  const id = idParam(rawId, "Decision");
  const spaceIds = await aidlcSpaceIds();
  if (!spaceIds.length) throw notFound("Decision");
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const [x] = await detailRows(tx).where(eq(d.id, id)).limit(1);
    if (!x) throw notFound("Decision");
    const run = (x.record as RunRecord).run, at = x.decision.decidedAt.getTime(), seq = x.decision.seq;
    // Opening a closed request again (PRD 1.38), releasing a version again (PRD 19.6) or checking an app again, is a wait's start, never the end of one.
    const opener = ["reopen", "again", "checkAgain"].includes(x.decision.choice) ? undefined : OPENED_BY[x.decision.gate as AuditGate];
    const [events, opened] = await Promise.all([
      tx.select({ event: ev.event }).from(ev).where(and(eq(ev.runId, x.runId), gte(ev.seq, seq - AROUND_BEFORE), lt(ev.seq, seq + AROUND_AFTER + 1))).orderBy(asc(ev.seq)),
      opener
        ? tx.select({ at: ev.at }).from(ev).where(and(eq(ev.runId, x.runId), lt(ev.seq, seq), gte(ev.seq, seq - OPENER_LOOKBACK), inArray(sql`${ev.event}->>'title'`, [opener].flat())))
          .orderBy(desc(ev.seq)).limit(1)
        : Promise.resolve([]),
    ]);
    const evidence = run.log.findLast((e) => e.at <= at && e.evidence)?.evidence;
    const criteria = evidence?.qa?.criteria;
    return {
      ...(await answered(tx, [x]))[0]!, boundTo: x.decision.boundTo,
      checks: evidence ? { ci: evidence.ci, qa: criteria ? { met: criteria.filter((c) => c.met).length, total: criteria.length } : null } : null,
      costUsd: cents(costBetween(run, 0, at + 1)), costLowerBound: lostBetween(run, 0, at + 1),
      waitedMs: opened[0] ? Math.max(0, at - opened[0].at.getTime()) : null,
      around: events.flatMap(({ event }) => {
        const e = parseEvent(event);
        return e ? [{ seq: e.seq, at: new Date(e.at).toISOString(), title: e.title, person: e.kind === "decision", current: e.seq === seq }] : [];
      }),
    };
  });
}
