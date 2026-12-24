import { and, eq, gte, inArray } from "drizzle-orm";
import { RESULTS_RANGE_DAYS, RESULTS_RUN_CAP } from "@starterkit/shared/aidlc/admin-results";
import { combinedNetwork, linesOfRun, type NetworkLog } from "@starterkit/shared/aidlc/combined-network";
import type { AdminNetworkDto, AdminNetworkQuery, AdminNetworkRunPage, AdminNetworkRunQuery } from "@starterkit/shared/contracts/aidlc-admin";
import type { InTx } from "../../kernel/db";
import { notFound } from "../../kernel/errors";
import { one, pageQuery, sortSql } from "../../kernel/pagination";
import type { Ctx } from "../auth";
import { withSpace } from "../spaces";
import { aidlcSpaceIds, requireAppAdmin } from "./admin-access";
import { sentRuns } from "./admin-results";
import { projectsOf } from "./admin-spending";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";

const DAY = 86_400_000;

/** The runs Results counts in the range (live and recorded, never a simulation), with their logs as the network reads them. */
async function rangeRuns(tx: InTx, q: AdminNetworkQuery, from: Date) {
  await projectsOf(tx, q.projectId);
  const { runs, capped } = await sentRuns(tx, and(gte(r.createdAt, from), q.projectId ? eq(r.projectId, q.projectId) : undefined));
  return { runs, logs: runs.map((x): NetworkLog => ({ events: x.events, complete: x.complete })), capped };
}

/**
 * Insights / Results, the combined network (PRD §12.10.3, FR-UI-25): where work gets stuck across every run Results counts
 * in the range, from each run's log only (`aidlc/combined-network.ts`); a log that is not whole is counted as unread.
 */
export async function adminNetwork(ctx: Ctx, q: AdminNetworkQuery, now = Date.now()): Promise<AdminNetworkDto> {
  requireAppAdmin(ctx);
  const from = new Date(now - RESULTS_RANGE_DAYS[q.range] * DAY);
  const head = { range: q.range, from: from.toISOString(), cap: RESULTS_RUN_CAP };
  const spaceIds = await aidlcSpaceIds();
  if (!spaceIds.length) {
    if (q.projectId) throw notFound("AI-DLC project");
    return { ...head, capped: false, ...combinedNetwork([]) };
  }
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const { logs, capped } = await rangeRuns(tx, q, from);
    return { ...head, capped, ...combinedNetwork(logs) };
  });
}

/** The runs one line of the combined network counts (FR-UI-25 "klik garis menampilkan run yang dihitung"), newest first. */
export async function adminNetworkRuns(ctx: Ctx, q: AdminNetworkRunQuery, now = Date.now()): Promise<AdminNetworkRunPage> {
  requireAppAdmin(ctx);
  const from = new Date(now - RESULTS_RANGE_DAYS[q.range] * DAY);
  const none = { items: [], total: 0, page: q.page, pageSize: q.pageSize };
  const spaceIds = await aidlcSpaceIds();
  if (!spaceIds.length) {
    if (q.projectId) throw notFound("AI-DLC project");
    return none;
  }
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const { runs, logs } = await rangeRuns(tx, q, from);
    const times = new Map<string, number>();
    logs.forEach((log, i) => { const n = linesOfRun(log)?.get(q.line); if (n) times.set(runs[i]!.id, n); });
    if (!times.size) return none;
    const where = inArray(r.id, [...times.keys()]);
    return pageQuery({
      rows: tx.select({ run: r, project: p }).from(r).innerJoin(p, eq(p.id, r.projectId)).where(where).$dynamic(),
      count: tx.select(one).from(r).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { createdAt: r.createdAt }, "-createdAt", r.id),
      query: q, on: tx,
      map: (x) => ({
        id: x.run.id, number: x.run.number, title: x.run.title, projectId: x.project.id, projectName: x.project.name,
        createdAt: x.run.createdAt.toISOString(), times: times.get(x.run.id) ?? 0,
      }),
    });
  });
}
