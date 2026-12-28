import { and, asc, desc, eq, gte, inArray, type SQL } from "drizzle-orm";
import { COUNTED_SOURCES, RESULTS_RANGE_DAYS, RESULTS_RUN_CAP } from "@starterkit/shared/aidlc/admin-results";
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
  approved: m.approved,
  pass3: { tasks: m.pass3.tasks, passed: m.pass3.passed, triesPassed: m.pass3.triesPassed },
  falsePass: { missed: m.qa.passDefect, labelled: m.qa.passDefect + m.qa.passClean },
  waitMinutes: m.humanWaitMinutesPerDelivery,
});

/**
 * A run counted in a scope with its log. `complete`: every event row was read, none is missing from the seq order and the
 * last is the run's own count (`aidlc_runs.seq`), so the combined network can read it whole; an event row that does not
 * parse is left out of `events` either way.
 */
export interface SentRun {
  id: string; projectId: string; number: number; title: string; source: string; createdAt: Date;
  events: RunEvent[]; complete: boolean;
}

/** A scope's live and recorded runs with their logs, newest first, RESULTS_RUN_CAP at most (`capped` when more were sent). */
export async function sentRuns(tx: InTx, scope: SQL | undefined): Promise<{ runs: SentRun[]; capped: boolean }> {
  const runs = await tx.select({ id: r.id, projectId: r.projectId, number: r.number, title: r.title, source: r.source, createdAt: r.createdAt, seq: r.seq }).from(r)
    .where(and(scope, inArray(r.source, [...COUNTED_SOURCES]))).orderBy(desc(r.createdAt), desc(r.id)).limit(RESULTS_RUN_CAP + 1);
  const kept = runs.slice(0, RESULTS_RUN_CAP);
  const read = new Map<string, { events: RunEvent[]; complete: boolean; last: number }>();
  for (let i = 0; i < kept.length; i += EVENT_CHUNK) {
    const ids = kept.slice(i, i + EVENT_CHUNK).map((x) => x.id);
    const rows = await tx.select({ runId: ev.runId, seq: ev.seq, event: ev.event }).from(ev).where(inArray(ev.runId, ids)).orderBy(asc(ev.runId), asc(ev.seq));
    for (const row of rows) {
      const log = read.get(row.runId) ?? { events: [], complete: row.seq === 1, last: row.seq - 1 };
      read.set(row.runId, log);
      const e = parseEvent(row.event);
      log.complete &&= !!e && row.seq === log.last + 1;
      log.last = row.seq;
      if (e) log.events.push(e);
    }
  }
  return {
    runs: kept.map(({ seq, ...x }) => {
      const log = read.get(x.id);
      return { ...x, events: log?.events ?? [], complete: !!log && log.complete && log.last === seq };
    }),
    capped: runs.length > RESULTS_RUN_CAP,
  };
}

/** pass^3 compares runs of one task: the engine names a task by the request's title (engine.ts `logs`). */
export const logOf = (x: SentRun): RunLog => ({ project: x.projectId, run: x.number, task: x.title, events: x.events });

/** The event logs of a scope's live and recorded runs for `computeMetrics`, as `sentRuns` reads them. */
export async function sentLogs(tx: InTx, scope: SQL | undefined): Promise<{ logs: RunLog[]; capped: boolean }> {
  const { runs, capped } = await sentRuns(tx, scope);
  return { logs: runs.map(logOf), capped };
}

/**
 * Insights / Results (Q9): the five decision metrics over the live and recorded runs sent in the range (never a
 * simulation, decision 34), in total and per project, with the step each project's requests wait in longest.
 * The latest RESULTS_RUN_CAP runs at most; `capped` says when more were sent.
 */
export async function adminResults(ctx: Ctx, q: AdminResultsQuery, now = Date.now()): Promise<AdminResultsDto> {
  requireAppAdmin(ctx);
  const from = new Date(now - RESULTS_RANGE_DAYS[q.range] * 86_400_000);
  const spaceIds = await aidlcSpaceIds();
  const empty = (): AdminResultsDto => ({
    range: q.range, from: from.toISOString(), capped: false, cap: RESULTS_RUN_CAP, projects: [],
    total: metricsDto(computeMetrics([]).total), byProject: [], livePilot: { runs: 0, settled: 0, delivered: 0 },
  });
  if (!spaceIds.length) {
    if (q.projectId) throw notFound("AI-DLC project");
    return empty();
  }
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const projects = await tx.select({ id: p.id, name: p.name }).from(p).orderBy(asc(p.name), asc(p.id));
    if (q.projectId && !projects.some((x) => x.id === q.projectId)) throw notFound("AI-DLC project");
    const scope = and(gte(r.createdAt, from), q.projectId ? eq(r.projectId, q.projectId) : undefined);
    const { runs, capped } = await sentRuns(tx, scope);
    const logs = runs.map(logOf);
    const m = computeMetrics(logs);
    const live = computeMetrics(runs.filter((x) => x.source === "live").map(logOf)).total;
    const shown = q.projectId ? projects.filter((x) => x.id === q.projectId) : projects;
    return {
      range: q.range, from: from.toISOString(), capped, cap: RESULTS_RUN_CAP, projects,
      total: metricsDto(m.total),
      byProject: shown.filter((x) => m.byProject[x.id]).map((x) => ({
        projectId: x.id, name: x.name, ...metricsDto(m.byProject[x.id]!),
        waitLongest: longestWait(logs.filter((l) => l.project === x.id).map((l) => l.events)),
      })),
      livePilot: { runs: live.runs, settled: live.settled, delivered: live.delivered },
    };
  });
}
