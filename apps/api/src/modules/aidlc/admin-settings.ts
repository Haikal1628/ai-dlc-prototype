import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { COUNTED_SOURCES } from "@starterkit/shared/aidlc/admin-results";
import { AGENT_MODEL } from "@starterkit/shared/aidlc/model";
import { POLICY } from "@starterkit/shared/aidlc/run";
import { DEFAULT_SLA_HOURS } from "@starterkit/shared/aidlc/settings";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import type { AdminAgentBody, AdminAgentsDto, AdminKillHistoryDto, AdminKillHistoryPage, AdminKillHistoryQuery, AdminPolicyBody, AdminPolicyDto } from "@starterkit/shared/contracts/aidlc-admin";
import { db, type InTx } from "../../kernel/db";
import { ApiError, isUniqueViolation } from "../../kernel/errors";
import { likeEscape, one, pageQuery, sortSql } from "../../kernel/pagination";
import { activity, recordActivity } from "../audit";
import { currentMutationActor, type Ctx } from "../auth";
import { withSpace } from "../spaces";
import { users } from "../users";
import { aidlcSpaceIds, requireAppAdmin } from "./admin-access";
import { latestOrgPolicy, type OrgPolicy, orgVersionName } from "./org-policy";
import { aidlcPolicy, aidlcRuns as r } from "./schema";

/** The activity entries `setOrgKill` writes: one per real change of the organisation's switch. */
const KILL_ACTIONS = ["aidlc.kill_org", "aidlc.kill_org_lift"] as const;
/** Built per call: another module's table is never read at module load. */
const reasonOf = () => sql<string>`coalesce(${activity.after}->>'reason', '')`;

/**
 * Settings / Kill switch's history (Q12): every time an Admin turned the organisation's switch on or off, read from the
 * activity log, which keeps them as written (append-only). `q` matches the person's name or the reason.
 */
export async function adminKillHistory(ctx: Ctx, q: AdminKillHistoryQuery): Promise<AdminKillHistoryPage> {
  requireAppAdmin(ctx);
  const t = q.q?.trim();
  const like = t ? "%" + likeEscape(t) + "%" : null;
  const where = and(inArray(activity.action, [...KILL_ACTIONS]), like ? or(ilike(activity.actorName, like), ilike(reasonOf(), like)) : undefined);
  return pageQuery({
    rows: db.select({ id: activity.id, at: activity.at, action: activity.action, byName: activity.actorName, reason: reasonOf() }).from(activity).where(where).$dynamic(),
    count: db.select(one).from(activity).where(where).$dynamic(),
    orderBy: sortSql(q.sort, { at: activity.at }, "-at", activity.id),
    query: q,
    map: (x): AdminKillHistoryDto => ({ id: x.id, at: x.at.toISOString(), on: x.action === "aidlc.kill_org", byName: x.byName, reason: x.reason }),
  });
}

// ---------------------------------------------------------------- ground rules and AI helpers (Q12, Q35, Q36, Q37)

/** The rules in force: the newest version, or the built-in ones before any save. */
const rulesOf = (x: OrgPolicy | null) => ({
  ci: x?.ci ?? POLICY.ci, rework: x?.rework ?? POLICY.rework, replan: x?.replan ?? POLICY.replan,
  lightMaxFiles: x?.lightMaxFiles ?? POLICY.lightMaxFiles, lightMaxLines: x?.lightMaxLines ?? POLICY.lightMaxLines, slaHours: x?.slaHours ?? DEFAULT_SLA_HOURS,
  extraAreas: x?.extraAreas ?? [], agentsOff: x?.agentsOff ?? [],
});
const STALE = "Another Admin saved the ground rules meanwhile. Reload the page to see their change, then save yours again.";

async function savedBy(tx: InTx, x: OrgPolicy | null): Promise<string | null> {
  if (!x?.createdBy) return null;
  const [u] = await tx.select({ name: users.name }).from(users).where(eq(users.id, x.createdBy));
  return u?.name ?? null;
}

/** Settings / Ground rules: the organisation's rules now, with who saved them and when. */
export async function adminPolicy(ctx: Ctx): Promise<AdminPolicyDto> {
  requireAppAdmin(ctx);
  return db.transaction(async (tx) => {
    const x = await latestOrgPolicy(tx);
    const { agentsOff: _, ...rules } = rulesOf(x);
    return { ...rules, version: x?.version ?? null, savedAt: x?.createdAt.toISOString() ?? null, savedByName: await savedBy(tx, x) };
  });
}

/**
 * Saves a new version on top of `baseVersion` (Q35): never an overwrite, so a run keeps the version it started with and
 * an Admin who saved on an older page gets 409 instead of undoing someone else's change. Saving the rules as they are
 * adds nothing. The role is read again inside the transaction (a removed Admin stops at once).
 */
function saveVersion(ctx: Ctx, base: number | null, change: (now: ReturnType<typeof rulesOf>) => ReturnType<typeof rulesOf>, entry: (before: ReturnType<typeof rulesOf>, after: ReturnType<typeof rulesOf>) => Parameters<typeof recordActivity>[2]) {
  return db.transaction(async (tx) => {
    const actor = await currentMutationActor(tx, ctx, null, "request");
    requireAppAdmin(actor);
    const x = await latestOrgPolicy(tx);
    if ((x?.version ?? null) !== base) throw new ApiError("invalid_state", STALE);
    const before = rulesOf(x), after = change(before);
    if (JSON.stringify(after) !== JSON.stringify(before)) {
      const version = (x?.version ?? 0) + 1;
      await tx.insert(aidlcPolicy).values({ version, ...after, createdBy: actor.user.id }).catch((e: unknown) => {
        if (isUniqueViolation(e)) throw new ApiError("invalid_state", STALE);
        throw e;
      });
      await recordActivity(tx, actor, entry(before, after));
    }
  });
}
const target = (version: number | null) => ({ type: "aidlc_policy", id: version ? orgVersionName(version + 1) : orgVersionName(1), label: "Ground rules" });

export async function saveAdminPolicy(ctx: Ctx, b: AdminPolicyBody): Promise<AdminPolicyDto> {
  requireAppAdmin(ctx);
  const { baseVersion, ...rules } = b;
  await saveVersion(ctx, baseVersion, (now) => ({ ...now, ...rules, extraAreas: rules.extraAreas.map((a) => ({ name: a.name, paths: a.paths })) }), (before, after) => {
    const { agentsOff: _a, ...was } = before, { agentsOff: _b, ...is } = after;
    return { action: "aidlc.policy_save", target: target(baseVersion), before: was, after: is };
  });
  return adminPolicy(ctx);
}

/** The AI coding tool's version from a run's log or models ("sonnet via Claude Code 2.1.348, Read,…", the tools optional; TR-12). */
const TOOL = /via Claude Code (\d[\w.+-]*)/;
export function codingToolOf(record: unknown): string | null {
  const run = (record as Partial<RunRecord> | null)?.run;
  const labels = [...(run?.log ?? []).map((e) => e.model).reverse(), ...Object.values(run?.models ?? {})];
  for (const l of labels) { const m = typeof l === "string" ? TOOL.exec(l) : null; if (m) return m[1]!; }
  return null;
}
/** How many of the newest live or recorded runs are read for the AI coding tool's version. */
const TOOL_RUNS = 20;

/** Settings / AI helpers: the trial agents' switches, the one model, and the AI coding tool the newest real runs used. */
export async function adminAgents(ctx: Ctx): Promise<AdminAgentsDto> {
  requireAppAdmin(ctx);
  const x = await db.transaction((tx) => latestOrgPolicy(tx));
  const spaceIds = await aidlcSpaceIds();
  const runs = spaceIds.length
    ? await withSpace({ spaceIds, userId: ctx.user.id }, (tx) => tx.select({ record: r.record, at: r.updatedAt }).from(r)
      .where(and(inArray(r.spaceId, spaceIds), inArray(r.source, [...COUNTED_SOURCES]))).orderBy(desc(r.updatedAt), desc(r.id)).limit(TOOL_RUNS))
    : [];
  const seen = runs.map((y) => ({ version: codingToolOf(y.record), seenAt: y.at.toISOString() })).find((y) => y.version);
  return { version: x?.version ?? null, agentsOff: rulesOf(x).agentsOff as AdminAgentsDto["agentsOff"], model: AGENT_MODEL, codingTool: seen ? { version: seen.version!, seenAt: seen.seenAt } : null };
}

/** Turns one trial agent on or off in every project (decision 26, Q36): new requests only; a running one keeps its team. */
export async function switchAdminAgent(ctx: Ctx, b: AdminAgentBody): Promise<AdminAgentsDto> {
  requireAppAdmin(ctx);
  await saveVersion(ctx, b.baseVersion, (now) => ({ ...now, agentsOff: b.on ? now.agentsOff.filter((a) => a !== b.agent) : [...new Set([...now.agentsOff, b.agent])].sort() }),
    () => ({ action: "aidlc.agent_switch", target: target(b.baseVersion), after: { agent: b.agent, on: b.on } }));
  return adminAgents(ctx);
}
