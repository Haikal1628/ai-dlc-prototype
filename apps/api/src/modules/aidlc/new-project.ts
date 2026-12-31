/**
 * New project (F-A5, PRD 0.74 "Project baru", design option C, 23 Dec 2026). `POST /v1/aidlc/projects` decides who may
 * (`mayCreateProject`, before anything is read), then checks the location (`checkLocation`: a problem is 400 under the
 * field, a taken name 409, nothing is made), then in one transaction makes the space, the creator its Product Owner, the
 * project (live, setup pending) and the setup job. The job makes the folder (`setupRepo`) and, last and for a folder on
 * this computer only, lets the source take pushes to its main, with its activity entry. Until the setup is ready no
 * request starts (`submitRun`). A failed setup says why; Retry queues the job again under the same key (never two at
 * once); Remove deletes the space, the project, its members and only the folder the job made.
 */
import { BRAND } from "@starterkit/shared/brand";
import { and, eq, inArray, sql } from "drizzle-orm";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { problemText, projectSlug, readLocation } from "@starterkit/shared/aidlc/new-project";
import { movesOf, OWN_PORTS_FILE, type PortClash } from "@starterkit/shared/aidlc/own-ports";
import { DEFAULT_SLA_HOURS, PLANNED_APP_AGENTS } from "@starterkit/shared/aidlc/settings";
import type { AidlcHomeQuery, AidlcNewProjectDto, AidlcOwnPortsBody, NewAidlcProjectBody } from "@starterkit/shared/contracts/aidlc";
import { keptText } from "@starterkit/shared/aidlc/kept-problems";
import { aidlcGithubPush } from "../../kernel/config";
import { db, type InTx } from "../../kernel/db";
import { enqueue, jobAlive, type JobHandler, QUEUES } from "../../kernel/jobs";
import { log } from "../../kernel/log";
import { recordActivity } from "../audit";
import { type Ctx, currentMutationActor } from "../auth";
import { createSpaceFor, removeSpaceFor, spaces as spaceTable, withSpace } from "../spaces";
import { users } from "../users";
import { isProjectCreator } from "./admin-creators";
import { changesProduction } from "./live-watch";
import { checkFolder, checkLocation, newAppSettings, type Source } from "./new-project-check";
import { allowPushToMain, removeSetupFolder, setAsideSetupFolder, setupRepo } from "./new-project-setup";
import { latestOrgPolicy } from "./org-policy";
import { lastRunOnMain } from "./parts-git";
import { resolveRepo } from "./repos";
import { refuse, refuseLocation } from "./refuse";
import { aidlcProjects as p } from "./schema";
import { moveBehind } from "./store";
import { APP_ROOT, homeOf, inSpace, manager, portClashIn, projectDto, projectRow, reposRoot, type Run, sendRun, wakeWaiting } from "./service";

/**
 * Who may create a project (PRD 0.74 "Siapa"): the app's Admin, read again inside the transaction. The one place this
 * is decided; the per-person "Can create projects" switch (PRD 0.74, built separately) belongs here too.
 */
export async function mayCreateProject(tx: InTx, ctx: Ctx): Promise<boolean> {
  const actor = await currentMutationActor(tx, ctx, null, "request");
  return isAppAdmin(actor.user.roles) || (await isProjectCreator(tx, actor.user.id));
}

/** Home with whether the caller may create a project, so the Projects page can enable "+ New project" or say why not. */
export async function homeWithCreate(ctx: Ctx, q: AidlcHomeQuery) {
  const [home, canCreateProject] = await Promise.all([homeOf(ctx, q), db.transaction((tx) => mayCreateProject(tx, ctx))]);
  const root = canCreateProject ? reposRoot() : null;
  return { canCreateProject, projectsRoot: root ? root.replaceAll("\\", "/") : null, githubPush: aidlcGithubPush(), ...home };
}

const target = (x: { id: string; name: string }) => ({ type: "aidlc_project", id: x.id, label: x.name });
/** What the activity log keeps of where the code came from: never more than the address or the path. */
const sourceShown = (s: Source) => (s.kind === "github" ? { kind: s.kind, url: s.url } : s.kind === "folder" ? { kind: s.kind, path: s.path } : { kind: s.kind });

/** Whether any project, in any space, already works in `root/<slug>`. */
async function repoPathTaken(tx: InTx, slug: string): Promise<boolean> {
  const ids = (await tx.select({ id: spaceTable.id }).from(spaceTable)).map((x) => x.id);
  if (!ids.length) return false;
  const [hit] = await withSpace({ spaceIds: ids, userId: null }, (s) =>
    s.select({ id: p.id }).from(p).where(and(inArray(p.spaceId, ids), sql`lower(${p.repoPath}) = ${slug}`)).limit(1), tx);
  return !!hit;
}

export async function newProject(ctx: Ctx, b: NewAidlcProjectBody): Promise<AidlcNewProjectDto> {
  // The idea is planned at once (PRD 1.53): refused, nothing is made; sent, it waits for the folder (`setupProjectJob`).
  const { first: plan, ...made } = await makeProject(ctx, b, b.idea ? { send: async (s, x) => (await sendRun(s, ctx, x, { title: x.name, text: b.idea!, product: "idea", ...(b.buildWith ? { buildWith: b.buildWith } : {}) })).made } : {});
  return { ...made, plan: plan && { runId: plan.id, number: plan.number } };
}
/** `check`: runs in the transaction before anything is made, and throws to refuse. `send`: the request sent with the project, which waits for its folder. */
export async function makeProject(ctx: Ctx, b: NewAidlcProjectBody, o: { check?: (tx: InTx) => Promise<void>; send?: (tx: InTx, x: typeof p.$inferSelect) => Promise<Run> }) {
  if (!(await db.transaction((tx) => mayCreateProject(tx, ctx)))) throw refuse("forbidden", "refusal.createNotAllowed");
  const root = reposRoot();
  if (!root) throw refuse("bad_request", "refusal.createNoRoot");
  const read = b.location?.trim() ? readLocation(b.location) : null;
  if (read && "problem" in read) throw refuseLocation("bad_request", read.problem);
  const slug = projectSlug(b.name);
  const checked = await checkLocation(read, { root, appRoot: APP_ROOT, slug });
  if (!checked.ok) throw refuseLocation(checked.code, checked.problem);
  const source = checked.source;
  return db.transaction(async (tx) => {
    if (!(await mayCreateProject(tx, ctx))) throw refuse("forbidden", "refusal.createNotAllowed");
    await o.check?.(tx);
    // An older project may already work in root/<slug>, its folder gone meanwhile (review I7).
    if (await repoPathTaken(tx, slug)) throw refuseLocation("duplicate", problemText("nameTaken"));
    const space = await createSpaceFor(tx, ctx, { code: slug, name: b.name.trim() }, ["aidlc_owner"]);
    const slaHours = (await latestOrgPolicy(tx))?.slaHours ?? DEFAULT_SLA_HOURS;
    const id = Bun.randomUUIDv7();
    const x = await withSpace({ spaceIds: [space.id], userId: ctx.user.id }, async (s) => {
      // Decision 34: every project made here runs live.
      // The setup job's id beside the source, so the sweep can tell a job that is gone (`setupSweep`).
      const job = Bun.randomUUIDv7();
      const [row] = await s.insert(p).values({ id, spaceId: space.id, name: b.name.trim(), repoPath: slug, slaHours, live: true, setup: "pending", setupSource: { ...source, job }, ...newAppSettings(source), ...(b.idea ? { agentRoles: [...PLANNED_APP_AGENTS] } : {}) }).returning();
      await recordActivity(s, ctx, { action: "aidlc.project_create", target: target(row!), after: { name: row!.name, repoPath: row!.repoPath, slaHours, source: sourceShown(source) } });
      await enqueue(QUEUES.aidlcSetup, { spaceId: space.id, projectId: id, by: ctx.user.id }, { key: id, tx: s, id: job });
      // Sent first: the answer says what its plan chose (`buildWith`).
      const first = o.send ? await o.send(s, row!) : null;
      return { project: await projectDto(s, row!), first };
    }, tx);
    return { spaceId: space.id, ...x };
  });
}

/** `by`: who created the project or pressed Retry; the source's push setting is logged as them. */
const Job = z.object({ spaceId: z.uuid(), projectId: z.uuid(), by: z.uuid() });

/** The new project's ports against the other projects' (`worker.ts`, which reads them with the engine). */
type ClashOf = (x: { id: string; repoPath: string }) => Promise<PortClash | null>;

/**
 * The worker's job: make the folder, then mark the setup ready or failed in words. It may run again after a crash and
 * changes nothing the second time (`setupRepo`). The source's push setting is the last step, logged once, as the
 * project's creator.
 */
export async function setupProjectJob(on: typeof db, data: unknown, o: { final?: boolean; setup?: typeof setupRepo; signal?: AbortSignal; clash?: ClashOf } = {}): Promise<void> {
  const job = Job.parse(data);
  const { spaceId, projectId } = job;
  const at = { spaceIds: [spaceId], userId: null };
  const [x] = await withSpace(at, (tx) => tx.select().from(p).where(eq(p.id, projectId)), on);
  if (!x || x.setup !== "pending") return;
  const root = reposRoot();
  const source = x.setupSource as Source | null;
  let error: string | null = root && source ? null : keptText("kept.noRoot");
  // The folder may have changed since Create (or since a Retry days later): checked again, and again before its config
  // is touched (review I3).
  const again = async () => {
    if (source?.kind !== "folder") return null;
    const c = await checkFolder(source.path, root!, APP_ROOT);
    return !c.ok ? c.problem : c.source.kind === "folder" && c.source.path !== source.path ? keptText("kept.moved") : null;
  };
  if (!error) error = await again();
  if (!error) {
    let out: Awaited<ReturnType<typeof setupRepo>>;
    try {
      out = await (o.setup ?? setupRepo)(source!, { root: root!, slug: x.repoPath, projectId, signal: o.signal });
    } catch (e) {
      // Thrown, not answered (a full disk, git missing): tried again by the queue; its last attempt fails in words, so
      // the project is never left pending with Retry and Remove both refused (design, 23 Dec 2026).
      if (!o.final) throw e;
      out = { ok: false, error: STOPPED };
    }
    if (!out.ok) error = out.error;
    else if (source!.kind === "folder" && (error = await again())) { /* refused in words */ }
    else if (source!.kind === "folder" && !(await allowPushToMain(source!.path))) error = keptText("kept.sourceClosed", { app: BRAND.name });
  }
  const repo = error ? null : resolveRepo(x.repoPath, root, APP_ROOT), last = repo && !("problem" in repo) ? await lastRunOnMain(repo.path) : 0;
  // PRD 19.6 R-4. It only tells: a comparison that fails leaves the project as ready as it is.
  const portClash = error ? null : await o.clash?.({ id: x.id, repoPath: x.repoPath }).catch(() => null);
  await withSpace(at, async (tx) => {
    const [now] = await tx.select().from(p).where(eq(p.id, projectId)).for("update");
    if (!now || now.setup !== "pending") return;
    await tx.update(p).set({ setup: error ? "failed" : "ready", setupError: error, ...(portClash ? { setupSource: { ...(now.setupSource as object), portClash } } : {}) }).where(eq(p.id, projectId));
    if (last) await moveBehind(tx, projectId, last);
    if (!error && source!.kind === "folder") {
      const [by] = await tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, job.by));
      if (by) await recordActivity(tx, { user: by }, { action: "aidlc.setup_push", target: target(now), after: { source: source!.path } });
    }
  }, on);
  // The plan sent with the project starts now; if this fails, the minute's sweep starts it.
  if (!error) await wakeWaiting(on, { projectId }).catch((e: unknown) => { log.warn({ projectId, error: e instanceof Error ? e.name : "unknown" }, "aidlc: starting a new project's plan failed; the sweep tries again"); });
}

export const setupHandlers = (on: typeof db, clash?: ClashOf): Record<typeof QUEUES.aidlcSetup, JobHandler> => ({
  [QUEUES.aidlcSetup]: async (job) => { await setupProjectJob(on, job.data, { final: job.final ?? false, signal: job.signal, clash }); },
});

const STOPPED = keptText("kept.stopped");

/**
 * Every minute (with the start sweep): a setup still pending whose job is gone (expired, or lost with no last attempt)
 * fails in words, so Retry and Remove open. A job still queued, waiting for a retry or running is left alone.
 */
export async function setupSweep(on: typeof db = db): Promise<number> {
  const ids = (await on.select({ id: spaceTable.id }).from(spaceTable)).map((x) => x.id);
  if (!ids.length) return 0;
  const at = { spaceIds: ids, userId: null };
  const waiting = await withSpace(at, (tx) => tx.select({ id: p.id, source: p.setupSource }).from(p).where(and(inArray(p.spaceId, ids), eq(p.setup, "pending"))), on);
  let failed = 0;
  for (const w of waiting) {
    const job = (w.source as { job?: unknown } | null)?.job;
    if (typeof job === "string" && (await jobAlive(QUEUES.aidlcSetup, job))) continue;
    await withSpace(at, async (tx) => {
      const [now] = await tx.select().from(p).where(eq(p.id, w.id)).for("update");
      if (!now || now.setup !== "pending" || (now.setupSource as { job?: unknown } | null)?.job !== job) return;
      await tx.update(p).set({ setup: "failed", setupError: STOPPED }).where(eq(p.id, w.id));
      failed++;
    }, on);
  }
  return failed;
}

/** Retry (Setup failed): the job again, under the project's key, so it never runs beside one still active. */
export function retrySetup(ctx: Ctx) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    if (x.setup !== "failed") throw refuse("invalid_state", "refusal.setupNotFailed");
    const job = Bun.randomUUIDv7();
    const [y] = await tx.update(p).set({ setup: "pending", setupError: null, setupSource: { ...(x.setupSource as object), job } }).where(eq(p.id, x.id)).returning();
    await recordActivity(tx, actor, { action: "aidlc.setup_retry", target: target(x), after: { retry: true } });
    await enqueue(QUEUES.aidlcSetup, { spaceId: x.spaceId, projectId: x.id, by: actor.user.id }, { key: x.id, tx, id: job });
    return projectDto(tx, y!);
  });
}

/**
 * The answer to a new project whose address another project here has too (PRD 19.6 R-4): its own two ports, written beside its
 * history and never into the code, or the same ones. Asked once, and not any more once a version of it went live.
 */
export function answerPorts(ctx: Ctx, b: AidlcOwnPortsBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    const clash = portClashIn(x);
    if (!clash) throw refuse("invalid_state", "refusal.portsNotNow");
    // A release under way read the old address already: the app would answer there while everything looks at the new one.
    if (await changesProduction(tx, x.id)) throw refuse("invalid_state", "refusal.liveBusy");
    if (b.own) {
      const repo = resolveRepo(x.repoPath, reposRoot(), APP_ROOT);
      if ("problem" in repo) throw refuse("invalid_state", "refusal.portsNoFolder");
      writeFileSync(path.join(repo.path, ".git", OWN_PORTS_FILE), `${JSON.stringify(movesOf(clash))}\n`);
    }
    const [y] = await tx.update(p).set({ setupSource: { ...(x.setupSource as object), portClash: null } }).where(eq(p.id, x.id)).returning();
    await recordActivity(tx, actor, { action: "aidlc.own_ports", target: target(x), after: { own: b.own, ...(b.own ? clash.own : {}) } });
    return projectDto(tx, y!);
  });
}

/**
 * Remove (Setup failed only): the space, the project and its members go, and the folder the job made, found again
 * inside the projects root and carrying this project's mark; a source folder or GitHub is never touched.
 */
export async function removeProject(ctx: Ctx): Promise<void> {
  const x = await inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    if (x.setup !== "failed") throw refuse("invalid_state", "refusal.setupNotRemovable");
    await recordActivity(tx, actor, { action: "aidlc.project_remove", target: target(x), before: { name: x.name, source: x.setupSource ? sourceShown(x.setupSource as Source) : null } });
    await removeSpaceFor(tx, x.spaceId);
    // The folder goes aside before the commit: if it can't (a program holds it), nothing is removed (review I6).
    const root = reposRoot();
    let aside: string | null = null;
    try {
      aside = root ? setAsideSetupFolder({ root, slug: x.repoPath, projectId: x.id }) : null;
    } catch {
      throw refuse("invalid_state", "refusal.folderInUse");
    }
    return { ...x, aside, root };
  });
  if (x.root) await removeSetupFolder({ root: x.root, slug: x.repoPath, projectId: x.id });
  if (x.aside) rmSync(x.aside, { recursive: true, force: true });
}
