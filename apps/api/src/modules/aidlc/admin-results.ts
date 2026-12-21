import { and, asc, count, desc, eq, gte, inArray, type SQL } from "drizzle-orm";
import { KIND_SOURCES, RESULTS_RANGE_DAYS, RESULTS_RUN_CAP, type ResultsKind } from "@starterkit/shared/aidlc/admin-results";
import { longestWait } from "@starterkit/shared/aidlc/admin-waits";
import { parseEvent, type RunEvent } from "@starterkit/shared/aidlc/events";
import { computeMetrics, type Metrics, type RunLog } from "@starterkit/shared/aidlc/metrics";
import type { AdminResultsDto, AdminResultsQuery } from "@starterkit/shared/contracts/aidlc-admin";
import type { InTx } from "../../kernel/db";
import { notFound } from "../../kernel/errors";
import type { Ctx } from "../auth";
import { withSpace } from "../spaces";
import { aidlcSpaceIds, requireAppAdmin } from "./admin-access";
import { aidlcProjects as p, aidlcRunEvents as ev, aidlcRuns as r } from "./schema";

/** How many runs' events one query reads, so a long range never runs into the statement timeout. */
const EVENT_CHUNK = 200;

const metricsDto = (m: Metrics) => ({
  runs: m.runs, settled: m.settled, delivered: m.delivered, cost: m.cost, costLowerBound: m.costLowerBound, cvd: m.cvd,
  pass3: { tasks: m.pass3.tasks, passed: m.pass3.passed },
  falsePass: { missed: m.qa.passDefect, labelled: m.qa.passDefect + m.qa.passClean },
  waitMinutes: m.humanWaitMinutesPerDelivery,
});

/** Runs per kind in a scope, and the kind shown: the one asked, else live when the scope holds a live run, else practice. */
export async function pickKind(tx: InTx, scope: SQL | undefined, asked: ResultsKind | undefined) {
  const bySource = await tx.select({ source: r.source, n: count() }).from(r).where(scope).groupBy(r.source);
  const kinds = { live: 0, practice: 0 };
  for (const row of bySource) kinds[KIND_SOURCES.live.includes(row.source) ? "live" : "practice"] += row.n;
  return { kinds, kind: asked ?? (kinds.live > 0 ? "live" : "practice") as ResultsKind };
}

/**
 * The event logs of a scope's runs of one kind, the latest RESULTS_RUN_CAP sent at most (`capped` when more were), for
 * `computeMetrics`. pass^3 compares runs of one task: the engine names a task by the request's title (engine.ts `logs`).
 */
export async function sentLogs(tx: InTx, scope: SQL | undefined, kind: ResultsKind): Promise<{ logs: RunLog[]; capped: boolean }> {
  const runs = await tx.select({ id: r.id, projectId: r.projectId, number: r.number, title: r.title }).from(r)
    .where(and(scope, inArray(r.source, [...KIND_SOURCES[kind]]))).orderBy(desc(r.createdAt), desc(r.id)).limit(RESULTS_RUN_CAP + 1);
  const kept = runs.slice(0, RESULTS_RUN_CAP);
  const events = new Map<string, RunEvent[]>();
  for (let i = 0; i < kept.length; i += EVENT_CHUNK) {
    const ids = kept.slice(i, i + EVENT_CHUNK).map((x) => x.id);
    const rows = await tx.select({ runId: ev.runId, event: ev.event }).from(ev).where(inArray(ev.runId, ids)).orderBy(asc(ev.runId), asc(ev.seq));
    for (const row of rows) {
      const e = parseEvent(row.event);
      if (!e) continue;
      const list = events.get(row.runId);
      if (list) list.push(e); else events.set(row.runId, [e]);
    }
  }
  return { logs: kept.map((x) => ({ project: x.projectId, run: x.number, task: x.title, events: events.get(x.id) ?? [] })), capped: runs.length > RESULTS_RUN_CAP };
}

/**
 * Insights / Results (Q9): the five decision metrics over the runs sent in the range, of one kind only (live, or practice
 * = simulated and recorded; never mixed), in total and per project, with the step each project's requests wait in longest.
 * The latest RESULTS_RUN_CAP runs at most; `capped` says when more were sent.
 */
export async function adminResults(ctx: Ctx, q: AdminResultsQuery, now = Date.now()): Promise<AdminResultsDto> {
  requireAppAdmin(ctx);
  const from = new Date(now - RESULTS_RANGE_DAYS[q.range] * 86_400_000);
  const spaceIds = await aidlcSpaceIds();
  const empty = (kind: ResultsKind): AdminResultsDto => ({
    range: q.range, from: from.toISOString(), kind, kinds: { live: 0, practice: 0 }, capped: false, cap: RESULTS_RUN_CAP, projects: [],
    total: metricsDto(computeMetrics([]).total), byProject: [],
  });
  if (!spaceIds.length) {
    if (q.projectId) throw notFound("AI-DLC project");
    return empty(q.kind ?? "practice");
  }
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const projects = await tx.select({ id: p.id, name: p.name }).from(p).orderBy(asc(p.name), asc(p.id));
    if (q.projectId && !projects.some((x) => x.id === q.projectId)) throw notFound("AI-DLC project");
    const scope = and(gte(r.createdAt, from), q.projectId ? eq(r.projectId, q.projectId) : undefined);
    const { kinds, kind } = await pickKind(tx, scope, q.kind);
    const { logs, capped } = await sentLogs(tx, scope, kind);
    const m = computeMetrics(logs);
    const shown = q.projectId ? projects.filter((x) => x.id === q.projectId) : projects;
    return {
      range: q.range, from: from.toISOString(), kind, kinds, capped, cap: RESULTS_RUN_CAP, projects,
      total: metricsDto(m.total),
      byProject: shown.filter((x) => m.byProject[x.id]).map((x) => ({
        projectId: x.id, name: x.name, ...metricsDto(m.byProject[x.id]!),
        waitLongest: longestWait(logs.filter((l) => l.project === x.id).map((l) => l.events)),
      })),
    };
  });
}
