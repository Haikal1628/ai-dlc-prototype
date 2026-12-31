/**
 * Security checks (PRD 19.9, the Security menu): starting one, the list, the report, its terminal, checking again and
 * deleting. A check is work of its own, no request: `security-job.ts` does it, it takes no turn and changes nothing it reads.
 *
 * Who may start one: a project, whoever may send it a request; a public GitHub address, anyone in an AI-DLC project; a folder
 * on this computer or a repository only this computer's own GitHub sign-in reads, whoever may create projects, since reading
 * those is a right of its own. Who reads one: a project's, whoever sees the project; any other, who started it and the app's
 * Admins; to everyone else it is a 404 like one that never was.
 */
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import path from "node:path";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { maySendRequest } from "@starterkit/shared/aidlc/members";
import { problemText, readLocation } from "@starterkit/shared/aidlc/new-project";
import { isEnded, type RunState } from "@starterkit/shared/aidlc/run";
import { CHECK_STEPS, type CheckActivity, type CheckLanguage, type CheckStep, countLevels, FINDING_KINDS, type FindingKind, NO_COUNTS, type SecurityReport, type StepState } from "@starterkit/shared/aidlc/security-check";
import type { NewSecurityCheckBody, SecurityActivityDto, SecurityActivityListQuery, SecurityCheckAgainBody, SecurityCheckDto, SecurityCheckListQuery, SecurityCheckRowDto } from "@starterkit/shared/contracts/aidlc-security";
import type { Page } from "@starterkit/shared/contracts/common";
import { SUPERADMIN_ROLE } from "@starterkit/shared/permissions";
import { db, type InTx } from "../../kernel/db";
import { ApiError, isUniqueViolation, notFound } from "../../kernel/errors";
import { enqueue, QUEUES } from "../../kernel/jobs";
import { likeEscape, one, pageQuery, sortSql } from "../../kernel/pagination";
import { recordActivity } from "../audit";
import { type Ctx, currentMutationActor } from "../auth";
import { isSpaceArchived, spaceAccessOf, spaces, withSpace } from "../spaces";
import { users } from "../users";
import { appAdminCaps, appAdminIds } from "./app-admin";
import { mergeOf } from "./designs";
import { mayCreateProject } from "./new-project";
import { checkFolder, gitEnv, readGithub, SAFE_GIT, SIGN_IN_OWNER } from "./new-project-check";
import { refuse, refuseLocation } from "./refuse";
import { resolveRepo } from "./repos";
import { aidlcProjectCreators as creators, aidlcProjects as p, aidlcRuns as r, aidlcSecurityActivity as act, aidlcSecurityChecks as c, aidlcSecurityFixes as fx } from "./schema";
import { aidlcSpaces, APP_ROOT, iso, orgKilled, people, projectRow, reposRoot } from "./service";

type Check = typeof c.$inferSelect;
type Shown = { check: Check; project: { name: string; killedAt: Date | null } | null; space: { status: string } | null; by: string | null };
export type Reader = { id: string; roles: string[]; spaceIds: string[] };

const target = (x: Pick<Check, "id" | "name">) => ({ type: "aidlc_security_check", id: x.id, label: x.name });
const place = (x: Pick<Check, "kind" | "location">) => ({ kind: x.kind, ...(x.location ? { location: x.location } : {}) });

export const readerOf = async (ctx: Ctx): Promise<Reader> => ({ id: ctx.user.id, roles: ctx.user.roles, spaceIds: await aidlcSpaces(ctx.user) });
/** Reads as this person: row level security bounds the projects' checks, `mine` the ones without a project. */
export const reading = <T>(who: Reader, f: (tx: InTx) => Promise<T>) => withSpace({ spaceIds: who.spaceIds, userId: who.id }, f);
const mine = (who: Reader) => or(
  who.spaceIds.length ? inArray(c.spaceId, who.spaceIds) : undefined,
  and(isNull(c.spaceId), isAppAdmin(who.roles) ? undefined : eq(c.startedBy, who.id)),
);
const shownIn = (tx: InTx) => tx.select({ check: c, project: { name: p.name, killedAt: p.killedAt }, space: { status: spaces.status }, by: users.name }).from(c).leftJoin(p, eq(p.id, c.projectId)).leftJoin(spaces, eq(spaces.id, c.spaceId)).leftJoin(users, eq(users.id, c.startedBy));

const rowDto = (x: Shown, allStopped: boolean): SecurityCheckRowDto => ({
  id: x.check.id, name: x.project?.name ?? x.check.name,
  target: x.check.projectId ? { kind: "project", projectId: x.check.projectId, spaceId: x.check.spaceId! } : { kind: x.check.kind as "github" | "folder", location: x.check.location! },
  kinds: x.check.kinds as FindingKind[], state: x.check.state as SecurityCheckRowDto["state"], failure: x.check.failure as SecurityCheckRowDto["failure"],
  waits: x.check.state !== "pending" ? null : x.space?.status === "archived" ? "archived" : allStopped ? "orgStopped" : x.project?.killedAt ? "projectStopped" : null,
  counts: x.check.counts as SecurityCheckRowDto["counts"], unchecked: x.check.unchecked,
  startedByName: x.by, createdAt: iso(x.check.createdAt), startedAt: x.check.startedAt ? iso(x.check.startedAt) : null, finishedAt: x.check.finishedAt ? iso(x.check.finishedAt) : null,
});
/** What the list shows of a report: every finding by level, the ones left out counted too, and the parts not looked at. */
export const summaryOf = (x: SecurityReport) => {
  const counts = countLevels(x.findings);
  for (const k of Object.keys(NO_COUNTS) as (keyof typeof counts)[]) counts[k] += x.leftOut[k];
  return { counts, unchecked: x.unchecked.filter((u) => u.why !== "notChosen").length };
};

export async function checkPage(ctx: Ctx, q: SecurityCheckListQuery): Promise<Page<SecurityCheckRowDto>> {
  const who = await readerOf(ctx);
  return reading(who, async (tx) => {
    const named = sql`coalesce(${p.name}, ${c.name})`;
    const where = and(mine(who), q.projectId ? eq(c.projectId, q.projectId) : undefined, q.state?.length ? inArray(c.state, q.state) : undefined, q.q ? sql`${named} ilike ${`%${likeEscape(q.q)}%`}` : undefined);
    const stopped = Boolean(await orgKilled(tx));
    return pageQuery({
      rows: shownIn(tx).where(where).$dynamic(),
      count: tx.select(one).from(c).leftJoin(p, eq(p.id, c.projectId)).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { createdAt: c.createdAt }, "-createdAt", c.id),
      query: q, map: (x) => rowDto(x as Shown, stopped), on: tx,
    });
  });
}

export async function checkRow(tx: InTx, who: Reader, id: string): Promise<Shown> {
  const [x] = await shownIn(tx).where(and(eq(c.id, id), mine(who)));
  if (!x) throw notFound("security check");
  return x as Shown;
}

/** The commit a branch of a folder on this computer is at now; its words never reach a log. */
async function commitOf(dir: string, branch: string): Promise<string | null> {
  const g = Bun.spawn(["git", ...SAFE_GIT, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}^{commit}`], { cwd: dir, windowsHide: true, env: gitEnv(), stdin: "ignore", stdout: "pipe", stderr: "ignore", timeout: 4_000 });
  const [out, exit] = await Promise.all([new Response(g.stdout).text(), g.exited]);
  return exit === 0 ? out.trim() : null;
}
/** Whether the code went on since the report. An address on GitHub is not asked each time the page opens: null. */
async function codeMoved(x: Check, repoPath: string | null): Promise<boolean | null> {
  const report = x.report as SecurityReport | null, repo = repoPath ? resolveRepo(repoPath, reposRoot(), APP_ROOT) : null;
  const dir = x.kind === "folder" ? x.location : repo && !("problem" in repo) ? repo.path : null;
  const now = report && dir ? await commitOf(dir, report.branch).catch(() => null) : null;
  return now === null ? null : now !== report!.commit;
}

/** At most this many names of who could go on. */
const NAMES_MAX = 5;
/** Who may send a request to the project now, by name, and whether this person is one of them. */
async function senders(tx: InTx, spaceId: string, userId: string) {
  const { project, names } = await people(tx, spaceId), at = Date.now();
  return { may: maySendRequest(project, userId, at), names: project.members.filter((m) => maySendRequest(project, m.person, at)).flatMap((m) => names.get(m.person) ?? []).slice(0, NAMES_MAX) };
}
async function makers(tx: InTx): Promise<string[]> {
  const ids = [...new Set([...await appAdminIds(tx), ...(await tx.select({ id: creators.userId }).from(creators)).map((x) => x.id)])];
  return ids.length ? (await tx.select({ name: users.name }).from(users).where(and(inArray(users.id, ids), eq(users.isActive, true))).orderBy(users.name).limit(NAMES_MAX)).map((x) => x.name) : [];
}
/** Whether "Fix selected" is open to this person, and if not, why and who could (K-11). `at`: the project the request goes to. */
async function fixState(tx: InTx, ctx: Ctx, x: Check, at: string | null): Promise<Pick<SecurityCheckDto["can"], "fix" | "fixBlock" | "fixBy">> {
  const block = (fixBlock: SecurityCheckDto["can"]["fixBlock"], fixBy: string[] = []) => ({ fix: fixBlock === null, fixBlock, fixBy });
  const report = x.report as SecurityReport | null;
  if (!report) return block("notDone");
  if (!report.findings.length) return block("noFindings");
  if (at) {
    if (await isSpaceArchived(tx, at)) return block("archived");
    const s = await senders(tx, at, ctx.user.id);
    return s.may ? block(null) : block("requestNotAllowed", s.names);
  }
  if (!(await mayCreateProject(tx, ctx))) return block("createNotAllowed", await makers(tx));
  return block(report.branch === "main" ? null : "noMain");
}
const inProject = async (tx: InTx, who: Reader) => who.spaceIds.length > 0 && (await tx.select({ id: p.id }).from(p).where(inArray(p.spaceId, who.spaceIds)).limit(1)).length > 0;
/** Whether this person may start this check, without the look at the folder or GitHub that starting it takes. */
async function mayStart(tx: InTx, ctx: Ctx, who: Reader, x: Pick<Check, "spaceId" | "kind" | "signIn">): Promise<boolean> {
  if (x.spaceId) return !(await isSpaceArchived(tx, x.spaceId)) && (await senders(tx, x.spaceId, ctx.user.id)).may;
  return (await mayCreateProject(tx, ctx)) || (x.kind === "github" && !x.signIn && (await inProject(tx, who)));
}
const manages = async (tx: InTx, user: { id: string; roles: string[] }, spaceId: string) =>
  user.roles.includes(SUPERADMIN_ROLE) || (await spaceAccessOf(tx, user.id, spaceId)).can.has("aidlc.manage") || (await appAdminCaps(user, spaceId)).has("aidlc.manage");
const mayRemove = async (tx: InTx, user: { id: string; roles: string[] }, x: Pick<Check, "spaceId" | "startedBy">) =>
  x.startedBy === user.id || isAppAdmin(user.roles) || (x.spaceId !== null && (await manages(tx, user, x.spaceId)));

export async function securityCheck(ctx: Ctx, id: string): Promise<SecurityCheckDto> {
  const who = await readerOf(ctx);
  const { repoPath, check, ...dto } = await reading(who, async (tx) => {
    const x = await checkRow(tx, who, id), k = x.check;
    // A request in a project this person can't see is not named to them.
    const sent = !who.spaceIds.length ? [] : await tx.select({ fix: fx, run: r }).from(fx).innerJoin(r, and(eq(r.spaceId, fx.spaceId), eq(r.id, fx.runId))).where(and(eq(fx.checkId, id), inArray(fx.spaceId, who.spaceIds))).orderBy(desc(fx.createdAt), desc(fx.id));
    const [own] = k.projectId ? await tx.select({ repoPath: p.repoPath }).from(p).where(eq(p.id, k.projectId)) : [];
    const steps = k.steps as Partial<Record<CheckStep, StepState>>, going = k.state === "pending" || k.state === "running";
    return {
      ...rowDto(x, Boolean(await orgKilled(tx))), check: k, repoPath: own?.repoPath ?? null,
      steps: CHECK_STEPS.map((step) => ({ step, state: steps[step] ?? ("waiting" as const) })), report: k.report as SecurityCheckDto["report"],
      fixes: sent.map(({ fix, run }) => {
        const s = (run.record as { run: RunState }).run, done = Boolean(mergeOf(s));
        return { runId: run.id, spaceId: run.spaceId, projectId: run.projectId, number: run.number, findings: fix.findings, byHand: (s.fixes?.findings ?? []).filter((f) => f.byHand && !f.gone).map((f) => f.id), done, closed: !done && isEnded(s) };
      }),
      can: { ...(await fixState(tx, ctx, k, k.spaceId ?? sent[0]?.fix.spaceId ?? null)), again: !going && (await mayStart(tx, ctx, who, k)), remove: await mayRemove(tx, ctx.user, k) },
      cost: { usd: k.costUsd, lowerBound: k.costLowerBound },
    };
  });
  return { ...dto, codeMoved: await codeMoved(check, repoPath) };
}

export async function checkActivity(ctx: Ctx, id: string, q: SecurityActivityListQuery): Promise<Page<SecurityActivityDto>> {
  const who = await readerOf(ctx);
  return reading(who, async (tx) => {
    await checkRow(tx, who, id);
    const where = and(eq(act.checkId, id), q.after !== undefined ? gt(act.seq, q.after) : undefined);
    return pageQuery({
      rows: tx.select().from(act).where(where).$dynamic(), count: tx.select(one).from(act).where(where).$dynamic(),
      orderBy: sortSql(q.sort, { seq: act.seq }, "seq", act.seq), query: q,
      map: (x) => ({ seq: x.seq, at: iso(x.at), step: x.step as CheckStep, what: x.what as CheckActivity }), on: tx,
    });
  });
}

/** The row, its activity entry and its job, in the caller's transaction. */
async function start(tx: InTx, actor: Ctx, x: Pick<typeof c.$inferInsert, "spaceId" | "projectId" | "kind" | "location" | "signIn" | "name"> & { language: CheckLanguage; kinds: FindingKind[] }): Promise<string> {
  const id = Bun.randomUUIDv7();
  const [made] = await tx.insert(c).values({ id, startedBy: actor.user.id, ...x }).returning();
  await recordActivity(tx, actor, { action: "aidlc.security_check", target: target(made!), after: { ...place(made!), kinds: made!.kinds } });
  await enqueue(QUEUES.aidlcSecurity, { checkId: id, spaceId: made!.spaceId }, { key: id, tx });
  return id;
}
/** The database lets one check of a project, and of one person's address or folder, go at a time. */
const once = (e: unknown): never => { throw isUniqueViolation(e) ? refuse("invalid_state", "refusal.checkGoing") : e; };

type How = { language: CheckLanguage; kinds: FindingKind[] };
/** The kinds chosen, always in one order; none named: `was`, or all of them. */
const how = (b: SecurityCheckAgainBody, was: readonly string[] = FINDING_KINDS): How => ({ language: b.language, kinds: FINDING_KINDS.filter((k) => (b.kinds ?? was).includes(k)) });

async function ofProject(ctx: Ctx, who: Reader, projectId: string, how: How): Promise<string> {
  const [at] = await reading(who, (tx) => tx.select({ spaceId: p.spaceId }).from(p).where(and(eq(p.id, projectId), inArray(p.spaceId, who.spaceIds))));
  if (!at) throw notFound("AI-DLC project");
  return withSpace({ spaceIds: [at.spaceId], userId: who.id }, async (tx) => {
    const actor = await currentMutationActor(tx, ctx, null, "request"), x = await projectRow(tx, at.spaceId, true);
    if (!(await senders(tx, at.spaceId, actor.user.id)).may) throw refuse("forbidden", "refusal.checkProject");
    if (await isSpaceArchived(tx, at.spaceId)) throw new ApiError("space_archived");
    if (x.setup === "pending") throw refuse("invalid_state", "refusal.setupPending");
    if (x.setup === "failed") throw refuse("invalid_state", "refusal.setupFailed");
    return start(tx, actor, { spaceId: at.spaceId, projectId, kind: "project", name: x.name, ...how });
  }).catch(once);
}

async function ofLocation(ctx: Ctx, who: Reader, input: string, how: How): Promise<string> {
  const [creates, member] = await reading(who, async (tx) => [await mayCreateProject(tx, ctx), await inProject(tx, who)] as const);
  if (!creates && !member) throw refuse("forbidden", "refusal.checkMembers");
  const loc = readLocation(input);
  if ("problem" in loc) throw refuseLocation("bad_request", loc.problem);
  // Said before the folder is looked at, so nobody learns here which folders this computer has.
  if (loc.kind === "folder" && !creates) throw refuse("forbidden", "refusal.checkFolder");
  let found: { kind: "folder" | "github"; location: string; signIn: boolean; name: string };
  if (loc.kind === "folder") {
    const seen = await checkFolder(loc.path, reposRoot() ?? "", APP_ROOT, undefined, true);
    if (!seen.ok) throw refuseLocation(seen.code, seen.problem);
    const at = (seen.source as { path: string }).path;
    found = { kind: "folder", location: at, signIn: false, name: path.posix.basename(at) || at };
  } else {
    const seen = await readGithub(loc, creates);
    if (!seen) throw refuseLocation("bad_request", problemText("githubUnread", { owner: SIGN_IN_OWNER }));
    found = { kind: "github", location: loc.url, signIn: seen.signIn, name: loc.repo };
  }
  return db.transaction(async (tx) => {
    const actor = await currentMutationActor(tx, ctx, null, "request");
    if ((found.kind === "folder" || found.signIn) && !(await mayCreateProject(tx, actor))) throw refuse("forbidden", "refusal.checkFolder");
    return start(tx, actor, { ...found, ...how });
  }).catch(once);
}

export async function newCheck(ctx: Ctx, b: NewSecurityCheckBody): Promise<SecurityCheckDto> {
  const who = await readerOf(ctx);
  return securityCheck(ctx, b.projectId ? await ofProject(ctx, who, b.projectId, how(b)) : await ofLocation(ctx, who, b.location!, how(b)));
}
/** The same project, address or folder once more, by the rules of a new check; the earlier report stays as it is. */
export async function checkAgain(ctx: Ctx, id: string, b: SecurityCheckAgainBody): Promise<SecurityCheckDto> {
  const who = await readerOf(ctx), { check: x } = await reading(who, (tx) => checkRow(tx, who, id));
  return securityCheck(ctx, x.projectId ? await ofProject(ctx, who, x.projectId, how(b, x.kinds)) : await ofLocation(ctx, who, x.location!, how(b, x.kinds)));
}
/** Deleting one that is still going stops it: its job finds the row gone and removes its copy. */
export async function removeCheck(ctx: Ctx, id: string): Promise<void> {
  const who = await readerOf(ctx);
  await reading(who, async (tx) => {
    const actor = await currentMutationActor(tx, ctx, null, "request"), { check: x } = await checkRow(tx, { ...who, roles: actor.user.roles }, id);
    if (!(await mayRemove(tx, actor.user, x))) throw refuse("forbidden", "refusal.checkRemove");
    const gone = await tx.delete(c).where(eq(c.id, id)).returning({ id: c.id });
    if (gone.length) await recordActivity(tx, actor, { action: "aidlc.security_remove", target: target(x), before: { ...place(x), state: x.state } });
  });
}
