import { and, ilike, inArray, or, sql } from "drizzle-orm";
import type { AdminKillHistoryDto, AdminKillHistoryPage, AdminKillHistoryQuery } from "@starterkit/shared/contracts/aidlc-admin";
import { db } from "../../kernel/db";
import { likeEscape, one, pageQuery, sortSql } from "../../kernel/pagination";
import { activity } from "../audit";
import type { Ctx } from "../auth";
import { requireAppAdmin } from "./admin-access";

/** The activity entries `setOrgKill` writes: one per real change of the organisation's switch. */
const KILL_ACTIONS = ["aidlc.kill_org", "aidlc.kill_org_lift"] as const;
const reasonOf = sql<string>`coalesce(${activity.after}->>'reason', '')`;

/**
 * Settings / Kill switch's history (Q12): every time an Admin turned the organisation's switch on or off, read from the
 * activity log, which keeps them as written (append-only). `q` matches the person's name or the reason.
 */
export async function adminKillHistory(ctx: Ctx, q: AdminKillHistoryQuery): Promise<AdminKillHistoryPage> {
  requireAppAdmin(ctx);
  const t = q.q?.trim();
  const like = t ? "%" + likeEscape(t) + "%" : null;
  const where = and(inArray(activity.action, [...KILL_ACTIONS]), like ? or(ilike(activity.actorName, like), ilike(reasonOf, like)) : undefined);
  return pageQuery({
    rows: db.select({ id: activity.id, at: activity.at, action: activity.action, byName: activity.actorName, reason: reasonOf }).from(activity).where(where).$dynamic(),
    count: db.select(one).from(activity).where(where).$dynamic(),
    orderBy: sortSql(q.sort, { at: activity.at }, "-at", activity.id),
    query: q,
    map: (x): AdminKillHistoryDto => ({ id: x.id, at: x.at.toISOString(), on: x.action === "aidlc.kill_org", byName: x.byName, reason: x.reason }),
  });
}
