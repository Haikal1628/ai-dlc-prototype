import { and, asc, desc, eq, gte, inArray, ne, not, notInArray, or, sql, type SQL } from "drizzle-orm";
import { KIND_SOURCES, RESULTS_RANGE_DAYS, RESULTS_RUN_CAP, type ResultsKind } from "@starterkit/shared/aidlc/admin-results";
import { ADDED_STAGES, costBetween, lostBetween, spendOutcome, spendPerDay, triesOf, WASTED_OUTCOMES, type SpendOutcome } from "@starterkit/shared/aidlc/admin-spending";
import { capsOf, cents, dayLimitUsd, jakartaDayStart } from "@starterkit/shared/aidlc/caps";
import { STATUS_STAGES } from "@starterkit/shared/aidlc/lists";
import { computeMetrics } from "@starterkit/shared/aidlc/metrics";
import { DEPLOY_STAGES, runCost } from "@starterkit/shared/aidlc/run";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import { CSV_MAX_ROWS } from "@starterkit/shared/audit";
import type { AdminSpendingDto, AdminSpendingQuery, AdminSpendRequestDto, AdminSpendRequestPage, AdminSpendRequestQuery } from "@starterkit/shared/contracts/aidlc-admin";
import { CSV_BOM, toCsv } from "@starterkit/ui/lib/csv";
import { appDate } from "@starterkit/ui/lib/format";
import type { InTx } from "../../kernel/db";
import { notFound } from "../../kernel/errors";
import { likeEscape, one, pageQuery, sortSql } from "../../kernel/pagination";
import type { Ctx } from "../auth";
import { withSpace } from "../spaces";
import { aidlcSpaceIds, requireAppAdmin } from "./admin-access";
import { pickKind, sentLogs } from "./admin-results";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";

const DAY = 86_400_000;
/** The range as whole Asia/Jakarta days ending today: 30 days = today and the 29 before. */
export const rangeStart = (range: AdminSpendingQuery["range"], now: number) => jakartaDayStart(now) - (RESULTS_RANGE_DAYS[range] - 1) * DAY;

/** Every AI-DLC project (the RLS scope of the Admin's spaces), the one asked for checked: 404 when it isn't one. */
export async function projectsOf(tx: InTx, projectId: string | undefined) {
  const projects = await tx.select().from(p).orderBy(asc(p.name), asc(p.id));
  if (projectId && !projects.some((x) => x.id === projectId)) throw notFound("AI-DLC project");
  return projects;
}

/**
 * Insights / Spending (Q10): spend today, in the range and the range before, the cost of each finished change (as Results
 * reads it), what went on requests rejected or stopped, and spend per day against the day limit. Costs are counted by
 * when they were spent, from the logs of the runs that moved since the range before (the latest RESULTS_RUN_CAP).
 */
export async function adminSpending(ctx: Ctx, q: AdminSpendingQuery, now = Date.now()): Promise<AdminSpendingDto> {
  requireAppAdmin(ctx);
  const from = rangeStart(q.range, now), before = from - RESULTS_RANGE_DAYS[q.range] * DAY;
  const spaceIds = await aidlcSpaceIds();
  if (!spaceIds.length) {
    if (q.projectId) throw notFound("AI-DLC project");
    return {
      range: q.range, from: new Date(from).toISOString(), kind: q.kind ?? "practice", kinds: { live: 0, practice: 0 }, capped: false, cap: RESULTS_RUN_CAP,
      projects: [], limitUsd: 0, todayUsd: 0, periodUsd: 0, previousUsd: 0, cvd: null, cvdLowerBound: false, wastedUsd: 0, costLowerBound: false, todayLowerBound: false, wastedLowerBound: false,
      days: spendPerDay([], from, now, 0).map((d) => ({ day: appDate(d.day), usd: 0, over: false })),
    };
  }
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const projects = await projectsOf(tx, q.projectId);
    const limitUsd = dayLimitUsd((q.projectId ? projects.filter((x) => x.id === q.projectId) : projects).map(capsOf));
    const inProject = q.projectId ? eq(r.projectId, q.projectId) : undefined;
    const { kinds, kind } = await pickKind(tx, and(gte(r.updatedAt, new Date(from)), inProject), q.kind);
    const rows = await tx.select({ stage: r.stage, source: r.source, record: r.record }).from(r)
      .where(and(gte(r.updatedAt, new Date(before)), inProject, inArray(r.source, [...KIND_SOURCES[kind]])))
      .orderBy(desc(r.updatedAt), desc(r.id)).limit(RESULTS_RUN_CAP + 1);
    const runs = rows.slice(0, RESULTS_RUN_CAP).map((x) => ({ run: (x.record as RunRecord).run, outcome: spendOutcome(x.stage, x.source, (x.record as RunRecord).run.from) }));
    const spent = (a: number, b: number, keep: (o: SpendOutcome) => boolean = () => true) =>
      cents(runs.reduce((n, x) => n + (keep(x.outcome) ? costBetween(x.run, a, b) : 0), 0));
    // The cost of each finished change of the kind shown, over the runs sent in the range, as Results reads it (the
    // same number when the URL names the kind; without one, each page picks its kind from its own rows).
    const { logs } = await sentLogs(tx, and(gte(r.createdAt, new Date(now - RESULTS_RANGE_DAYS[q.range] * DAY)), inProject), kind);
    const total = computeMetrics(logs).total;
    return {
      range: q.range, from: new Date(from).toISOString(), kind, kinds, capped: rows.length > RESULTS_RUN_CAP, cap: RESULTS_RUN_CAP,
      projects: projects.map((x) => ({ id: x.id, name: x.name })), limitUsd,
      todayUsd: spent(jakartaDayStart(now), now + 1), periodUsd: spent(from, now + 1),
      // The days before, up to the same hour, so a part of today is never set against a whole day.
      previousUsd: spent(before, now + 1 - RESULTS_RANGE_DAYS[q.range] * DAY),
      cvd: total.cvd, cvdLowerBound: total.costLowerBound, wastedUsd: spent(from, now + 1, (o) => WASTED_OUTCOMES.includes(o)),
      costLowerBound: runs.some((x) => lostBetween(x.run, from, now + 1)),
      todayLowerBound: runs.some((x) => lostBetween(x.run, jakartaDayStart(now), now + 1)),
      wastedLowerBound: runs.some((x) => WASTED_OUTCOMES.includes(x.outcome) && lostBetween(x.run, from, now + 1)),
      days: spendPerDay(runs.map((x) => x.run), from, now, limitUsd).map((d) => ({ day: appDate(d.day), usd: d.usd, over: d.over })),
    };
  });
}

const ALL_STATUS_STAGES = Object.values(STATUS_STAGES).flat();
/** A run closed at a deploy step: `rejected`, parked from a stage past the merge (the run's `from`, '' when it has none). */
const closedAfterMerge = and(eq(r.stage, "rejected"), inArray(sql`coalesce(${r.record}->'run'->>'from', '')`, [...DEPLOY_STAGES]));
/** The rows of one outcome, as `spendOutcome` reads it (a recorded run is finished: added once past the merge, else stopped). */
function outcomeWhere(o: SpendOutcome): SQL | undefined {
  switch (o) {
    case "added": return or(inArray(r.stage, [...ADDED_STAGES]), closedAfterMerge);
    case "rejected": return and(eq(r.stage, "rejected"), not(closedAfterMerge!));
    case "stopped": return and(notInArray(r.stage, [...ADDED_STAGES, "rejected"]), or(eq(r.source, "recorded"), notInArray(r.stage, ALL_STATUS_STAGES)));
    case "paused": return and(ne(r.source, "recorded"), inArray(r.stage, [...STATUS_STAGES.parked]));
    default: return and(ne(r.source, "recorded"), inArray(r.stage, [...STATUS_STAGES[o]]));
  }
}
/** The words anywhere in the title, or the request's number ("#12"). */
function titleOrNumber(q: string | undefined) {
  const t = q?.trim();
  if (!t) return undefined;
  const n = /^#?(\d{1,9})$/.exec(t);
  return or(sql`${r.title} ilike ${"%" + likeEscape(t) + "%"}`, n ? eq(r.number, Number(n[1])) : undefined);
}

/** The requests of "Cost per request": those that moved in the range, of the kind shown (the same rule as the summary). */
async function requestWhere(tx: InTx, q: AdminSpendRequestQuery, now: number) {
  const from = rangeStart(q.range, now);
  const scope = and(gte(r.updatedAt, new Date(from)), q.projectId ? eq(r.projectId, q.projectId) : undefined);
  const { kind } = await pickKind(tx, scope, q.kind as ResultsKind | undefined);
  const outcomes = q.outcome?.length ? (q.outcome as SpendOutcome[]) : null;
  return and(scope, inArray(r.source, [...KIND_SOURCES[kind]]), titleOrNumber(q.q), outcomes ? or(...outcomes.map(outcomeWhere)) : undefined);
}

const rowOf = (x: { run: typeof r.$inferSelect; project: typeof p.$inferSelect }): AdminSpendRequestDto => {
  const run = (x.run.record as RunRecord).run;
  return {
    id: x.run.id, number: x.run.number, title: x.run.title, projectId: x.project.id, projectName: x.project.name,
    outcome: spendOutcome(x.run.stage, x.run.source, run.from), costUsd: cents(runCost(run)), costLowerBound: run.costLowerBound,
    capUsd: capsOf(x.project).runUsd, tries: triesOf(run), updatedAt: x.run.updatedAt.toISOString(),
  };
};

/** "Cost per request" (Q10): a server list of the requests that moved in the range, each run's whole cost and tries. */
export async function adminSpendRequests(ctx: Ctx, q: AdminSpendRequestQuery, now = Date.now()): Promise<AdminSpendRequestPage> {
  requireAppAdmin(ctx);
  const spaceIds = await aidlcSpaceIds();
  if (!spaceIds.length) {
    if (q.projectId) throw notFound("AI-DLC project");
    return { items: [], total: 0, page: q.page, pageSize: q.pageSize };
  }
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    await projectsOf(tx, q.projectId);
    const where = await requestWhere(tx, q, now);
    return pageQuery({
      rows: tx.select({ run: r, project: p }).from(r).innerJoin(p, eq(p.id, r.projectId)).where(where).$dynamic(),
      count: tx.select(one).from(r).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { number: r.number, updatedAt: r.updatedAt }, "-updatedAt", r.id),
      query: q, map: rowOf, on: tx,
    });
  });
}

/** The CSV's words for each outcome (the screen's English words). */
const OUTCOME_TEXT: Record<SpendOutcome, string> = {
  added: "Added to the app", running: "In progress", waiting: "Waiting for a person", paused: "Paused, waiting for a person",
  rejected: "Rejected by a person", stopped: "Stopped",
};

/** CSV text (with BOM) of "Cost per request" as filtered: last moved first, at most CSV_MAX_ROWS rows. */
export async function adminSpendRequestsCsv(ctx: Ctx, q: AdminSpendRequestQuery, now = Date.now()): Promise<string> {
  requireAppAdmin(ctx);
  const head = ["Request", "Title", "Project", "What happened", "Cost (USD)", "Cost is a lower bound", "Limit per request (USD)", "Tries", "Last moved (UTC)"];
  const spaceIds = await aidlcSpaceIds();
  if (!spaceIds.length) {
    if (q.projectId) throw notFound("AI-DLC project");
    return CSV_BOM + toCsv([head]);
  }
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    await projectsOf(tx, q.projectId);
    const where = await requestWhere(tx, q, now);
    const rows = await tx.select({ run: r, project: p }).from(r).innerJoin(p, eq(p.id, r.projectId)).where(where)
      .orderBy(desc(r.updatedAt), desc(r.id)).limit(CSV_MAX_ROWS);
    return CSV_BOM + toCsv([head, ...rows.map(rowOf).map((x) => [
      `#${x.number}`, x.title, x.projectName, OUTCOME_TEXT[x.outcome], x.costUsd.toFixed(2), x.costLowerBound ? "yes" : "no",
      x.capUsd.toFixed(2), String(x.tries), x.updatedAt,
    ])]);
  });
}
