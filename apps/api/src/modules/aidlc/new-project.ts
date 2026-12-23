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
import { eq } from "drizzle-orm";
import { z } from "zod";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { projectSlug, readLocation } from "@starterkit/shared/aidlc/new-project";
import { DEFAULT_SLA_HOURS } from "@starterkit/shared/aidlc/settings";
import type { AidlcNewProjectDto, NewAidlcProjectBody } from "@starterkit/shared/contracts/aidlc";
import { db, type InTx } from "../../kernel/db";
import { ApiError } from "../../kernel/errors";
import { enqueue, type JobHandler, QUEUES } from "../../kernel/jobs";
import { recordActivity } from "../audit";
import { type Ctx, currentMutationActor } from "../auth";
import { createSpaceFor, removeSpaceFor, withSpace } from "../spaces";
import { users } from "../users";
import { checkLocation, type Source } from "./new-project-check";
import { allowPushToMain, removeSetupFolder, setupRepo } from "./new-project-setup";
import { isProjectCreator } from "./admin-creators";
import { latestOrgPolicy } from "./org-policy";
import { aidlcProjects as p } from "./schema";
import { APP_ROOT, inSpace, manager, projectDto, projectRow, reposRoot } from "./service";

/**
 * Who may create a project (PRD 0.74 "Siapa"): the app's Admin, read again inside the transaction. The one place this
 * is decided; the per-person "Can create projects" switch (PRD 0.74, built separately) belongs here too.
 */
export async function mayCreateProject(tx: InTx, ctx: Ctx): Promise<boolean> {
  const actor = await currentMutationActor(tx, ctx, null, "request");
  return isAppAdmin(actor.user.roles) || (await isProjectCreator(tx, actor.user.id));
}
const NOT_ALLOWED = "Ask an Admin for access to create projects.";

const target = (x: { id: string; name: string }) => ({ type: "aidlc_project", id: x.id, label: x.name });
/** What the activity log keeps of where the code came from: never more than the address or the path. */
const sourceShown = (s: Source) => (s.kind === "github" ? { kind: s.kind, url: s.url } : s.kind === "folder" ? { kind: s.kind, path: s.path } : { kind: s.kind });

export async function newProject(ctx: Ctx, b: NewAidlcProjectBody): Promise<AidlcNewProjectDto> {
  if (!(await db.transaction((tx) => mayCreateProject(tx, ctx)))) throw new ApiError("forbidden", NOT_ALLOWED);
  const root = reposRoot();
  if (!root) throw new ApiError("bad_request", "AI-DLC projects are not set up on this server: set AIDLC_REPOS_ROOT.");
  const read = b.location?.trim() ? readLocation(b.location) : null;
  if (read && "problem" in read) throw new ApiError("bad_request", read.problem);
  const slug = projectSlug(b.name);
  const checked = await checkLocation(read, { root, appRoot: APP_ROOT, slug });
  if (!checked.ok) throw new ApiError(checked.code, checked.problem);
  const source = checked.source;
  return db.transaction(async (tx) => {
    if (!(await mayCreateProject(tx, ctx))) throw new ApiError("forbidden", NOT_ALLOWED);
    const space = await createSpaceFor(tx, ctx, { code: slug, name: b.name.trim() }, ["aidlc_owner"]);
    const slaHours = (await latestOrgPolicy(tx))?.slaHours ?? DEFAULT_SLA_HOURS;
    const id = Bun.randomUUIDv7();
    const x = await withSpace({ spaceIds: [space.id], userId: ctx.user.id }, async (s) => {
      // Decision 34: every project made here runs live.
      const [row] = await s.insert(p).values({ id, spaceId: space.id, name: b.name.trim(), repoPath: slug, slaHours, live: true, setup: "pending", setupSource: source }).returning();
      await recordActivity(s, ctx, { action: "aidlc.project_create", target: target(row!), after: { name: row!.name, repoPath: row!.repoPath, slaHours, source: sourceShown(source) } });
      await enqueue(QUEUES.aidlcSetup, { spaceId: space.id, projectId: id, by: ctx.user.id }, { key: id, tx: s });
      return projectDto(s, row!);
    }, tx);
    return { spaceId: space.id, project: x };
  });
}

/** `by`: who created the project or pressed Retry; the source's push setting is logged as them. */
const Job = z.object({ spaceId: z.uuid(), projectId: z.uuid(), by: z.uuid() });

/**
 * The worker's job: make the folder, then mark the setup ready or failed in words. It may run again after a crash and
 * changes nothing the second time (`setupRepo`). The source's push setting is the last step, logged once, as the
 * project's creator.
 */
export async function setupProjectJob(on: typeof db, data: unknown): Promise<void> {
  const job = Job.parse(data);
  const { spaceId, projectId } = job;
  const at = { spaceIds: [spaceId], userId: null };
  const [x] = await withSpace(at, (tx) => tx.select().from(p).where(eq(p.id, projectId)), on);
  if (!x || x.setup !== "pending") return;
  const root = reposRoot();
  const source = x.setupSource as Source | null;
  let error: string | null = root && source ? null : "AI-DLC projects are not set up on this server: set AIDLC_REPOS_ROOT.";
  if (!error) {
    const out = await setupRepo(source!, { root: root!, slug: x.repoPath, projectId });
    if (!out.ok) error = out.error;
    else if (source!.kind === "folder" && !(await allowPushToMain(source!.path))) error = `Couldn't let the source folder take pushes to its main. Check that ${BRAND.name} may write to it.`;
  }
  await withSpace(at, async (tx) => {
    const [now] = await tx.select().from(p).where(eq(p.id, projectId)).for("update");
    if (!now || now.setup !== "pending") return;
    await tx.update(p).set({ setup: error ? "failed" : "ready", setupError: error }).where(eq(p.id, projectId));
    if (!error && source!.kind === "folder") {
      const [by] = await tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, job.by));
      if (by) await recordActivity(tx, { user: by }, { action: "aidlc.setup_push", target: target(now), after: { source: source!.path } });
    }
  }, on);
}

export const setupHandlers = (on: typeof db): Record<typeof QUEUES.aidlcSetup, JobHandler> => ({
  [QUEUES.aidlcSetup]: async (job) => { await setupProjectJob(on, job.data); },
});

/** Retry (Setup failed): the job again, under the project's key, so it never runs beside one still active. */
export function retrySetup(ctx: Ctx) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    if (x.setup !== "failed") throw new ApiError("invalid_state", "This project's setup has not failed, so there is nothing to try again.");
    const [y] = await tx.update(p).set({ setup: "pending", setupError: null }).where(eq(p.id, x.id)).returning();
    await recordActivity(tx, actor, { action: "aidlc.setup_retry", target: target(x), after: { retry: true } });
    await enqueue(QUEUES.aidlcSetup, { spaceId: x.spaceId, projectId: x.id, by: actor.user.id }, { key: x.id, tx });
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
    if (x.setup !== "failed") throw new ApiError("invalid_state", "Only a project whose setup failed can be removed here.");
    await recordActivity(tx, actor, { action: "aidlc.project_remove", target: target(x), before: { name: x.name, source: x.setupSource ? sourceShown(x.setupSource as Source) : null } });
    await removeSpaceFor(tx, x.spaceId);
    return x;
  });
  const root = reposRoot();
  if (root) await removeSetupFolder({ root, slug: x.repoPath, projectId: x.id });
}
