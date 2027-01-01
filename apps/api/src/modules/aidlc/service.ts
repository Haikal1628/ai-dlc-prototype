import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, asc, count, desc, eq, exists, gt, gte, inArray, isNotNull, isNull, like, max, ne, not, notInArray, or, sql } from "drizzle-orm";
import { kindWanted } from "@starterkit/shared/aidlc/build-words";
import { BUILD_NAMES, isBuildWith, type BuildWith } from "@starterkit/shared/aidlc/build-with";
import { AIDLC_SEARCH_MAX } from "@starterkit/shared/aidlc/search";
import type { AidlcSearchDto, AidlcSearchQuery, AidlcOrgKillDto, RunSource, AidlcDecisionBody, AidlcPathBody, AidlcReviewBody, AidlcStopBody, AidlcReopenBody, AidlcReleaseAgainBody, AidlcTryAgainBody, AidlcDecisionListQuery, AidlcDecisionPage, AidlcHomeQuery, AidlcRequestListQuery, AidlcRequestPage, ImportAidlcRunBody, AidlcActivityListQuery, AidlcEventListQuery, AidlcProjectDto, AidlcRunListQuery, KillSwitchBody, SubmitAidlcRunAnswer, SubmitAidlcRunBody, UpdateAidlcProjectBody } from "@starterkit/shared/contracts/aidlc";
import { projectGap, projectProblem, rolesAt, viewerCode, viewerFor, type Act, type Project as Team } from "@starterkit/shared/aidlc/members";
import {
  ENDED_STAGES,
  blockCode, blockText, type BlockCode,
  APPLYING_PROBLEM, POLICY, answerQuestion, limits, status, waitingOn, decideG1, decideG2, decideG3, decideRollback, decideParked, decisionProblem, deploySha, humanReview, newRun, pathChangeProblem, stopProblem, stopRun, reopenSeat, reopenProblem, reopenRun, decideReleaseAgain, checkAgain, checkAgainProblem, checkAgainSeat, releaseAgainProblem, releaseSeat, releaseStands, newerLive, resumesRelease, upgradeToFull, runCost, type Policy, type RunState, type Viewer,
} from "@starterkit/shared/aidlc/run";
import type { SecurityFixes } from "@starterkit/shared/aidlc/security-check";
import { noDeadline } from "@starterkit/shared/aidlc/due";
import type { LiveCheck } from "@starterkit/shared/aidlc/live-check";
import { AIDLC_SPACE_ROLES, projectFrom, projectRolesOf } from "@starterkit/shared/aidlc/space-roles";
import { jakartaDayStart } from "@starterkit/shared/aidlc/caps";
import { homeSummary, type HomeRun } from "@starterkit/shared/aidlc/home";
import { DECISION_KINDS, STATUS_STAGES, decisionWaits, listRun, requestStatus, type DecisionWait, type ListProject, type RequestStatus } from "@starterkit/shared/aidlc/lists";
import { g2Checks } from "@starterkit/shared/aidlc/evidence";
import { deployOf } from "@starterkit/shared/aidlc/deploy";
import type { PortClash } from "@starterkit/shared/aidlc/own-ports";
import { EVENT_TITLES } from "@starterkit/shared/aidlc/event-titles";
import { reviewedAs, reviewOpen } from "@starterkit/shared/aidlc/human-review";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { importLog } from "@starterkit/shared/aidlc/recorded";
import { recordWith, requestRecord, withoutOpen, type RunRecord } from "@starterkit/shared/aidlc/store";
import { recommend } from "@starterkit/shared/aidlc/recommend";
import { isSuperadmin, SUPERADMIN_ROLE } from "@starterkit/shared/permissions";
import { db, type InTx } from "../../kernel/db";
import { ApiError, notFound } from "../../kernel/errors";
import { boss, enqueue, QUEUES } from "../../kernel/jobs";
import { log } from "../../kernel/log";
import { likeEscape, one, pageQuery, pageRegistry, sortSql } from "../../kernel/pagination";
import { recordActivity } from "../audit";
import { currentMutationActor, type Ctx } from "../auth";
import { fullSpaceAccess, isSpaceArchived, memberships, spaceAccessById, spaceAccessOf, spaceMembers, spaces as spaceTable, withSpace } from "../spaces";
import { users } from "../users";
import { aidlcConfig } from "../../kernel/config";
import { prepareRoot, resolveRepo } from "./repos";
import { agentsFor, areasFor, latestOrgPolicy, type OrgPolicy, orgPoliciesOf, orgVersionName, policyFor } from "./org-policy";
import { aheadOf, AI_STOPPED_QUEUED, conditionalAgents, holdersOf, laneOf, nextInLine, projectAgents, queuedAtOf, queuedForAi, queueFullIn, SETTINGS_DEFAULTS, type SlotRun, usesFigma, WHOLE_APP } from "./rules";
import { recordDecision } from "./decisions";
import { delegationsIn } from "./delegations";
import { aidlcActivity as act, aidlcOrg as org, aidlcArtifacts, aidlcParts, aidlcDecisions as d, aidlcProjects as p, aidlcRunEvents as ev, aidlcRuns as r, aidlcSecurityChecks as checks } from "./schema";
import { attachToRun } from "./attachments";
import { drawnSince, mergeOf, planDesign, projectFigma } from "./designs";
import { planCheck, planProgress, planRoles, reopenCheck, suggestedCheck } from "./product";
import { PgRunStore } from "./store";
import { requestArea } from "./parts";
import { lastRunOnMain, readSettings } from "./parts-git";
import { appAdminCaps, appAdminIds, memberFlags, projectSpaces, withAppAdmins } from "./app-admin";
import { isNewApp, type Source } from "./new-project-check";
import { keptReason, refuse } from "./refuse";

/** This repository's root: a target repository must lie outside it (`repoPathProblem`). */
export const APP_ROOT = path.resolve(import.meta.dir, "../../../../..");
/** AIDLC_REPOS_ROOT, else in development the gitignored scratch area (AGENTS §1); none in production. */
export function reposRoot(): string | null {
  const c = aidlcConfig();
  return c.AIDLC_REPOS_ROOT ?? (c.NODE_ENV === "production" ? null : path.join(APP_ROOT, ".superpowers", "scratch"));
}
/** Called once as the API and the worker start. */
export function ensureReposRoot(): void {
  const root = reposRoot(), is = prepareRoot(root, aidlcConfig().NODE_ENV === "production");
  if (is === "made") log.info({ root }, "aidlc: made the folder that AI-DLC projects live in");
  if (is === "missing") log.warn({ root }, "aidlc: the folder that AI-DLC projects live in (AIDLC_REPOS_ROOT) is not there; no project can be made or worked on until it is");
}
/**
 * The project's deploy state (kontrak G3, PRD 8.6 step 3): the PIDs and checkouts of its test and production servers and
 * its `secrets.json`, one folder per project beside the repositories, kept when a run ends, since a release outlives its
 * run. Local only for now (owner, 18 Dec 2026); without a repositories root it is a temporary folder.
 */
export const deployHome = (projectId: string) => path.join(reposRoot() ?? path.join(tmpdir(), "aidlc-worker"), ".aidlc-deploy", projectId);
type Project = typeof p.$inferSelect;
export type Run = typeof r.$inferSelect;

export const inSpace = <T>(ctx: Ctx, f: (tx: InTx) => Promise<T>) => withSpace({ spaceIds: [ctx.space!.id], userId: ctx.user.id }, f);
export const iso = (d: Date) => d.toISOString();
/** The project as answered, with why it may not run now, read from the space's members in the same transaction. */
/** The folder or GitHub address a project's approved changes go to. */
const sentTo = (source: unknown) => { const s = source as { kind: string; path?: string; url?: string } | null; return s?.path ?? s?.url ?? null; };
/** `me`: the caller, for what they may release again; left out where a settings change is answered. */
export async function projectDto(tx: InTx, x: Project, me?: string): Promise<AidlcProjectDto> {
  // The defaults a project's own settings fall back to: the newest ground rules of the organisation (Q12).
  const org = await latestOrgPolicy(tx);
  return {
    id: x.id, name: x.name, repoPath: x.repoPath, slaHours: x.slaHours, live: x.live,
    killed: x.killedAt ? { at: iso(x.killedAt), by: x.killedBy, reason: x.killReason ?? "" } : null,
    notLive: projectGap((await people(tx, x.spaceId)).project),
    settings: { highRiskPaths: x.highRiskPaths, lightMaxFiles: x.lightMaxFiles, lightMaxLines: x.lightMaxLines }, defaults: { ...SETTINGS_DEFAULTS, highRiskPaths: [...areasFor(null, org, [])], ...(org ? { policyVersion: orgVersionName(org.version), lightMaxFiles: org.lightMaxFiles, lightMaxLines: org.lightMaxLines } : {}) },
    agentRoles: projectAgents(conditionalAgents(x)),
    orgAgentsOff: projectAgents(org?.agentsOff ?? []),
    setup: { state: x.setup as AidlcProjectDto["setup"]["state"], error: x.setupError, reason: keptReason(x.setupError), source: (x.setupSource as { kind: AidlcProjectDto["setup"]["source"] } | null)?.kind ?? null, sentTo: sentTo(x.setupSource) },
    figma: { ...(await projectFigma(tx, x)), beforePlan: await notBuiltYet(tx, x) },
    archived: await isSpaceArchived(tx, x.spaceId),
    portClash: clashShown(x),
    liveApp: await liveAppOf(tx, x),
    buildWith: (await notBuiltYet(tx, x)) ? { chosen: (await chosenBuild(tx, x))?.kind ?? null } : null,
    ...(me ? { releasable: await releasableOf(tx, x, me) } : {}),
    createdAt: iso(x.createdAt),
  };
}
/** The question a new project's ports ask (PRD 19.6 R-4), until it is answered or a version of it went live. */
export const portClashIn = (x: Project): PortClash | null =>
  x.setup === "ready" && !liveSlot(x.id) ? (x.setupSource as { portClash?: PortClash | null } | null)?.portClash ?? null : null;
const clashShown = (x: Project): AidlcProjectDto["portClash"] => { const c = portClashIn(x); return c && { port: c.port, project: c.project.name, ...c.own }; };
/** A run list row: the record's triage, status, limits against the project's policy and the role it waits on (PRD 12.4). */
const row = (policy: Policy) => (x: Run) => {
  const run = (x.record as RunRecord).run;
  return {
    id: x.id, number: x.number, title: x.title, requester: x.requester, stage: x.stage, source: x.source as RunSource, seq: x.seq, createdAt: iso(x.createdAt), updatedAt: iso(x.updatedAt),
    path: run.triage?.path ?? null, risk: run.triage?.risk ?? null, status: status(run).kind, limits: limits(run, policy), rules: { ci: policy.ci, rework: policy.rework, replan: policy.replan }, waitingOn: waitingOn(run),
  };
};
const target = (x: Project) => ({ type: "aidlc_project", id: x.id, label: x.name });

/**
 * The actor of a settings change, read inside the transaction (AGENTS §12): a live session, `aidlc.manage` in this space
 * now (a role removed meanwhile counts), a space that is not archived. The kill switch asks `aidlc.kill` (PRD 0.84), parts
 * `aidlc.parts` (PRD 0.85).
 */
export async function manager(tx: InTx, ctx: Ctx, perm: "aidlc.manage" | "aidlc.kill" | "aidlc.parts" = "aidlc.manage", o: { archivedToo?: boolean } = {}): Promise<Ctx> {
  const actor = await currentMutationActor(tx, ctx, null, "request");
  const access = actor.user.roles.includes(SUPERADMIN_ROLE) ? await fullSpaceAccess(tx) : await spaceAccessOf(tx, actor.user.id, ctx.space!.id);
  // Q17: the app's Admin holds the AI-DLC capabilities in every AI-DLC space, read again here like the space roles.
  if (!access.can.has(perm) && !(await appAdminCaps(actor.user, ctx.space!.id)).has(perm)) throw new ApiError("forbidden");
  if (!o.archivedToo && (await isSpaceArchived(tx, ctx.space!.id))) throw new ApiError("space_archived");
  return actor;
}
export async function projectRow(tx: InTx, spaceId: string, lock = false): Promise<Project> {
  const q = tx.select().from(p).where(eq(p.spaceId, spaceId));
  const [x] = lock ? await q.for("update") : await q;
  if (!x) throw notFound("AI-DLC project");
  return x;
}

export function projectOf(ctx: Ctx) {
  return inSpace(ctx, async (tx) => projectDto(tx, await projectRow(tx, ctx.space!.id), ctx.user.id));
}

export function updateProject(ctx: Ctx, b: UpdateAidlcProjectBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    const now: Record<keyof UpdateAidlcProjectBody, unknown> = {
      name: x.name, slaHours: x.slaHours, highRiskPaths: x.highRiskPaths, lightMaxFiles: x.lightMaxFiles, lightMaxLines: x.lightMaxLines,
      agentRoles: projectAgents(conditionalAgents(x)), figma: x.figma,
    };
    if (b.agentRoles) b = { ...b, agentRoles: projectAgents(b.agentRoles) };
    const keys = (Object.keys(b) as (keyof UpdateAidlcProjectBody)[]).filter((k) => b[k] !== undefined && JSON.stringify(b[k]) !== JSON.stringify(now[k]));
    if (!keys.length) return projectDto(tx, x);
    const before = Object.fromEntries(keys.map((k) => [k, now[k]])), after = Object.fromEntries(keys.map((k) => [k, b[k]]));
    const [y] = await tx.update(p).set(after as UpdateAidlcProjectBody).where(eq(p.id, x.id)).returning();
    await recordActivity(tx, actor, { action: "aidlc.project_update", target: target(x), before, after });
    return projectDto(tx, y!);
  });
}

/**
 * The kill switch (PRD §4.3): on, no agent step runs in this project until it is turned off; a run under way parks, a new
 * request waits and starts on its own once both switches are off (`wakeWaiting`, right away and again every minute).
 */
export async function setKillSwitch(ctx: Ctx, b: KillSwitchBody) {
  const out = await inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx, "aidlc.kill");
    const x = await projectRow(tx, ctx.space!.id, true);
    if (Boolean(x.killedAt) === b.on) return projectDto(tx, x);
    const set = b.on ? { killedAt: new Date(), killedBy: actor.user.id, killReason: b.reason } : { killedAt: null, killedBy: null, killReason: null };
    const [y] = await tx.update(p).set(set).where(eq(p.id, x.id)).returning();
    await recordActivity(tx, actor, { action: b.on ? "aidlc.kill" : "aidlc.kill_lift", target: target(x), after: { reason: b.reason } });
    return projectDto(tx, y!);
  });
  if (!b.on) await wakeSoon({ projectId: out.id });
  return out;
}

/** The organisation's kill switch as a reader sees it (Q4); `canChange` for the app's Admins (PRD 4.2). */
async function orgKillDto(tx: InTx, roles: readonly string[]): Promise<AidlcOrgKillDto> {
  const [o] = await tx.select().from(org);
  const on = Boolean(o?.killedAt);
  const [by] = on && o!.killedBy ? await tx.select({ name: users.name }).from(users).where(eq(users.id, o!.killedBy)) : [];
  return { on, at: on ? o!.killedAt!.toISOString() : null, byName: on ? by?.name ?? null : null, reason: on ? o!.killReason : null, canChange: isAppAdmin(roles) };
}
/** Is the organisation's kill switch on, and why (the worker and a new request read it). */
export async function orgKilled(tx: InTx): Promise<{ reason: string } | null> {
  const [o] = await tx.select({ at: org.killedAt, reason: org.killReason }).from(org);
  return o?.at ? { reason: o.reason ?? "" } : null;
}
/**
 * The runs sent while AI was stopped (Q4, PRD §4.3): each waits, not parked, until its project's switch and the
 * organisation's are both off; then it is woken, in the order requests came, and the turn rules (PRD 1.08) decide which
 * works. A run whose last step failed for good is left to `stuckSweep`. The worker runs this every minute and a switch
 * turned off runs it at once, so a crash in between loses none; waking twice sends one job (one queued per run). A plan sent
 * with its new project waits the same way until that project's folder is made (`setupProjectJob`).
 */
export async function wakeWaiting(on: typeof db = db, only?: { projectId: string }): Promise<string[]> {
  if (await on.transaction((tx) => orgKilled(tx))) return [];
  // An archived space starts nothing (its project's switch can no longer be changed either).
  const ids = (await on.select({ id: spaceTable.id }).from(spaceTable).where(ne(spaceTable.status, "archived"))).map((x) => x.id);
  if (!ids.length) return [];
  const rows = await withSpace({ spaceIds: ids, userId: null }, (tx) => tx.select({ id: r.id, spaceId: r.spaceId, record: r.record }).from(r).innerJoin(p, eq(p.id, r.projectId))
    .where(and(inArray(r.spaceId, ids), eq(r.stage, "intake"), ne(r.source, "recorded"), isNull(p.killedAt), eq(p.setup, "ready"), only ? eq(p.id, only.projectId) : undefined)).orderBy(r.createdAt, r.number), on);
  const q = await boss();
  const woken: string[] = [];
  for (const x of rows) {
    const run = (x.record as RunRecord).run;
    // Every run whose start is still pending, Queued or not (review C1: one queued the usual way may have taken a free turn
    // while AI was stopped and wait on nobody); the turn rules decide which works, and a duplicate wake is no extra job.
    if (run.applying?.kind !== "start") continue;
    if ((await q.findJobs(QUEUES.aidlcAdvance, { key: x.id })).at(-1)?.state === "failed") continue;
    await enqueue(QUEUES.aidlcAdvance, { spaceId: x.spaceId, runId: x.id }, { key: x.id });
    woken.push(x.id);
  }
  return woken;
}
/** A switch turned off wakes the waiting runs now; a failure here never fails the switch (the minute's sweep catches up). */
async function wakeSoon(only?: { projectId: string }) {
  await wakeWaiting(db, only).catch((e: unknown) => { log.warn({ error: e instanceof Error ? e.name : "unknown" }, "aidlc: waking the runs that waited for AI failed"); return []; });
}
export function orgKillOf(ctx: Ctx) {
  return db.transaction((tx) => orgKillDto(tx, ctx.user.roles));
}
/**
 * Turn the organisation's kill switch on or off (Q4, decision 30), with a reason everyone sees: the app's Admins only (a
 * PRD role, read inside the transaction like the module's other PRD roles), 403 for anyone else. Pressing it into the
 * state it is in changes nothing and logs nothing.
 */
export async function setOrgKill(ctx: Ctx, b: KillSwitchBody) {
  const out = await db.transaction(async (tx) => {
    const actor = await currentMutationActor(tx, ctx, null, "request");
    if (!isAppAdmin(actor.user.roles)) throw refuse("forbidden", "refusal.aiAllAdmin");
    await tx.insert(org).values({ id: true }).onConflictDoNothing();
    const [o] = await tx.select().from(org).for("update");
    if (Boolean(o!.killedAt) !== b.on) {
      await tx.update(org).set(b.on ? { killedAt: new Date(), killedBy: actor.user.id, killReason: b.reason } : { killedAt: null, killedBy: null, killReason: null });
      await recordActivity(tx, actor, { action: b.on ? "aidlc.kill_org" : "aidlc.kill_org_lift", target: { type: "aidlc_org", id: "org", label: "Every project" }, after: { reason: b.reason } });
    }
    return orgKillDto(tx, actor.user.roles);
  });
  if (!b.on) await wakeSoon();
  return out;
}

export function runPage(ctx: Ctx, q: AidlcRunListQuery) {
  return inSpace(ctx, async (tx) => {
    // A space without its project has no runs either; the limits read the project's policy.
    const [x] = await tx.select().from(p).where(eq(p.spaceId, ctx.space!.id));
    const where = and(eq(r.spaceId, ctx.space!.id), q.stage ? inArray(r.stage, q.stage.split(",")) : undefined, q.q ? sql`${r.title} ilike ${"%" + q.q.replace(/[\\%_]/g, "\\$&") + "%"}` : undefined);
    return pageQuery({
      rows: tx.select().from(r).where(where).$dynamic(),
      count: tx.select(one).from(r).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { number: r.number, updatedAt: r.updatedAt }, "-number", r.id),
      query: q,
      map: (y) => y,
      on: tx,
    }).then(async (page) => {
      const org = await orgPoliciesOf(tx, page.items.map(versionOfRun));
      return { ...page, items: page.items.map((y) => row(x ? policyOf(x, org(versionOfRun(y))) : POLICY)(y)) };
    });
  });
}

export async function runRow(tx: InTx, spaceId: string, id: string): Promise<Run> {
  const [x] = await tx.select().from(r).where(and(eq(r.spaceId, spaceId), eq(r.id, id)));
  if (!x) throw notFound("request");
  return x;
}

export async function runDetail(ctx: Ctx, id: string) {
  const [out, repo] = await inSpace(ctx, async (tx) => {
    const x = await runRow(tx, ctx.space!.id, id);
    const noDeploy = x.stage === "merged" && (x.record as RunRecord).run.log.some((e) => e.title === EVENT_TITLES.noDeploy);
    return [await detailFor(tx, ctx, x), noDeploy ? (await projectRow(tx, ctx.space!.id)).repoPath : null] as const;
  });
  // Read from git after the transaction, so a slow disk holds no connection of the pool.
  return repo === null ? out : { ...out, deployReady: await hasDeploy(repo) };
}
/** Whether the project's main holds deploy settings the engine can use; no when its folder can't be read. */
async function hasDeploy(repoPath: string): Promise<boolean> {
  const repo = resolveRepo(repoPath, reposRoot(), APP_ROOT);
  return !("problem" in repo) && deployOf((await readSettings(repo.path))?.raw.deploy)?.ok === true;
}

export function eventPage(ctx: Ctx, id: string, q: AidlcEventListQuery) {
  return inSpace(ctx, async (tx) => {
    const x = await runRow(tx, ctx.space!.id, id);
    const where = eq(ev.runId, x.id);
    return pageQuery({
      rows: tx.select().from(ev).where(where).$dynamic(),
      count: tx.select(one).from(ev).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { seq: ev.seq }, "seq", ev.seq),
      query: q,
      map: (e) => ({ seq: e.seq, at: iso(e.at), event: e.event as Record<string, unknown> }),
      on: tx,
    });
  });
}

/** A run's live activity after `after` (activity.ts), oldest first unless asked otherwise. */
export function activityPage(ctx: Ctx, id: string, q: AidlcActivityListQuery) {
  return inSpace(ctx, async (tx) => {
    const x = await runRow(tx, ctx.space!.id, id);
    // An emptied block is the number a purged run keeps (activity.ts purgeActivity), never shown.
    const where = and(eq(act.runId, x.id), ne(act.block, ""), q.after !== undefined ? gt(act.seq, q.after) : undefined, q.actor ? eq(act.actor, q.actor) : undefined);
    return pageQuery({
      rows: tx.select().from(act).where(where).$dynamic(),
      count: tx.select(one).from(act).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { seq: act.seq }, "seq", act.seq),
      query: q,
      map: (b) => ({ seq: b.seq, at: iso(b.at), actor: b.actor, block: b.block }),
      on: tx,
    });
  });
}

// ---------------------------------------------------------------- requests and decisions (WB 4b)

/** A run's rules: the organisation's version it was created under (Q12, `org-policy.ts`) with the project's own settings. */
export const policyOf = (x: Project, org: OrgPolicy | null): Policy => policyFor(x, org);
/** The `policyVersion` a run was created under. */
const versionOfRun = (x: Run) => (x.record as RunRecord).run.policyVersion;

/**
 * The space's active members with their AI-DLC roles, as the shared rules read them (`person` = user id), and their names,
 * so a refusal names people, never ids.
 */
export async function people(tx: InTx, spaceId: string, adminsOf = appAdminIds) {
  const rows = await tx.select({ userId: spaceMembers.userId, role: spaceMembers.role, name: users.name }).from(spaceMembers)
    .innerJoin(users, eq(users.id, spaceMembers.userId)).where(and(eq(spaceMembers.spaceId, spaceId), eq(users.isActive, true)));
  const roles = new Map<string, string[]>(), names = new Map<string, string>();
  for (const m of rows) { roles.set(m.userId, [...(roles.get(m.userId) ?? []), m.role]); names.set(m.userId, m.name); }
  // Q17: the app's Admins decide in every project (PRD 4.3), with no project row; the rules read them as "Admin".
  const admins = await adminsOf(tx);
  if (admins.some((id) => !names.has(id))) for (const u of await tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, admins))) names.set(u.id, u.name);
  // The roles lent in away periods (PRD 4.4) decide like the lender's; rolesAt bounds them by period and membership.
  const flags = await memberFlags(tx, [spaceId]);
  const base = withAppAdmins(projectFrom([...roles].map(([userId, keys]) => ({ userId, roles: keys, ...flags.get(`${spaceId}:${userId}`) }))), admins);
  const project = { ...base, delegations: (await delegationsIn(tx, [spaceId])).get(spaceId) ?? [] };
  /** The message with every member's id replaced by their name. */
  const words = (msg: string) => [...names].reduce((m, [id, name]) => m.replaceAll(id, name), msg);
  return { project, words, names };
}

/** A live session, a space that is not archived: the actor of a request or a decision, read inside the transaction. */
export async function member(tx: InTx, ctx: Ctx): Promise<Ctx> {
  const actor = await currentMutationActor(tx, ctx, null, "request");
  if (await isSpaceArchived(tx, ctx.space!.id)) throw new ApiError("space_archived");
  return actor;
}
const runTarget = (x: Run | { id: string; number: number; title: string }) => ({ type: "aidlc_run", id: x.id, label: `#${x.number} ${x.title}` });
/**
 * A run for the outside: its stage is the row's, always. A recorded run whose log shows no stage keeps "intake" inside its
 * record (Stage has no "recorded"); the row says "recorded" and `recorded.reason` says why (design ruling on WB 4c).
 */
function detail(x: Run, policy: Policy) {
  const rec = x.record as RunRecord;
  return { ...row(policy)(x), recorded: rec.recorded ?? null, run: { ...(rec.run as unknown as Record<string, unknown>), stage: x.stage } };
}
const GATES = ["g1", "g2", "g3", "rollback", "answer", "parked"] as const;
/**
 * The caller's side of a run (design ruling on W1): their own roles now and, per gate, the block code the decision route
 * would refuse with, in the route's order (recorded, applying, PRD role, the run's rules). Advisory only: the route
 * checks again under the row lock. A person in a code is named by display name.
 */
function viewerOf(team: Team, names: Map<string, string>, me: string, x: Run, now: number, live: number | null, policy: Policy, release: BlockCode | null, verdict: Verdict | null, archived: boolean) {
  const run = (x.record as RunRecord).run;
  const block = (d: (typeof GATES)[number]): BlockCode | null => {
    if (x.source === "recorded") return { code: "recorded" };
    if (d === "rollback" && run.stage === "live" && live != null && live !== x.number) return { code: "notLatestRelease", run: live };
    // A run that parked with an effect pending (an approved merge when live mode was off) still takes the parked decision.
    if (run.applying && !(run.stage === "parked" && d === "parked")) return { code: "applying" };
    const v = viewerCode(team, me, ACT[d], run, now);
    const c = "code" in v ? v : blockCode(v, run, d, policy);
    return c?.code === "alreadyDecided" ? { ...c, person: names.get(c.person) ?? c.person } : c;
  };
  // Q20: whether the caller may move this light run to the full path now, by the rule the path route checks again.
  const seat = viewerCode(team, me, "g1", run, now);
  const moveFull = x.source !== "recorded" && !run.applying && !("code" in seat) && pathChangeProblem(seat, run, "full") === null;
  // Stopping this one request, by the rule the stop route checks again: a git step waiting for the worker is no reason not to.
  const stop = x.source !== "recorded" && stopProblem(run) === null && !("code" in viewerCode(team, me, "stop", run, now));
  // Opening a closed request again, by the rule the reopen route checks again: whoever could decide it before it was closed.
  const reopen = !archived && x.source !== "recorded" && reopenProblem(run) === null && !("code" in viewerCode(team, me, "parked", reopenSeat(run), now));
  // An app nobody has tried, checked again: whoever gives the final approval, also once it was given.
  const tryAgain = !archived && x.source !== "recorded" && checkAgainProblem(run) === null && !("code" in viewerCode(team, me, "g2", checkAgainSeat(run), now));
  const blocked = Object.fromEntries(GATES.map((d) => [d, block(d)])) as Record<(typeof GATES)[number], BlockCode | null>;
  // PRD 11.1: QA's latest verdict, offered to check to the seat of the final approval while the run stands still (reviewRun checks again).
  const g2 = viewerCode(team, me, "g2", run, now);
  const review = verdict && x.source !== "recorded" && reviewOpen(run) && !("code" in g2) ? { ...verdict, mine: reviewedAs(run, me, verdict.verdictSeq) } : null;
  return { roles: rolesAt(team, me, now), blocked: { ...blocked, release: blocked.g3 ?? release }, moveFull, stop, reopen, tryAgain, review };
}
/** QA's latest verdict on a run: its event's seq in the store (the one a review names) and whether it passed. */
type Verdict = { verdictSeq: number; pass: boolean };
async function lastVerdict(tx: InTx, runId: string): Promise<Verdict | null> {
  const title = sql<string>`${ev.event}->>'title'`;
  const [v] = await tx.select({ seq: ev.seq, title }).from(ev).where(and(eq(ev.runId, runId), like(title, "QA verdict: %"))).orderBy(desc(ev.seq)).limit(1);
  return v ? { verdictSeq: v.seq, pass: v.title === "QA verdict: PASS" } : null;
}
/**
 * The number of the project's run whose release is in production now (kontrak G3 section 3): the latest "G3 released"
 * that stands (`releaseStands`: a rollback puts the release before it back, and one turned back before it began, or asked
 * again since, never took its place). Null when nothing was released. Reads at most 100 releases, newest first: one that
 * far back would be live only after 100 rollbacks in a row.
 */
async function liveRelease(tx: InTx, projectId: string): Promise<number | null> {
  const releases = await tx.select({ id: r.id, number: r.number, stage: r.stage }).from(d).innerJoin(r, eq(r.id, d.runId))
    .where(and(eq(r.projectId, projectId), eq(d.gate, "g3"), eq(d.choice, "release"))).orderBy(desc(d.decidedAt), desc(d.id)).limit(100);
  for (const x of releases) {
    if (x.stage === "live" || x.stage === "releasing") return x.number;
    if (x.stage === "rolledBack") continue;
    const [run] = await tx.select({ record: r.record }).from(r).where(eq(r.id, x.id));
    if (run && releaseStands((run.record as RunRecord).run)) return x.number;
  }
  return null;
}
/** The project's run merged last with a version that can go live (`versionInMain`, read from the events): the only one ever released again. */
async function lastVersion(tx: InTx, projectId: string): Promise<Run | null> {
  const [x] = await tx.select({ run: r }).from(ev).innerJoin(r, eq(r.id, ev.runId))
    .where(and(eq(r.projectId, projectId), ne(r.source, "recorded"), eq(sql`${ev.event}->>'title'`, EVENT_TITLES.merged), isNotNull(sql`${ev.event}->>'version'`), isNull(sql`${r.record}->'run'->'untried'`)))
    .orderBy(desc(ev.at), desc(r.number)).limit(1);
  return x?.run ?? null;
}
/**
 * The version in main that waits for nothing but a release (PRD 19.6 R-3), and whether this person may ask for it. `unfinished`: this
 * computer's own record still names it as the one in production, so its rollback never ended, whatever was decided since.
 */
async function releasableOf(tx: InTx, x: Project, me: string): Promise<AidlcProjectDto["releasable"]> {
  const last = await lastVersion(tx, x.id), run = last && (last.record as RunRecord).run;
  if (!run || releaseAgainProblem(run)) return null;
  const { project } = await people(tx, x.spaceId);
  const may = !("code" in viewerCode(project, me, "g3", releaseSeat(run), Date.now())) && !(await isSpaceArchived(tx, x.spaceId));
  return { run: last.number, runId: last.id, title: last.title, stage: run.stage as "merged" | "rolledBack" | "rejected" | "killed", ...(run.parkCause === "rollbackFailed" || liveSlot(x.id)?.run === last.number ? { unfinished: true as const } : {}), may };
}
/**
 * Why the project refuses a release now (kontrak G3 section 3), null when it takes one: the kill switch is on, or another
 * run's release or rollback is still changing production. Read under the project row's lock by the decision route, so
 * two releases, or a release and a rollback, never change production at once.
 */
async function releaseBlock(tx: InTx, project: Project, runId: string): Promise<BlockCode | null> {
  return project.killedAt ? { code: "killSwitchOn" } : (await productionBusy(tx, project, runId)) ?? (await newerBlock(tx, project, runId));
}
/** A version merged after this run's is live or being released (`newerLive`): this one does not go over it. */
async function newerBlock(tx: InTx, project: Project, runId: string): Promise<BlockCode | null> {
  const rows = await tx.select({ id: r.id, number: r.number, record: r.record }).from(r).where(and(eq(r.projectId, project.id), ne(r.source, "recorded"), or(eq(r.id, runId), inArray(r.stage, ["live", "releasing"]))));
  const all = rows.map((y) => ({ ...y, run: (y.record as RunRecord).run })), own = all.find((y) => y.id === runId), newer = own && newerLive(all, own.run);
  return newer ? { code: "newerLive", run: newer.number } : null;
}
/**
 * Another run changing production now: one releasing, or the release in production rolling back or parked with its
 * rollback unfinished (production is then unknown until that run is resumed or closed).
 */
async function productionBusy(tx: InTx, project: Project, runId: string): Promise<BlockCode | null> {
  const [releasing] = await tx.select({ number: r.number }).from(r)
    .where(and(eq(r.projectId, project.id), eq(r.stage, "releasing"), ne(r.id, runId))).limit(1);
  if (releasing) return { code: "productionBusy", run: releasing.number };
  const live = await liveRelease(tx, project.id);
  if (live == null) return null;
  const [latest] = await tx.select({ id: r.id, record: r.record }).from(r).where(and(eq(r.projectId, project.id), eq(r.number, live)));
  const run = latest && latest.id !== runId ? (latest.record as RunRecord).run : null;
  return run && (run.applying?.kind === "rollback" || (run.stage === "parked" && run.parkCause === "rollbackFailed")) ? { code: "productionBusy", run: live } : null;
}
const PEOPLE_MAX = 50;
/** A run for the caller: `detail` plus `viewer`, read in the same transaction. */
/** The parts a plan at G1 also changes where another request is at work now, by that part's turn (Q53, PRD 1.10). */
async function busyParts(tx: InTx, x: Run) {
  const also = (x.record as RunRecord).run.alsoAreas ?? [];
  if (!also.length) return [];
  const runs = await slotRuns(tx, x.projectId), held = holdersOf(await slotsOf(tx, x.projectId), runs);
  return also.flatMap((a) => {
    const by = runs.find((y) => y.id === held.get(a.id));
    return by && by.id !== x.id ? [{ part: a.name, run: by.number }] : [];
  });
}
/**
 * What the engine's record on this computer says is live (`Slot`, apps/engine/src/deploy.ts): the run that released it and
 * the process the engine started for it, null when a deploy script put it live. Null: nothing is live, or it can't be read.
 */
export function liveSlot(projectId: string): { run: number; pid: number | null } | null {
  try {
    const s = JSON.parse(readFileSync(path.join(deployHome(projectId), "deploy", "production.json"), "utf8")) as { run?: unknown; sha?: unknown; pid?: unknown };
    return typeof s.run === "number" && s.sha ? { run: s.run, pid: typeof s.pid === "number" ? s.pid : null } : null;
  } catch {
    return null;
  }
}
async function liveAppOf(tx: InTx, x: Project): Promise<AidlcProjectDto["liveApp"]> {
  const slot = liveSlot(x.id);
  const [run] = slot ? await tx.select({ id: r.id }).from(r).where(and(eq(r.projectId, x.id), eq(r.number, slot.run))) : [];
  return slot && run ? { run: slot.run, runId: run.id, ours: slot.pid !== null, check: seenLive(x.liveCheck, slot.run), off: await liveOffOf(tx, x) } : null;
}
async function liveOffOf(tx: InTx, x: Project) {
  return x.liveOff ? { at: x.liveOff.at, byName: (await namesOf(tx, [x.liveOff.by])).get(x.liveOff.by) ?? null, reason: x.liveOff.reason } : null;
}
/** The live run's own part of its page: how its version is doing, who turned it off, and whether the caller may switch it. */
async function liveNow(tx: InTx, ctx: Ctx, x: Project, run: number) {
  const slot = liveSlot(x.id), off = await liveOffOf(tx, x);
  // Turning it on starts something, so never in an archived project (`switchLive`).
  const liveSwitch = slot?.run === run && (off !== null || slot.pid !== null) && ctx.space!.can.has("aidlc.manage") && !(off && (await isSpaceArchived(tx, x.spaceId)));
  return { liveCheck: seenLive(x.liveCheck, run), liveOff: off, liveSwitch };
}
/** How this run's version is doing now; null when the worker has not looked at it yet. */
function seenLive(c: LiveCheck | null, run: number) {
  return c?.run === run ? { ok: c.ok, at: c.at, since: c.since, why: c.why, detail: c.detail, restartedAt: c.restartedAt } : null;
}
async function detailFor(tx: InTx, ctx: Ctx, x: Run) {
  const own = await projectRow(tx, ctx.space!.id); // 404 without a project, as before
  // The persons the log names, for the Stepper's and Activity's faces (Detail run v2): at most PEOPLE_MAX, gone accounts left out.
  const named = [...new Set((x.record as RunRecord).run.log.map((e) => e.person).filter((p): p is string => !!p && UUID.test(p)))].slice(0, PEOPLE_MAX);
  const [{ project, names }, { waitingFor }, asked, live, verdict, archived] = await Promise.all([
    people(tx, ctx.space!.id), whoDecides(tx, ctx.user.id, [{ run: x, project: own }]), namesOf(tx, [x.requester, ...named]), x.stage === "live" || x.stage === "g3" ? liveRelease(tx, own.id) : null,
    lastVerdict(tx, x.id), isSpaceArchived(tx, ctx.space!.id),
  ]);
  const release = x.stage === "g3" ? await releaseBlock(tx, own, x.id) : null;
  const policy = policyOf(own, (await orgPoliciesOf(tx, [versionOfRun(x)]))(versionOfRun(x)));
  // Who may read a check (security-checks.ts): everyone who sees its project; one without a project, who started it and an Admin.
  const from = (x.record as RunRecord).run.fixes?.check;
  const [check] = from ? await tx.select({ spaceId: checks.spaceId, startedBy: checks.startedBy }).from(checks).where(eq(checks.id, from)) : [];
  // The version a failed release puts back, for the G3 card ("If it fails after release", PRD 8.6).
  const [before] = x.stage === "g3" && live != null
    ? await tx.select({ record: r.record }).from(r).where(and(eq(r.projectId, own.id), eq(r.number, live))) : [];
  return {
    ...detail(x, policy), viewer: viewerOf(project, names, ctx.user.id, x, Date.now(), live, policy, release, verdict, archived), waitingFor: waitingFor.get(x.id) ?? null,
    requesterName: asked.get(x.requester) ?? null,
    ...(x.pushAsked ? { pushing: x.pushAsked } : {}),
    ...(x.stage === "g3" ? { production: before ? { run: live!, sha: deploySha((before.record as RunRecord).run) } : null } : {}),
    ...(x.stage === "live" && live === x.number ? await liveNow(tx, ctx, own, x.number) : {}),
    ...(from ? { checkOpen: check !== undefined && (check.spaceId !== null || check.startedBy === ctx.user.id || isAppAdmin(ctx.user.roles)) } : {}),
    ...(x.stage === "g1" ? { alsoChanges: await busyParts(tx, x) } : {}),
    people: Object.fromEntries(named.flatMap((p) => (asked.has(p) ? [[p, asked.get(p)!]] : []))),
  };
}

/** The project's runs as the turn rules read them (Q1): recorded runs never work, so they never take a turn. */
export async function slotRuns(tx: InTx, projectId: string): Promise<SlotRun[]> {
  const parts = await partKeys(tx, projectId);
  const rows = await tx.select({ id: r.id, number: r.number, stage: r.stage, record: r.record }).from(r)
    .where(and(eq(r.projectId, projectId), ne(r.source, "recorded"), notInArray(r.stage, [...ENDED_STAGES])));
  return rows.map((x) => {
    const run = (x.record as RunRecord).run;
    return { id: x.id, number: x.number, stage: x.stage as SlotRun["stage"], queuedAt: queuedAtOf(run), lane: laneOf(run, parts) };
  });
}
/** Each lane's turn (PRD 1.08): the whole app's on the project row, each part's on its own row. */
export async function slotsOf(tx: InTx, projectId: string): Promise<Record<string, string | null>> {
  const [x] = await tx.select({ slot: p.slotRunId }).from(p).where(eq(p.id, projectId));
  const parts = await tx.select({ key: aidlcParts.key, slot: aidlcParts.slotRunId }).from(aidlcParts).where(eq(aidlcParts.projectId, projectId));
  // A part saved before WHOLE_APP was refused as a key is read as the whole app: it never hides the whole app's turn.
  return { ...Object.fromEntries(parts.filter((y) => y.key !== WHOLE_APP).map((y) => [y.key, y.slot])), [WHOLE_APP]: x?.slot ?? null };
}
/**
 * Gives a lane's turn to a run, or frees it (null). Under the project row's lock, the one saving the parts takes: a part's
 * turn is never written to a row that a save is replacing (`saveParts` carries each part's turn to its new row).
 */
export async function setSlot(tx: InTx, projectId: string, lane: string, runId: string | null): Promise<boolean> {
  await tx.select({ id: p.id }).from(p).where(eq(p.id, projectId)).for("update");
  // False when the part is gone (removed since the turn was decided): the caller decides again.
  if (lane === WHOLE_APP) return (await tx.update(p).set({ slotRunId: runId }).where(eq(p.id, projectId)).returning({ id: p.id })).length > 0;
  return (await tx.update(aidlcParts).set({ slotRunId: runId }).where(and(eq(aidlcParts.projectId, projectId), eq(aidlcParts.key, lane))).returning({ id: aidlcParts.id })).length > 0;
}
const partKeys = async (tx: InTx, projectId: string) => (await tx.select({ key: aidlcParts.key }).from(aidlcParts).where(eq(aidlcParts.projectId, projectId))).map((x) => x.key);

/**
 * Submit a request (FR-UI-01): the signed-in user is the requester and must hold Requester or Owner in this project; the
 * run is numbered under the project row's lock, written with its branch still to create (`requestRecord`), and the worker
 * is queued in the same transaction.
 */
/** New project (F-A5): nothing but the setup job touches a project's folder while it is pending or failed. */
export function setupBlocks(x: { setup: string }): void {
  if (x.setup === "pending") throw refuse("invalid_state", "refusal.setupPending");
  if (x.setup === "failed") throw refuse("invalid_state", "refusal.setupFailed");
}

/** The caller may send a request in this space (and so attach files to one): a member whose role and flags allow it. */
export async function mayRequest(tx: InTx, ctx: Ctx): Promise<{ actor: Ctx; project: Awaited<ReturnType<typeof people>>["project"]; words: Awaited<ReturnType<typeof people>>["words"] }> {
  const actor = await member(tx, ctx);
  const { project, words } = await people(tx, ctx.space!.id);
  const now = Date.now();
  const v = viewerFor(project, actor.user.id, "request", newRun({ id: 0, title: "", text: "", requester: "", at: now }), now);
  if (typeof v === "string") throw new ApiError("forbidden", words(v));
  return { actor, project, words };
}

/** Whether a request's change is in the app already, also one that stopped or ended after that: the project is no new app any more. */
export const BUILT: readonly string[] = ["merged", "staging", "g3", "releasing", "live", "rolledBack"], ENDED = ["parked", "rejected", "killed"];
/** A new app with nothing in it yet (a product plan is documents, not the app): a request's design comes before the code and is approved with the plan (step 6). */
export async function notBuiltYet(tx: InTx, x: Project): Promise<boolean> {
  if (x.setupSource === null || !isNewApp(x.setupSource as Source)) return false;
  const [built] = await tx.select({ id: r.id }).from(r).where(and(eq(r.projectId, x.id), isNull(r.product), inArray(r.stage, [...BUILT]))).limit(1);
  // An ended request may have been added to the app first; only its log says so.
  return !built && !(await tx.select({ record: r.record }).from(r).where(and(eq(r.projectId, x.id), isNull(r.product), inArray(r.stage, ENDED)))).some((e) => mergeOf((e.record as { run: RunState }).run));
}
/**
 * What a new app is built with; null: nobody chose yet. A product plan still at work says it first, then the newest request that was not
 * closed, then the plan that was approved: what a person changed after that plan holds. `but`: a request left out, and the approved plan
 * with it, so that choice can still be changed while nothing is built.
 */
async function chosenBuild(tx: InTx, x: Project, but?: string): Promise<{ kind: BuildWith; number: number } | null> {
  const said = sql<string | null>`${r.record}->'run'->>'buildWith'`, agreed = and(isNotNull(r.product), inArray(r.stage, [...BUILT]))!;
  const [one] = await tx.select({ kind: said, number: r.number }).from(r).where(and(eq(r.projectId, x.id), isNotNull(said), notInArray(r.stage, ["rejected", "killed"]), but ? and(ne(r.id, but), not(agreed)) : undefined))
    .orderBy(asc(sql`(${agreed})`), desc(isNotNull(r.product)), desc(r.number)).limit(1);
  return isBuildWith(one?.kind) ? { kind: one.kind, number: one.number } : null;
}
/** One answer for a new app: refused when another open request says another kind than this one is about to. Under the project row's lock, as a send. */
async function sameBuild(tx: InTx, x: Project, own: string, kind: BuildWith | undefined, words: "refusal.buildWithOpen" | "refusal.buildWithAnswer" | "refusal.buildWithReopen"): Promise<void> {
  if (!kind || !(await notBuiltYet(tx, x))) return;
  const other = await chosenBuild(tx, x, own);
  if (other && other.kind !== kind) throw refuse("invalid_state", words, { kind: BUILD_NAMES[other.kind], n: String(other.number) });
}
export function submitRun(ctx: Ctx, b: SubmitAidlcRunBody): Promise<SubmitAidlcRunAnswer> {
  return inSpace(ctx, async (tx) => {
    const actor = await member(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    // New project (F-A5): no request starts before its folder is made.
    if (x.setup === "pending") throw refuse("invalid_state", "refusal.setupPendingSend");
    if (x.setup === "failed") throw refuse("invalid_state", "refusal.setupFailed");
    const { made, aiStopped } = await sendRun(tx, actor, x, b);
    return { ...(await detailFor(tx, ctx, made)), aiStopped };
  });
}

/**
 * Writes one request in the caller's transaction, under the project row's lock: who may send it, the turn's line, the run
 * and its activity entry. A project whose folder is still being made takes only its own plan, sent with it (`newProject`);
 * that run gets its job once the folder is there. `fixes`: made from a security report, with the findings it fixes (security-fix.ts).
 */
export async function sendRun(tx: InTx, actor: Ctx, x: Project, b: SubmitAidlcRunBody, fixes?: SecurityFixes): Promise<{ made: Run; aiStopped: "org" | "project" | null }> {
  // AI stopped (Q4, PRD §4.3): the request is still taken; it waits and starts once both switches are off.
  const aiStopped = (await orgKilled(tx)) ? "org" as const : x.killedAt ? "project" as const : null;
  const { project, words } = await people(tx, x.spaceId);
  const now = Date.now();
  const v = viewerFor(project, actor.user.id, "request", newRun({ id: 0, title: "", text: "", requester: "", at: now }), now);
  if (typeof v === "string") throw new ApiError("forbidden", words(v));
  if (projectProblem(project)) throw refuse("invalid_state", "refusal.noOwner");
  // The part of the app read from the request (PRD 0.85): shown on the run, and named to the engine, which resolves it
  // against the repository's settings when the run starts and keeps the Software Engineer inside it (contract 0.79 §3.2).
  // A plan of the product (PRD 19.2) is about the whole app, whatever words its idea holds.
  const org = await latestOrgPolicy(tx), roles = b.product ? planRoles(x, org) : agentsFor(conditionalAgents(x), org);
  if (b.product) await planCheck(tx, x, b.product);
  if (b.productRequest) await suggestedCheck(tx, x, b.productRequest);
  const area = b.product ? null : await requestArea(tx, x.id, `${b.title}\n${b.text}`, b.part);
  // One run works per part, at most 5 wait in each (PRD 1.08); read under the project row's lock, so two sends can't both pass.
  const waiting = await slotRuns(tx, x.id);
  const lane = laneOf({ log: [], ...(area ? { areaId: area } : {}) }, await partKeys(tx, x.id));
  if (queueFullIn(lane, await slotsOf(tx, x.id), waiting)) throw refuse("invalid_state", lane === WHOLE_APP ? "refusal.queueFull" : "refusal.queueFullPart");
  // After every run the project has here and every one its repository brought along (`lastRunOnMain`).
  const [last] = await tx.select({ n: max(r.number) }).from(r).where(eq(r.projectId, x.id));
  const repo = x.setup === "ready" ? resolveRepo(x.repoPath, reposRoot(), APP_ROOT) : null;
  const number = Math.max(last?.n ?? 0, !repo || "problem" in repo ? 0 : await lastRunOnMain(repo.path)) + 1;
  // A new request works under the newest ground rules (Q12) to its end. A plan of the product has its own pictures.
  const figma = !b.product && usesFigma(x, roles);
  const fresh = await notBuiltYet(tx, x), designFirst = figma && fresh;
  // One answer for the whole app (Haikal, 31 Dec 2026): what was chosen before goes along, and another choice beside it is refused.
  if (b.buildWith && !fresh) throw refuse("invalid_state", "refusal.buildWithBuilt");
  // Nobody chose in the form, but the words of the request may: kept, so what comes after this plan is not asked again.
  const before = fresh ? (await chosenBuild(tx, x))?.kind : null, buildWith = before ?? b.buildWith ?? (fresh ? kindWanted(`${b.title}\n${b.text}`) : null);
  if (b.buildWith && buildWith !== b.buildWith) throw refuse("invalid_state", "refusal.buildWithOther", { kind: BUILD_NAMES[buildWith!] });
  const asked = requestRecord({ id: number, title: b.title, text: b.text, requester: actor.user.id, at: now, policy: policyOf(x, org), roles, ...(area ? { area } : {}), ...(designFirst ? { designFirst } : {}), ...(b.product ? { product: b.product } : {}), ...(fixes ? { fixes } : {}), ...(buildWith ? { buildWith } : {}) });
  // Sent while AI is stopped: Queued from the start, in the same transaction, so every page shows it waiting (design).
  const out = aiStopped ? (() => {
    const q = recordWith(asked.record, { ...asked.record.run, log: [...asked.record.run.log, { actor: "Orchestrator", title: "Queued", text: AI_STOPPED_QUEUED, at: now }] });
    return { record: q.record, events: [...asked.events, ...q.events] };
  })() : asked;
  await new PgRunStore({ spaceId: x.spaceId, projectId: x.id, on: tx, source: x.live ? "live" : "simulation" }).create(out.record, out.events);
  const [made] = await tx.select().from(r).where(and(eq(r.projectId, x.id), eq(r.number, number)));
  if (area || figma || b.product || b.productRequest) await tx.update(r).set({ area, figma, product: b.product ?? null, productRequest: b.productRequest ?? null }).where(eq(r.id, made!.id));
  // The sender's staged files become the run's in this transaction (F-A7); the worker copies them before each step.
  await attachToRun(tx, x.spaceId, actor.user.id, made!.id, b.attachments ?? []);
  if (x.setup === "ready") await enqueue(QUEUES.aidlcAdvance, { spaceId: x.spaceId, runId: made!.id }, { key: made!.id, tx });
  await recordActivity(tx, actor, { action: "aidlc.request", target: runTarget(made!), after: { number, title: made!.title, ...(b.product ? { product: b.product } : {}), ...(b.productRequest ? { productRequest: b.productRequest } : {}), ...(fixes ? { securityCheck: fixes.check } : {}), ...(buildWith ? { buildWith } : {}) } });
  return { made: made!, aiStopped };
}

const ACT: Record<AidlcDecisionBody["gate"], Act> = { g1: "g1", g2: "g2", g3: "g3", rollback: "rollback", answer: "answer", parked: "parked" };
/** The shared rule a decision runs, or null when the run's rules refuse it. */
function apply(run: RunState, v: Viewer, b: AidlcDecisionBody, at: number, policy: Policy, design?: string): RunState | null {
  if (b.gate === "g1") return decideG1(run, v, b.choice, b.reason, at, b.version, design);
  if (b.gate === "g2") return decideG2(run, v, b.choice, b.reason, at, policy, b.sha, b.untriedRead);
  if (b.gate === "g3") return decideG3(run, v, b.choice, b.reason, at, policy);
  if (b.gate === "rollback") return decideRollback(run, v, b.reason, at, policy);
  if (b.gate === "answer") return answerQuestion(run, v, b.answer, at);
  return decideParked(run, v, b.choice, b.reason, at);
}

/**
 * A person's decision on a run (G1, G2, an answer, a parked run). Inside one transaction: the run row's lock (of two
 * decisions at once the second reads the first's result), the PRD role (`viewerFor`), the run's rules
 * (`decisionProblem`), then the record and its events, the decision row with what it was bound to, the activity entry,
 * and aidlc.advance for the worker, which applies the git effect (Option A). A decision while an earlier one's effect is
 * pending is refused.
 */
export function decideRun(ctx: Ctx, id: string, b: AidlcDecisionBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await member(tx, ctx);
    // The project row's lock, taken before the run's (as the kill switch takes it): a release, a rollback and a resume that runs one
    // again change production one after another, and the words of a decision may choose what a new app is built with (`sameBuild`),
    // which a send at this moment may choose too.
    const x = await projectRow(tx, ctx.space!.id, true);
    const [locked] = await tx.select().from(r).where(and(eq(r.spaceId, ctx.space!.id), eq(r.id, id))).for("update");
    if (!locked) throw notFound("request");
    const rec = locked.record as RunRecord;
    if (locked.source === "recorded") throw new ApiError("invalid_state", blockText({ code: "recorded" }));
    if (rec.run.applying && !(rec.run.stage === "parked" && b.gate === "parked")) throw new ApiError("invalid_state", APPLYING_PROBLEM);
    // The rules the run was created under (Q12): a later change of the ground rules never reaches it.
    const ruled = policyOf(x, (await orgPoliciesOf(tx, [rec.run.policyVersion]))(rec.run.policyVersion));
    const { project, words } = await people(tx, ctx.space!.id);
    const now = Date.now();
    const v = viewerFor(project, actor.user.id, ACT[b.gate], rec.run, now);
    if (typeof v === "string") throw new ApiError("forbidden", words(v));
    const choice = b.gate === "answer" ? "answer" : b.gate === "rollback" ? "rollback" : b.choice, reason = b.gate === "answer" ? "" : b.reason;
    const bound = b.gate === "g1" ? b.version : b.gate === "g2" ? b.sha : undefined;
    // G3 and a rollback name the version they act on in the decision row: the merged commit, the one on the test server.
    const acted = b.gate === "g3" || b.gate === "rollback" ? deploySha(rec.run) : null;
    const problem = decisionProblem(v, rec.run, b.gate, choice, reason, bound, POLICY, b.gate === "g2" && b.untriedRead);
    // PRD 0.78: no separation of duties, so a run's refusal is never self_approval (the approvals module keeps its own).
    if (problem) throw new ApiError("invalid_state", words(problem));
    if (b.gate === "g3" && b.choice === "release") {
      const refused = await releaseBlock(tx, x, locked.id);
      if (refused) throw new ApiError("invalid_state", blockText(refused));
    }
    if (b.gate === "parked" && b.choice === "resume" && resumesRelease(rec.run)) {
      const newer = await newerBlock(tx, x, locked.id);
      if (newer) throw new ApiError("invalid_state", blockText(newer));
    }
    if (b.gate === "parked" && b.choice !== "close" && rec.run.parkCause === "rollbackFailed") {
      const busy = await productionBusy(tx, x, locked.id);
      if (busy) throw new ApiError("invalid_state", blockText(busy));
    }
    if (b.gate === "rollback" && rec.run.stage === "live") {
      // Only the release in production now (kontrak G3 section 3): a newer one would be taken out unseen.
      const live = await liveRelease(tx, x.id);
      const there = liveSlot(x.id)?.run ?? live;
      for (const run of [live, there]) if (run != null && run !== locked.number) throw new ApiError("invalid_state", blockText({ code: "notLatestRelease", run }));
    }
    // What the card showed, worked out again from the run as it stood before the decision (decision 24); the G2 checks
    // are not on the run yet, so G2 has none (fail closed).
    // G2's checks as the card shows them (web g2-model): the last logged evidence, else none, so no recommendation (Q7).
    const evidence = b.gate === "g2" ? rec.run.log.findLast((e) => e.evidence)?.evidence : undefined;
    const recommended = b.gate === "g3" || b.gate === "rollback" ? null : recommend({ gate: b.gate, run: rec.run, checks: evidence ? g2Checks(evidence) : null, files: evidence?.files.length, policy: ruled })?.choice ?? null;
    // An answer followed the AI when it is the option the question suggested (pesanan C2); none suggested: not known.
    const asked = rec.run.question, hinted = asked?.suggested !== undefined ? asked.options[asked.suggested] : undefined;
    const followed = b.gate === "answer" ? (hinted !== undefined ? b.answer.trim() === hinted : null) : undefined;
    // A new app's plan is approved with its design, the one the person saw; asking for changes or rejecting never waits for it.
    const plan = b.gate === "g1" && b.choice === "approve" ? await planDesign(tx, locked) : null, design = plan?.design;
    if (plan && design?.state !== "done") throw refuse("invalid_state", "refusal.designNotReady");
    if (plan && b.gate === "g1" && b.design !== design!.id) throw refuse("invalid_state", "refusal.designChanged");
    const run = apply(rec.run, v, b, now, ruled, design?.version ?? undefined);
    if (!run) throw refuse("invalid_state", "refusal.decideNotNow");
    if (run.buildWith !== rec.run.buildWith) await sameBuild(tx, x, locked.id, run.buildWith, b.gate === "answer" ? "refusal.buildWithAnswer" : "refusal.buildWithOpen");
    const out = recordWith(rec, run);
    await new PgRunStore({ spaceId: ctx.space!.id, projectId: x.id, on: tx }).save(out.record, out.events, rec.seq);
    // What is put back is to run, also when a person had turned the live app off before (`switchLive`). A release says so once
    // nothing stands in its way (`onRelease` in the worker): one turned back leaves the app off.
    if (x.liveOff && (b.gate === "rollback" || (b.gate === "parked" && b.choice !== "close" && rec.run.parkCause === "rollbackFailed")))
      await tx.update(p).set({ liveOff: null }).where(eq(p.id, x.id));
    await recordDecision(tx, {
      spaceId: ctx.space!.id, runId: locked.id, events: out.events, fallbackSeq: out.record.seq, gate: b.gate, choice, personId: actor.user.id,
      role: v.role, boundTo: bound ?? acted ?? null, designId: design?.id ?? null, reason, recommended, ...(followed !== undefined ? { followed } : {}),
    });
    await enqueue(QUEUES.aidlcAdvance, { spaceId: ctx.space!.id, runId: locked.id }, { key: locked.id, tx });
    await recordActivity(tx, actor, { action: "aidlc.decide", target: runTarget(locked), after: { gate: b.gate, choice, role: v.role, boundTo: bound ?? acted ?? null, ...(design ? { design: design.version } : {}), reason } });
    const [after] = await tx.select().from(r).where(eq(r.id, locked.id));
    return detailFor(tx, ctx, after!);
  });
}

/**
 * Q20 (PRD §5.2): an Owner moves a light run up to the full path (Planner, then G1); nobody moves one down. The same
 * order as a decision: the run row's lock, the PRD seat as at G1 (the requester, a Product Owner or an Admin), the run's
 * rule (`pathChangeProblem`), the record and its events, the activity entry and aidlc.advance for the worker.
 */
export function moveToFull(ctx: Ctx, id: string, b: AidlcPathBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await member(tx, ctx);
    // The project's lock first, as a send takes it: the words may choose what a new app is built with (`sameBuild`).
    const x = await projectRow(tx, ctx.space!.id, true);
    const [locked] = await tx.select().from(r).where(and(eq(r.spaceId, ctx.space!.id), eq(r.id, id))).for("update");
    if (!locked) throw notFound("request");
    const rec = locked.record as RunRecord;
    if (locked.source === "recorded") throw new ApiError("invalid_state", blockText({ code: "recorded" }));
    if (rec.run.applying) throw new ApiError("invalid_state", APPLYING_PROBLEM);
    const { project, words } = await people(tx, ctx.space!.id);
    const now = Date.now();
    const v = viewerFor(project, actor.user.id, "g1", rec.run, now);
    if (typeof v === "string") throw new ApiError("forbidden", words(v));
    const problem = pathChangeProblem(v, rec.run, b.to);
    if (problem) throw new ApiError(/^Only an Owner/.test(problem) ? "forbidden" : "invalid_state", words(problem));
    const run = upgradeToFull(rec.run, v, b.reason, now);
    if (!run) throw refuse("invalid_state", "refusal.pathNotNow");
    if (run.buildWith !== rec.run.buildWith) await sameBuild(tx, x, locked.id, run.buildWith, "refusal.buildWithOpen");
    const out = recordWith(rec, run);
    await new PgRunStore({ spaceId: ctx.space!.id, projectId: x.id, on: tx }).save(out.record, out.events, rec.seq);
    await enqueue(QUEUES.aidlcAdvance, { spaceId: ctx.space!.id, runId: locked.id }, { key: locked.id, tx });
    await recordActivity(tx, actor, { action: "aidlc.path_full", target: runTarget(locked), after: { to: b.to, role: v.role, reason: b.reason } });
    const [after] = await tx.select().from(r).where(eq(r.id, locked.id));
    return detailFor(tx, ctx, after!);
  });
}

/**
 * Stops one request (PRD 1.34): whoever sent it, a Product Owner or an Admin. The run parks where it is, and the worker,
 * which looks every two seconds, cuts off the agent or the checks at work on it (`movedOn`); its next job gives the run's
 * turn to the one behind it. The same order as a decision; going on or closing it is a decision on a parked run. A git
 * step waiting for the worker (its branch, the test lock) waits on meanwhile.
 */
export function stopRequest(ctx: Ctx, id: string, b: AidlcStopBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await member(tx, ctx);
    const [locked] = await tx.select().from(r).where(and(eq(r.spaceId, ctx.space!.id), eq(r.id, id))).for("update");
    if (!locked) throw notFound("request");
    const x = await projectRow(tx, ctx.space!.id);
    const rec = locked.record as RunRecord;
    if (locked.source === "recorded") throw new ApiError("invalid_state", blockText({ code: "recorded" }));
    const { project, words } = await people(tx, ctx.space!.id);
    const now = Date.now();
    const v = viewerFor(project, actor.user.id, "stop", rec.run, now);
    if (typeof v === "string") throw new ApiError("forbidden", words(v));
    const problem = stopProblem(rec.run);
    if (problem) throw new ApiError("invalid_state", problem);
    const run = stopRun(rec.run, v, b.reason, now, rec.open);
    if (!run) throw refuse("invalid_state", "refusal.stopNotNow");
    const out = recordWith({ ...rec, ...withoutOpen(rec) }, run);
    await new PgRunStore({ spaceId: ctx.space!.id, projectId: x.id, on: tx }).save(out.record, out.events, rec.seq);
    // The same row as the kill switch of one run, which it is to whoever reads the decisions: a person stopped the AI on it.
    await recordDecision(tx, {
      spaceId: ctx.space!.id, runId: locked.id, events: out.events, fallbackSeq: out.record.seq, gate: "kill", choice: "kill", personId: actor.user.id,
      role: v.role, boundTo: null, reason: b.reason,
    });
    await enqueue(QUEUES.aidlcAdvance, { spaceId: ctx.space!.id, runId: locked.id }, { key: locked.id, tx });
    await recordActivity(tx, actor, { action: "aidlc.stop", target: runTarget(locked), after: { role: v.role, reason: b.reason } });
    const [after] = await tx.select().from(r).where(eq(r.id, locked.id));
    return detailFor(tx, ctx, after!);
  });
}

/**
 * Opens a closed request again (PRD 1.38): whoever could decide it before it was closed (`reopenSeat`). It is paused where it was, with
 * the same ways on, and no agent starts: going on is a decision on a parked run, as before. The same order as a stop. What
 * its branch and folder need is made again by the engine when it goes on (the branch stays when a request is closed).
 */
export function reopenRequest(ctx: Ctx, id: string, b: AidlcReopenBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await member(tx, ctx);
    // The project's lock first, as a send takes it: the plan or the suggested request may be sent again at this moment.
    const x = await projectRow(tx, ctx.space!.id, true);
    const [locked] = await tx.select().from(r).where(and(eq(r.spaceId, ctx.space!.id), eq(r.id, id))).for("update");
    if (!locked) throw notFound("request");
    const rec = locked.record as RunRecord;
    if (locked.source === "recorded") throw new ApiError("invalid_state", blockText({ code: "recorded" }));
    const { project, words } = await people(tx, ctx.space!.id);
    const now = Date.now();
    const v = viewerFor(project, actor.user.id, "parked", reopenSeat(rec.run), now);
    if (typeof v === "string") throw new ApiError("forbidden", words(v));
    const problem = reopenProblem(rec.run);
    if (problem) throw new ApiError("invalid_state", problem);
    await reopenCheck(tx, x, locked);
    await sameBuild(tx, x, locked.id, rec.run.buildWith, "refusal.buildWithReopen");
    const run = reopenRun(rec.run, v, b.reason, now);
    if (!run) throw refuse("invalid_state", "refusal.reopenNotNow");
    const out = recordWith(rec, run);
    await new PgRunStore({ spaceId: ctx.space!.id, projectId: x.id, on: tx }).save(out.record, out.events, rec.seq);
    await recordDecision(tx, {
      spaceId: ctx.space!.id, runId: locked.id, events: out.events, fallbackSeq: out.record.seq, gate: "parked", choice: "reopen", personId: actor.user.id,
      role: v.role, boundTo: null, reason: b.reason,
    });
    await recordActivity(tx, actor, { action: "aidlc.reopen", target: runTarget(locked), after: { role: v.role, reason: b.reason } });
    const [after] = await tx.select().from(r).where(eq(r.id, locked.id));
    return detailFor(tx, ctx, after!);
  });
}

/**
 * Releases the version in main that is not live (PRD 19.6 R-3): its release failed, was cancelled, closed or stopped. Whoever
 * may release it asks; the readiness check and the test server follow, then the release approval as always, and no agent works.
 * Only the version merged last, since it holds every earlier change too. The project's lock first, as a release takes it.
 */
export function releaseAgain(ctx: Ctx, id: string, b: AidlcReleaseAgainBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await member(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    const [locked] = await tx.select().from(r).where(and(eq(r.spaceId, ctx.space!.id), eq(r.id, id))).for("update");
    if (!locked) throw notFound("request");
    const rec = locked.record as RunRecord;
    if (locked.source === "recorded") throw new ApiError("invalid_state", blockText({ code: "recorded" }));
    const { project, words } = await people(tx, ctx.space!.id);
    const now = Date.now();
    const v = viewerFor(project, actor.user.id, "g3", releaseSeat(rec.run), now);
    if (typeof v === "string") throw new ApiError("forbidden", words(v));
    const sha = deploySha(rec.run);
    if (!sha) throw refuse("invalid_state", "refusal.releaseNoVersion");
    if (rec.run.untried) throw refuse("invalid_state", "refusal.releaseUntried");
    const run = decideReleaseAgain(rec.run, v, b.reason, now);
    if (!run) throw refuse("invalid_state", "refusal.releaseNotNow");
    const last = await lastVersion(tx, x.id);
    if (last && last.id !== locked.id) throw refuse("invalid_state", "refusal.releaseNewer", { n: last.number });
    if (x.killedAt || (await orgKilled(tx))) throw new ApiError("invalid_state", blockText({ code: "killSwitchOn" }));
    const out = recordWith(rec, run);
    await new PgRunStore({ spaceId: ctx.space!.id, projectId: x.id, on: tx }).save(out.record, out.events, rec.seq);
    await recordDecision(tx, {
      spaceId: ctx.space!.id, runId: locked.id, events: out.events, fallbackSeq: out.record.seq, gate: "g3", choice: "again", personId: actor.user.id,
      role: v.role, boundTo: sha, reason: b.reason,
    });
    await enqueue(QUEUES.aidlcAdvance, { spaceId: ctx.space!.id, runId: locked.id }, { key: locked.id, tx });
    await recordActivity(tx, actor, { action: "aidlc.release_again", target: runTarget(locked), after: { role: v.role, boundTo: sha, reason: b.reason } });
    const [after] = await tx.select().from(r).where(eq(r.id, locked.id));
    return detailFor(tx, ctx, after!);
  });
}

/**
 * Has the automatic checks run again on a version nobody had built or tried (`checkAgain`), once the tools are on this computer: whoever
 * gives the final approval, before it or after. The project's lock first, as a send takes it: one in the app's code is open again then.
 */
export function tryAgain(ctx: Ctx, id: string, b: AidlcTryAgainBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await member(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    const [locked] = await tx.select().from(r).where(and(eq(r.spaceId, ctx.space!.id), eq(r.id, id))).for("update");
    if (!locked) throw notFound("request");
    const rec = locked.record as RunRecord;
    if (locked.source === "recorded") throw new ApiError("invalid_state", blockText({ code: "recorded" }));
    const { project, words } = await people(tx, ctx.space!.id);
    const now = Date.now();
    const v = viewerFor(project, actor.user.id, "g2", checkAgainSeat(rec.run), now);
    if (typeof v === "string") throw new ApiError("forbidden", words(v));
    const run = checkAgain(rec.run, v, b.reason, now);
    if (!run) throw refuse("invalid_state", "refusal.tryAgainNotNow");
    const out = recordWith(rec, run);
    await new PgRunStore({ spaceId: ctx.space!.id, projectId: x.id, on: tx }).save(out.record, out.events, rec.seq);
    await recordDecision(tx, {
      spaceId: ctx.space!.id, runId: locked.id, events: out.events, fallbackSeq: out.record.seq, gate: "g2", choice: "checkAgain", personId: actor.user.id,
      role: v.role, boundTo: rec.run.reviewSha, reason: b.reason,
    });
    await enqueue(QUEUES.aidlcAdvance, { spaceId: ctx.space!.id, runId: locked.id }, { key: locked.id, tx });
    await recordActivity(tx, actor, { action: "aidlc.try_again", target: runTarget(locked), after: { role: v.role, boundTo: rec.run.reviewSha, reason: b.reason } });
    const [after] = await tx.select().from(r).where(eq(r.id, locked.id));
    return detailFor(tx, ctx, after!);
  });
}

/**
 * PRD 11.1: a person checks QA's result, the label Results' "Did the AI reviewer miss a problem?" counts (`humanReview`).
 * The seat of the final approval (the requester, a Product Owner or an Admin), read again under the run row's lock; the
 * verdict named must be QA's latest in the store. It changes nothing in the run, so no job is queued; it is no decision
 * either, so no decision row. Refused on a recorded run and while the run works (`reviewOpen`).
 */
export function reviewRun(ctx: Ctx, id: string, b: AidlcReviewBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await member(tx, ctx);
    const [locked] = await tx.select().from(r).where(and(eq(r.spaceId, ctx.space!.id), eq(r.id, id))).for("update");
    if (!locked) throw notFound("request");
    const x = await projectRow(tx, ctx.space!.id);
    const rec = locked.record as RunRecord;
    if (locked.source === "recorded") throw new ApiError("invalid_state", blockText({ code: "recorded" }));
    const { project, words } = await people(tx, ctx.space!.id);
    const now = Date.now();
    const v = viewerFor(project, actor.user.id, "g2", rec.run, now);
    if (typeof v === "string") throw new ApiError("forbidden", words(v));
    if (!reviewOpen(rec.run)) throw refuse("invalid_state", "refusal.reviewWorking");
    const verdict = await lastVerdict(tx, locked.id);
    if (!verdict) throw refuse("invalid_state", "refusal.reviewNotJudged");
    if (verdict.verdictSeq !== b.verdictSeq) throw refuse("invalid_state", "refusal.reviewStale");
    if (b.label === "retracted" && reviewedAs(rec.run, actor.user.id, b.verdictSeq) === null) throw refuse("invalid_state", "refusal.reviewNothing");
    const run = humanReview(rec.run, v, { label: b.label, blind: b.blind, note: b.note, verdictSeq: b.verdictSeq }, now);
    if (!run) throw refuse("invalid_state", "refusal.reviewNotNow");
    const out = recordWith(rec, run);
    await new PgRunStore({ spaceId: ctx.space!.id, projectId: x.id, on: tx }).save(out.record, out.events, rec.seq);
    await recordActivity(tx, actor, { action: "aidlc.review", target: runTarget(locked), after: { label: b.label, blind: b.blind, verdictSeq: b.verdictSeq, role: v.role, note: b.note } });
    const [after] = await tx.select().from(r).where(eq(r.id, locked.id));
    return detailFor(tx, ctx, after!);
  });
}

/**
 * Import a recorded run (plan WB): a Product Owner or the Admin sends an engine log's events; `importLog` checks every line and
 * derives the record from them. Stored read-only (source recorded), never queued for the worker; the log's sha256 kept
 * as an artifact, so the import can be matched to its file. A log whose stage is unknown is listed as stage "recorded".
 */
export function importRun(ctx: Ctx, b: ImportAidlcRunBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    setupBlocks(x);
    const jsonl = b.events.map((e) => JSON.stringify(e)).join("\n") + "\n";
    const sha256 = new Bun.CryptoHasher("sha256").update(jsonl).digest("hex");
    const [last] = await tx.select({ n: max(r.number) }).from(r).where(eq(r.projectId, x.id));
    const number = (last?.n ?? 0) + 1;
    const out = importLog(b.events, { id: number, title: b.title, sha256 });
    if ("problem" in out) throw new ApiError("bad_request", out.problem);
    await new PgRunStore({ spaceId: ctx.space!.id, projectId: x.id, on: tx, source: "recorded" }).create(out.record, out.events);
    const recorded = out.record.recorded!;
    if (!recorded.stage) await tx.update(r).set({ stage: "recorded" }).where(and(eq(r.projectId, x.id), eq(r.number, number)));
    const [made] = await tx.select().from(r).where(and(eq(r.projectId, x.id), eq(r.number, number)));
    await tx.insert(aidlcArtifacts).values({ id: Bun.randomUUIDv7(), spaceId: ctx.space!.id, runId: made!.id, kind: "events", path: `.aidlc/runs/${recorded.fromRun}/events.jsonl`, sha256 });
    await recordActivity(tx, actor, {
      action: "aidlc.import", target: runTarget(made!), after: { number, title: made!.title, fromRun: recorded.fromRun, stage: made!.stage, sha256 },
    });
    return detailFor(tx, ctx, made!);
  });
}

/** The projects one answer of Home lists. More is rare, and never silent: `projectsLeftOut` says how many, and Search finds them. */
export const HOME_PROJECTS_MAX = 200;
const HOME_RUNS_MAX = 1000, DAY_MS = 24 * 3_600_000;
/** Home v4 (PRD 0.83): ended rows as far back as the Runs card reads (the window and the one before; 31 days for the typical run time). */
const homeLookback = (range: AidlcHomeQuery["range"]) => (range === "30d" ? 60 : 31) * DAY_MS;

/** The spaces whose AI-DLC data the user reads: where a role of theirs carries aidlc.view; every space for a Superadmin. */
/** The same without archived spaces: what the everyday lists (Requests, Decisions, search) read (PRD 1.31). */
async function openAidlcSpaces(user: Ctx["user"]): Promise<string[]> {
  const ids = await aidlcSpaces(user);
  if (!ids.length) return ids;
  return (await db.select({ id: spaceTable.id }).from(spaceTable).where(and(inArray(spaceTable.id, ids), ne(spaceTable.status, "archived")))).map((x) => x.id);
}
export async function aidlcSpaces(user: Ctx["user"]): Promise<string[]> {
  const mine = await memberships(db, user);
  if (isSuperadmin(user.roles)) return [...mine.keys()];
  const access = await spaceAccessById(db, user.id, [...mine.keys()]);
  const viewed = [...access].filter(([, a]) => a.can.has("aidlc.view")).map(([id]) => id);
  // Q17: the app's Admin reads every AI-DLC space, row or not.
  return [...new Set([...viewed, ...(await projectSpaces(user))])];
}

/**
 * Where a run lives, for the run page whose address carries only the run's id (PRD 12.4). Read through withSpace over the
 * caller's aidlc.view spaces, like Home: a run elsewhere is the same 404 as an unknown id (IDOR).
 */
export async function runPlace(ctx: Ctx, id: string) {
  const spaceIds = await aidlcSpaces(ctx.user);
  const found = spaceIds.length
    ? await withSpace({ spaceIds, userId: ctx.user.id }, (tx) =>
      tx.select({ id: r.id, spaceId: r.spaceId, projectId: r.projectId, number: r.number }).from(r).where(and(eq(r.id, id), inArray(r.spaceId, spaceIds))).limit(1))
    : [];
  if (!found[0]) throw notFound("request");
  return found[0];
}

/** Where a project lives (PRD 12.4), read like `runPlace`: a project in a space without aidlc.view is the same 404 as an unknown id. */
export async function projectPlace(ctx: Ctx, id: string) {
  const spaceIds = await aidlcSpaces(ctx.user);
  const found = spaceIds.length
    ? await withSpace({ spaceIds, userId: ctx.user.id }, (tx) =>
      tx.select({ id: p.id, spaceId: p.spaceId }).from(p).where(and(eq(p.id, id), inArray(p.spaceId, spaceIds))).limit(1))
    : [];
  if (!found[0]) throw notFound("AI-DLC project");
  return found[0];
}

/**
 * Home (FR-UI-24) across the caller's spaces (design ruling on WB 4c): withSpace over the spaces aidlcSpaces names, so row
 * level security bounds every read; a fixed number of queries, rows capped (projects 50, runs 1,000 open or changed in
 * the last 7 days). The numbers come from the shared homeSummary.
 */
/**
 * Home with the organisation's kill switch (Q4): `orgKill` for the sidebar's row, and while it is on every project reads
 * stopped with the Admin's name and reason (a project's own stop, if any, stays), so the stop line and Held need nothing new.
 */
/**
 * Q8 (decision 28): runs, projects and people across the caller's AI-DLC spaces, at most AIDLC_SEARCH_MAX of each, in
 * one withSpace transaction. A project's activity is its latest run change; a person's project is the most recently
 * active of theirs the caller sees, ties by name (projects with no run after those with one).
 */
export async function searchOf(ctx: Ctx, q: AidlcSearchQuery): Promise<AidlcSearchDto> {
  const spaceIds = await openAidlcSpaces(ctx.user);
  if (!spaceIds.length) return { runs: [], projects: [], people: [] };
  const like = `%${likeEscape(q.q)}%`;
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const projects = await tx.select({ id: p.id, spaceId: p.spaceId, name: p.name }).from(p).where(inArray(p.spaceId, spaceIds));
    if (!projects.length) return { runs: [], projects: [], people: [] };
    const ids = projects.map((x) => x.id);
    const [active, runs, members] = await Promise.all([
      tx.select({ projectId: r.projectId, at: max(r.updatedAt) }).from(r).where(inArray(r.projectId, ids)).groupBy(r.projectId),
      tx.select({ id: r.id, number: r.number, title: r.title, projectId: r.projectId }).from(r).where(and(inArray(r.projectId, ids), titleSearch(q.q)))
        .orderBy(desc(r.updatedAt), r.id).limit(AIDLC_SEARCH_MAX),
      tx.select({ spaceId: spaceMembers.spaceId, userId: spaceMembers.userId, role: spaceMembers.role, name: users.name }).from(spaceMembers)
        .innerJoin(users, eq(users.id, spaceMembers.userId))
        .where(and(inArray(spaceMembers.spaceId, spaceIds), eq(users.isActive, true), inArray(spaceMembers.role, Object.keys(AIDLC_SPACE_ROLES)), sql`${users.name} ilike ${like}`))
        .orderBy(users.name, users.id).limit(SEARCH_MEMBER_ROWS),
    ]);
    const at = new Map(active.map((x) => [x.projectId, x.at?.getTime() ?? 0] as const));
    const ranked = [...projects].sort((x, y) => (at.get(y.id) ?? 0) - (at.get(x.id) ?? 0) || x.name.localeCompare(y.name) || x.id.localeCompare(y.id));
    const name = new Map(projects.map((x) => [x.id, x.name] as const));
    const needle = q.q.toLowerCase();
    const people = new Map<string, { name: string; roles: Map<string, string[]> }>();
    for (const m of members) {
      const one = people.get(m.userId) ?? { name: m.name, roles: new Map<string, string[]>() };
      one.roles.set(m.spaceId, [...(one.roles.get(m.spaceId) ?? []), m.role]);
      people.set(m.userId, one);
    }
    return {
      runs: runs.map((x) => ({ ...x, projectName: name.get(x.projectId)! })),
      projects: ranked.filter((x) => x.name.toLowerCase().includes(needle)).slice(0, AIDLC_SEARCH_MAX).map((x) => ({ id: x.id, name: x.name })),
      people: [...people].flatMap(([id, x]) => {
        const theirs = ranked.filter((y) => x.roles.has(y.spaceId));
        const first = theirs[0];
        const role = first && projectRolesOf(x.roles.get(first.spaceId)!)[0];
        return first && role ? [{ id, name: x.name, role, projectId: first.id, projectName: first.name, more: theirs.length - 1 }] : [];
      }).slice(0, AIDLC_SEARCH_MAX),
    };
  });
}
/** Member rows read for one search: enough for AIDLC_SEARCH_MAX people in many spaces each, never every member. */
const SEARCH_MEMBER_ROWS = 200;

export async function homeOf(ctx: Ctx, q: AidlcHomeQuery) {
  const [out, orgKill] = await Promise.all([homeOnly(ctx, q), db.transaction((tx) => orgKillDto(tx, ctx.user.roles))]);
  const kill = orgKill.on ? { at: orgKill.at!, byName: orgKill.byName, reason: orgKill.reason ?? "" } : null;
  return { ...out, orgKill, projects: out.projects.map((x) => (kill && !x.kill ? { ...x, killed: true, kill } : x)) };
}

/**
 * The projects Home reads: with a request under way first, an archived one last, then by name, so that what the bound
 * leaves out is what has the least to say. An archived project stays in the list (Projects shows it under Archived), but
 * its requests count nowhere (PRD 1.31).
 */
async function homeProjects(tx: InTx, spaceIds: string[], projectId?: string) {
  const mine = and(inArray(p.spaceId, spaceIds), projectId ? eq(p.id, projectId) : undefined);
  const archived = sql<boolean>`${spaceTable.status} = 'archived'`;
  const underWay = exists(tx.select({ id: r.id }).from(r).where(and(eq(r.projectId, p.id), notInArray(r.stage, [...ENDED_STAGES]))));
  const rows = await tx.select({ project: p, archived }).from(p).innerJoin(spaceTable, eq(spaceTable.id, p.spaceId)).where(mine)
    .orderBy(archived, desc(underWay), p.name, p.id).limit(HOME_PROJECTS_MAX);
  const all = rows.length < HOME_PROJECTS_MAX ? rows.length : (await tx.select({ n: count() }).from(p).where(mine))[0]!.n;
  return { projects: rows.map((x) => x.project), archived: new Set(rows.filter((x) => x.archived).map((x) => x.project.spaceId)), leftOut: all - rows.length };
}

async function homeOnly(ctx: Ctx, q: AidlcHomeQuery) {
  const spaceIds = await aidlcSpaces(ctx.user);
  const now = Date.now();
  const none = () => ({ ...homeSummary({ viewer: ctx.user.id, projects: [], runs: [], names: new Map(), now, range: q.range }), projectsLeftOut: 0 });
  if (!spaceIds.length) return none();
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const { projects, archived, leftOut } = await homeProjects(tx, spaceIds, q.projectId);
    if (!projects.length) return none();
    const ids = projects.filter((x) => !archived.has(x.spaceId) || x.id === q.projectId).map((x) => x.id);
    // Who turned a kill switch on is named in the top bar's banner, also when they are no member (a Superadmin).
    const killers = [...new Set(projects.flatMap((x) => (x.killedAt && x.killedBy ? [x.killedBy] : [])))];
    const [open, last, members, killerRows] = await Promise.all([
      tx.select().from(r).where(and(inArray(r.projectId, ids), q.part ? eq(r.area, q.part) : undefined, or(notInArray(r.stage, [...ENDED_STAGES]), gte(r.updatedAt, new Date(now - homeLookback(q.range))))))
        .orderBy(desc(r.updatedAt)).limit(HOME_RUNS_MAX),
      tx.selectDistinctOn([r.projectId]).from(r).where(and(inArray(r.projectId, ids), q.part ? eq(r.area, q.part) : undefined, inArray(r.stage, [...ENDED_STAGES]))).orderBy(r.projectId, desc(r.updatedAt)),
      teamRows(tx, projects),
      killers.length ? tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, killers)) : Promise.resolve([]),
    ]);
    // Parts (PRD 0.85) and their runs not ended, whatever the part filter, for the sidebar's tree.
    const [partRows, partRuns, figmaToday] = await Promise.all([
      tx.select({ projectId: aidlcParts.projectId, key: aidlcParts.key, name: aidlcParts.name }).from(aidlcParts).where(inArray(aidlcParts.projectId, ids)).orderBy(aidlcParts.position),
      tx.select({ projectId: r.projectId, area: r.area, n: count() }).from(r)
        .where(and(inArray(r.projectId, ids), isNotNull(r.area), notInArray(r.stage, [...ENDED_STAGES]))).groupBy(r.projectId, r.area),
      drawnSince(tx, ids, new Date(jakartaDayStart(now)), q.part),
    ]);
    const partsOf = (id: string) => partRows.filter((x) => x.projectId === id)
      .map((x) => ({ id: x.key, name: x.name, active: partRuns.find((y) => y.projectId === id && y.area === x.key)?.n ?? 0 }));
    const names = new Map([...killerRows.map((u) => [u.id, u.name] as const), ...teamNames(members)]);
    const home: ListProject[] = listProjects(projects, members);
    const seen = new Set(open.map((x) => x.id));
    const runs: HomeRun[] = [...open, ...last.filter((x) => !seen.has(x.id))].map((x) => ({
      id: x.id, projectId: x.projectId, source: x.source as RunSource, updatedAt: x.updatedAt.getTime(), run: (x.record as RunRecord).run,
    }));
    const out = homeSummary({ viewer: ctx.user.id, projects: home, runs, names, now, range: q.range, figmaToday });
    // The Projects list (PRD 0.37): each project's members and its gap, from the team already read (no further query).
    const team = new Map(home.map((x) => {
      const people = [...new Map(members.filter((m) => m.spaceId === x.spaceId).map((m) => [m.userId, m.name])).values()].sort((m, n) => m.localeCompare(n));
      return [x.id, { members: { names: people.slice(0, 5), total: people.length }, notLive: projectGap(x.project) }] as const;
    }));
    return { ...out, projectsLeftOut: leftOut, projects: out.projects.map((x) => ({ ...x, ...team.get(x.id)!, parts: partsOf(x.id), archived: archived.has(x.spaceId) })) };
  });
}

type TeamRow = { spaceId: string; userId: string; role: string; name: string };
type TeamList = TeamRow[] & { flags: Awaited<ReturnType<typeof memberFlags>>; admins: { id: string; name: string }[]; lent: Awaited<ReturnType<typeof delegationsIn>> };
/**
 * The active members of the projects' spaces with their space roles and names (Home, Decisions, Requests), a Member's two
 * permissions, the app's Admins (Q17), who decide in every project without a row, and the roles lent in away periods (PRD
 * 4.4), whose holders decide like the lender. The array is the members only.
 */
async function teamRows(tx: InTx, projects: readonly Project[]): Promise<TeamList> {
  const spaceIds = projects.map((x) => x.spaceId);
  const [rows, flags, adminIds, lent] = await Promise.all([
    tx.select({ spaceId: spaceMembers.spaceId, userId: spaceMembers.userId, role: spaceMembers.role, name: users.name }).from(spaceMembers)
      .innerJoin(users, eq(users.id, spaceMembers.userId)).where(and(inArray(spaceMembers.spaceId, spaceIds), eq(users.isActive, true))),
    memberFlags(tx, spaceIds),
    appAdminIds(tx),
    delegationsIn(tx, spaceIds),
  ]);
  const admins = adminIds.length ? await tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, adminIds)) : [];
  return Object.assign(rows, { flags, admins, lent });
}
/** Every name the team rows know, the app's Admins included. */
const teamNames = (t: TeamList) => [...t.admins.map((a) => [a.id, a.name] as const), ...t.map((m) => [m.userId, m.name] as const)];
/** Each project with its team as the shared rules read it (PRD roles from the space roles), its mode, kill and SLA. */
function listProjects(projects: readonly Project[], members: TeamList): ListProject[] {
  return projects.map((x) => {
    const keys = new Map<string, string[]>();
    for (const m of members.filter((m) => m.spaceId === x.spaceId)) keys.set(m.userId, [...(keys.get(m.userId) ?? []), m.role]);
    const team = withAppAdmins(projectFrom([...keys].map(([userId, roles]) => ({ userId, roles, ...members.flags.get(`${x.spaceId}:${userId}`) }))), members.admins.map((a) => a.id));
    const project = { ...team, delegations: members.lent.get(x.spaceId) ?? [] };
    return { id: x.id, spaceId: x.spaceId, name: x.name, project, killed: Boolean(x.killedAt), live: x.live, setup: x.setup as "ready" | "pending" | "failed",
      kill: x.killedAt ? { at: iso(x.killedAt), by: x.killedBy, reason: x.killReason ?? "" } : null, slaHours: x.slaHours };
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The display names of these user ids (a requester is a user id in the API; anything else has none). */
export async function namesOf(tx: InTx, ids: readonly string[]): Promise<Map<string, string>> {
  const valid = [...new Set(ids.filter((x) => UUID.test(x)))];
  if (!valid.length) return new Map();
  return new Map((await tx.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, valid))).map((u) => [u.id, u.name] as const));
}
/** A title search: the words anywhere in the title, or the run's number. */
const titleSearch = (q: string | undefined) => {
  const t = q?.trim();
  if (!t) return undefined;
  const n = /^#?(\d{1,9})$/.exec(t);
  return or(sql`${r.title} ilike ${"%" + t.replace(/[\\%_]/g, "\\$&") + "%"}`, n ? eq(r.number, Number(n[1])) : undefined);
};
const ALL_STATUS_STAGES = Object.values(STATUS_STAGES).flat();
/** The rows of one status, as `requestStatus` reads it: a recorded run is done whatever its stage. */
function statusWhere(s: RequestStatus) {
  if (s === "done") return or(eq(r.source, "recorded"), notInArray(r.stage, ALL_STATUS_STAGES));
  return and(ne(r.source, "recorded"), inArray(r.stage, [...STATUS_STAGES[s]]));
}
const EMPTY_REQUESTS = { mine: 0, all: 0, running: 0, waiting: 0, parked: 0, done: 0 };

/**
 * The Requests page (PRD 12.4, decision 0.31) across the caller's spaces, read like Home (withSpace over the spaces where
 * they hold aidlc.view). A server list through pageQuery; the counts are one grouped query, bounded by the stages.
 */
export async function requestPage(ctx: Ctx, q: AidlcRequestListQuery): Promise<AidlcRequestPage> {
  const spaceIds = await openAidlcSpaces(ctx.user);
  if (!spaceIds.length) return { items: [], total: 0, page: q.page, pageSize: q.pageSize, counts: EMPTY_REQUESTS };
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const scope = and(inArray(r.spaceId, spaceIds), q.projectId ? eq(r.projectId, q.projectId) : undefined, q.kind ? (q.kind === "plan" ? isNotNull(r.product) : isNull(r.product)) : undefined);
    const tab = q.tab === "mine" ? eq(r.requester, ctx.user.id) : undefined;
    const statuses = q.status?.length ? (q.status as RequestStatus[]) : null;
    const stages = q.stage?.length ? q.stage : null;
    const where = and(scope, tab, titleSearch(q.q), statuses ? or(...statuses.map(statusWhere)) : undefined, stages ? inArray(r.stage, stages) : undefined);
    // Counts by stage and source, for everyone and for the caller's own: two grouped reads, bounded by the stages.
    const grouped = (w: ReturnType<typeof and>) => tx.select({ stage: r.stage, source: r.source, n: count() }).from(r).where(w).groupBy(r.stage, r.source);
    const [page, everyone, own] = await Promise.all([
      pageQuery({
        rows: tx.select({ run: r, project: p }).from(r).innerJoin(p, eq(p.id, r.projectId)).where(where).$dynamic(),
        count: tx.select(one).from(r).where(where).$dynamic(),
        orderBy: sortSql(q.sort, { number: r.number, updatedAt: r.updatedAt }, "-updatedAt", r.id),
        query: q, map: (x) => x, on: tx,
      }),
      grouped(scope),
      grouped(and(scope, eq(r.requester, ctx.user.id))),
    ]);
    const names = await namesOf(tx, page.items.map((x) => x.run.requester));
    const { waitingFor, decidedBy } = await whoDecides(tx, ctx.user.id, page.items);
    const org = await orgPoliciesOf(tx, page.items.map((y) => versionOfRun(y.run)));
    const { partOf, turnOf } = await turnsOf(tx, page.items.map((y) => y.run));
    const plans = await planProgress(tx, page.items.map((y) => y.run));
    const counts = { ...EMPTY_REQUESTS };
    for (const g of everyone) counts.all += g.n;
    for (const g of own) counts.mine += g.n;
    for (const g of q.tab === "all" ? everyone : own) counts[requestStatus(g.stage, g.source)] += g.n;
    return {
      ...page,
      items: page.items.map(({ run: x, project: own }) => ({
        ...row(policyOf(own, org(versionOfRun(x))))(x), spaceId: x.spaceId, projectId: x.projectId, projectName: own.name, requesterName: names.get(x.requester) ?? null,
        ...(plans.has(x.id) ? { plan: plans.get(x.id)! } : {}),
        waitingFor: waitingFor.get(x.id) ?? null, decidedBy: decidedBy.get(x.id) ?? null,
        cost: costOf((x.record as RunRecord).run), part: partOf(x), turn: turnOf.get(x.id) ?? null,
        run: listRun((x.record as RunRecord).run) as unknown as Record<string, unknown>,
      })),
      counts,
    };
  });
}

/**
 * For one page of request rows: the part each works in, and for the queued ones the run ahead (Q53). The parts are one read;
 * the open runs and the turns are read only for the projects that have a queued run on the page.
 */
async function turnsOf(tx: InTx, rows: readonly Run[]) {
  const projects = [...new Set(rows.map((x) => x.projectId))];
  const parts = projects.length ? await tx.select({ projectId: aidlcParts.projectId, key: aidlcParts.key, name: aidlcParts.name }).from(aidlcParts).where(inArray(aidlcParts.projectId, projects)) : [];
  const own = (projectId: string) => parts.filter((y) => y.projectId === projectId);
  const partOf = (x: Run) => {
    const mine = own(x.projectId);
    if (!mine.length) return null;
    const id = laneOf((x.record as RunRecord).run, mine.map((y) => y.key));
    return { id, name: mine.find((y) => y.key === id)?.name ?? null };
  };
  const turnOf = new Map<string, { run: number; whole: boolean; next: boolean }>();
  for (const projectId of new Set(rows.filter((x) => { const { run } = x.record as RunRecord; return queuedAtOf(run) !== null && !queuedForAi(run); }).map((x) => x.projectId))) {
    const runs = await slotRuns(tx, projectId), slots = await slotsOf(tx, projectId);
    for (const x of rows) {
      const me = x.projectId === projectId ? runs.find((y) => y.id === x.id) : undefined;
      if (!me || me.queuedAt === null || queuedForAi((x.record as RunRecord).run)) continue;
      const ahead = aheadOf(me, slots, runs);
      if (ahead) turnOf.set(x.id, { run: ahead.number, whole: ahead.lane === WHOLE_APP && own(projectId).length > 0, next: nextInLine(me, runs) });
    }
  }
  return { partOf, turnOf };
}

/** A run's cost from the whole log (`runCost`), rounded to the cent; no cap (PRD 1.27). */
const costOf = (run: RunState) => ({ usd: Math.round(runCost(run) * 100) / 100, lowerBound: run.costLowerBound });

/**
 * For one page of request rows: who decides each now (the caller, and the others by name, through the same rule as the
 * Decisions page) and who took its latest decision. Two reads bounded by the page: the teams of its projects and its
 * runs' decisions.
 */
async function whoDecides(tx: InTx, viewer: string, items: readonly { run: typeof r.$inferSelect; project: Project }[]) {
  const waitingFor = new Map<string, { you: boolean; names: string[] }>(), decidedBy = new Map<string, string>();
  if (!items.length) return { waitingFor, decidedBy };
  const projects = [...new Map(items.map((x) => [x.project.id, x.project])).values()];
  const [members, last] = await Promise.all([
    teamRows(tx, projects),
    tx.select({ runId: d.runId, personId: d.personId }).from(d).where(inArray(d.runId, items.map((x) => x.run.id))).orderBy(desc(d.decidedAt), desc(d.seq)),
  ]);
  const names = new Map(teamNames(members));
  const waits = decisionWaits({
    viewer, projects: listProjects(projects, members), names, now: Date.now(),
    runs: items.map(({ run: x }) => ({ id: x.id, projectId: x.projectId, source: x.source as RunSource, updatedAt: x.updatedAt.getTime(), run: (x.record as RunRecord).run })),
  });
  for (const w of waits.mine) waitingFor.set(w.runId, { you: true, names: w.pool });
  for (const w of waits.others) waitingFor.set(w.runId, { you: false, names: w.pool });
  const people = await namesOf(tx, last.map((x) => x.personId).filter((id) => !names.has(id)));
  for (const x of last) if (!decidedBy.has(x.runId)) decidedBy.set(x.runId, names.get(x.personId) ?? people.get(x.personId) ?? x.personId);
  return { waitingFor, decidedBy };
}

/** Open runs read for the waiting tabs at most: the cap is explicit, like Home's. */
export const DECISION_RUNS_MAX = HOME_RUNS_MAX;
const GATE_STAGES = ["g1", "needsInput", "verified", "g3", "parked"];
const EMPTY_DECISIONS = { waitingForMe: 0, decidedByMe: 0, waitingForOthers: 0, g1: 0, g2: 0, g3: 0, answer: 0, parked: 0 };
const waitDto = (w: DecisionWait) => ({
  runId: w.runId, spaceId: w.spaceId, projectId: w.projectId, projectName: w.projectName, number: w.number, title: w.title, kind: w.kind, role: w.role,
  blocker: w.blocker, pool: w.pool, waitingMs: w.waitingMs,
  // The card on the run's page says the same deadline (`decisionDue`).
  dueAt: noDeadline(w.run, w.kind) ? null : new Date(w.dueAt).toISOString(), run: w.run as unknown as Record<string, unknown>,
  choice: null, decidedAt: null,
});

/**
 * The Decisions page (PRD 12.4, decision 0.31) across the caller's spaces. The waiting tabs need each person's role on
 * each run, so they are worked out in memory by the shared rules (`decisionWaits`, the same as Home and the bell) over at
 * most DECISION_RUNS_MAX open runs at a gate, whatever the number of projects, and paged there; Decided by me (the four person gates only) pages in SQL. A
 * fixed number of queries whatever the number of runs, as approvals reads "Waiting for me".
 */
export async function decisionPage(ctx: Ctx, q: AidlcDecisionListQuery): Promise<AidlcDecisionPage> {
  const spaceIds = await openAidlcSpaces(ctx.user);
  if (!spaceIds.length) return { items: [], total: 0, page: q.page, pageSize: q.pageSize, counts: EMPTY_DECISIONS };
  const now = Date.now();
  return withSpace({ spaceIds, userId: ctx.user.id }, async (tx) => {
    const scope = and(inArray(r.spaceId, spaceIds), q.projectId ? eq(r.projectId, q.projectId) : undefined);
    const kinds = q.kind?.length ? q.kind : null;
    const decided = and(eq(d.personId, ctx.user.id), inArray(d.gate, [...DECISION_KINDS]), scope);
    const [rows, decidedByGate] = await Promise.all([
      tx.select({ run: r, project: p }).from(r).innerJoin(p, eq(p.id, r.projectId)).where(and(scope, inArray(r.stage, GATE_STAGES), ne(r.source, "recorded"))).orderBy(r.updatedAt).limit(DECISION_RUNS_MAX),
      tx.select({ gate: d.gate, n: count() }).from(d).innerJoin(r, eq(r.id, d.runId)).where(decided).groupBy(d.gate),
    ]);
    const open = rows.map((x) => x.run), projects = [...new Map(rows.map((x) => [x.project.id, x.project])).values()];
    const members = await teamRows(tx, projects);
    const names = new Map(teamNames(members));
    const waits = decisionWaits({
      viewer: ctx.user.id, projects: listProjects(projects, members), names, now,
      runs: open.map((x) => ({ id: x.id, projectId: x.projectId, source: x.source as RunSource, updatedAt: x.updatedAt.getTime(), run: (x.record as RunRecord).run })),
    });
    const tabCounts = { waitingForMe: waits.mine.length, waitingForOthers: waits.others.length, decidedByMe: decidedByGate.reduce((n, g) => n + g.n, 0) };
    if (q.tab === "decidedByMe") {
      const byGate = Object.fromEntries(decidedByGate.map((g) => [g.gate, g.n]));
      const where = and(decided, kinds ? inArray(d.gate, kinds) : undefined, titleSearch(q.q));
      const page = await pageQuery({
        rows: tx.select({ decision: d, run: r, projectName: p.name }).from(d).innerJoin(r, eq(r.id, d.runId)).innerJoin(p, eq(p.id, r.projectId)).where(where).$dynamic(),
        count: tx.select(one).from(d).innerJoin(r, eq(r.id, d.runId)).where(where).$dynamic(),
        orderBy: [desc(d.decidedAt), desc(d.id)], query: q, on: tx,
        map: ({ decision: x, run: y, projectName }) => ({
          runId: y.id, spaceId: y.spaceId, projectId: y.projectId, projectName, number: y.number, title: y.title, kind: x.gate, role: x.role, blocker: false,
          pool: [], waitingMs: 0, dueAt: null, run: listRun((y.record as RunRecord).run) as unknown as Record<string, unknown>, choice: x.choice, decidedAt: iso(x.decidedAt),
        }),
      });
      return { ...page, counts: { ...tabCounts, g1: byGate.g1 ?? 0, g2: byGate.g2 ?? 0, g3: byGate.g3 ?? 0, answer: byGate.answer ?? 0, parked: byGate.parked ?? 0 } };
    }
    const list = q.tab === "waitingForOthers" ? waits.others : waits.mine;
    const t = q.q?.trim().toLowerCase(), n = t ? /^#?(\d{1,9})$/.exec(t) : null;
    const shown = list.filter((w) => (!kinds || kinds.includes(w.kind)) && (!t || (n ? w.number === Number(n[1]) : w.title.toLowerCase().includes(t))));
    const byKind = Object.fromEntries(DECISION_KINDS.map((k) => [k, list.filter((w) => w.kind === k).length]));
    return {
      ...pageRegistry(shown.map(waitDto), q),
      counts: { ...tabCounts, g1: byKind.g1 ?? 0, g2: byKind.g2 ?? 0, g3: byKind.g3 ?? 0, answer: byKind.answer ?? 0, parked: byKind.parked ?? 0 },
    };
  });
}
