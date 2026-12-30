/**
 * What a project that is set up can still have done to it (PRD 1.31, Alvien, 23 Dec 2026): connected to an empty GitHub
 * repository, archived and restored, or deleted.
 *
 * Connect: only a project that sends its code nowhere yet, only an empty repository of the one owner this computer signs
 * in for; the code so far is sent right away through the push job (`source-push.ts`), never here. Archive: its space is
 * archived, so nothing in it starts or changes and the everyday lists leave it out; its history stays. Delete: the app's
 * Admin, with the project's name typed; the space goes with every request, decision and log line in it, and so does what
 * the app made on this computer (the project's folder when it carries the app's mark, its work folders, its attached
 * files). GitHub or a source folder is never touched. Archive and Delete wait while a request is going or a test server of
 * the project still runs, so no process is left without its record. The live app is people's own: archiving leaves it as it
 * is, still looked at (`live-watch.ts`), and a project is deleted only once someone has turned it off, since its files and
 * what it saved go too.
 */
import { and, desc, eq } from "drizzle-orm";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { problemText, readLocation, SIGN_IN_OWNER } from "@starterkit/shared/aidlc/new-project";
import { ENDED_STAGES } from "@starterkit/shared/aidlc/run";
import type { ArchiveAidlcProjectBody, ConnectAidlcProjectBody, DeleteAidlcProjectBody } from "@starterkit/shared/contracts/aidlc";
import { db, type InTx } from "../../kernel/db";
import { enqueue, QUEUES } from "../../kernel/jobs";
import { trySessionLock } from "../../kernel/locks";
import { recordActivity } from "../audit";
import type { Ctx } from "../auth";
import { isSpaceArchived, removeSpaceFor, setSpaceArchivedFor } from "../spaces";
import { attachmentsRoot } from "./attachments";
import { designsRoot } from "./designs";
import { checkGithub, type LsRemote, type Source } from "./new-project-check";
import { removeSetupFolder, setAsideSetupFolder } from "./new-project-setup";
import { refuse, refuseLocation } from "./refuse";
import { aidlcProjects as p, aidlcRuns as r } from "./schema";
import { deployHome, inSpace, liveSlot, manager, projectDto, projectRow, reposRoot } from "./service";

/** A name as a page shows it: a browser draws several spaces as one, so that is what the person types. */
const oneSpace = (name: string) => name.trim().replace(/\s+/g, " ");
const target = (x: { id: string; name: string }) => ({ type: "aidlc_project", id: x.id, label: x.name });

export async function connectProject(ctx: Ctx, b: ConnectAidlcProjectBody, deps: { lsRemote?: LsRemote } = {}) {
  const free = (x: typeof p.$inferSelect) => {
    if (x.setup !== "ready") throw refuse("invalid_state", "refusal.sourceSetup");
    const kind = (x.setupSource as Source | null)?.kind;
    if (kind === "folder" || kind === "github") throw refuse("invalid_state", "refusal.sourceAlready");
  };
  // Who may and whether there is anything to connect, before GitHub is asked; both again under the lock below.
  await inSpace(ctx, async (tx) => { await manager(tx, ctx); free(await projectRow(tx, ctx.space!.id)); });
  const loc = readLocation(b.location);
  if ("problem" in loc) throw refuseLocation("bad_request", loc.problem);
  if (loc.kind !== "github") throw refuseLocation("bad_request", problemText("notGithub", { owner: SIGN_IN_OWNER }));
  if (loc.owner !== SIGN_IN_OWNER) throw refuseLocation("bad_request", problemText("otherOwner", { owner: SIGN_IN_OWNER }));
  const read = await checkGithub(loc, deps.lsRemote);
  if (!read.ok) throw refuseLocation(read.code, read.problem);
  const source = read.source;
  if (source.kind !== "github" || !source.empty) throw refuseLocation("bad_request", problemText("notEmpty"));
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id, true);
    free(x);
    const [y] = await tx.update(p).set({ setupSource: { ...(x.setupSource as object | null), ...source } }).where(eq(p.id, x.id)).returning();
    await recordActivity(tx, actor, { action: "aidlc.project_connect", target: target(x), after: { url: source.url } });
    // The newest merge carries every one before it; the sweep writes the line of the older ones.
    const [last] = await tx.select({ id: r.id }).from(r).where(and(eq(r.spaceId, x.spaceId), eq(r.projectId, x.id), eq(r.stage, "merged"))).orderBy(desc(r.updatedAt)).limit(1);
    if (last) await enqueue(QUEUES.aidlcPush, { spaceId: x.spaceId, runId: last.id }, { key: last.id, tx });
    return projectDto(tx, y!);
  });
}

/**
 * The first request still going (its number), or null. An ended one has nothing pending and a parked one waits for a
 * person, also when it stopped before it started (its start is still kept as pending); any other pending effect (a merge,
 * a deploy) is work under way.
 */
async function going(tx: InTx, projectId: string): Promise<number | null> {
  const runs = await tx.select({ number: r.number, stage: r.stage, source: r.source, record: r.record }).from(r).where(eq(r.projectId, projectId));
  const x = runs.find((v) => {
    if (v.source === "recorded") return false;
    if (v.stage !== "parked" && !(ENDED_STAGES as readonly string[]).includes(v.stage)) return true;
    const pending = (v.record as { run?: { applying?: { kind: string } | null } }).run?.applying;
    return !!pending && pending.kind !== "start";
  });
  return x?.number ?? null;
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
};
/** Whether a server the project started (a request's test server, staging, production unless `live` is false) still runs. An unreadable record counts as one. */
export function serverRuns(home: string, live = true): boolean {
  return ["preview", "deploy"].some((d) => {
    const dir = path.join(home, d);
    return existsSync(dir) && readdirSync(dir).filter((f) => /^(run-\d+|staging|production)\.json$/.test(f) && (live || f !== "production.json")).some((f) => {
      try {
        const pid = (JSON.parse(readFileSync(path.join(dir, f), "utf8")) as { pid?: unknown }).pid;
        return typeof pid === "number" && alive(pid);
      } catch {
        return true;
      }
    });
  });
}

async function assertQuiet(tx: InTx, projectId: string, live: boolean): Promise<void> {
  const n = await going(tx, projectId);
  if (n !== null) throw refuse("invalid_state", "refusal.requestGoing", { n });
  if (serverRuns(deployHome(projectId), live)) throw refuse("invalid_state", "refusal.appRuns");
}

/**
 * Whether the live app stands still: none that the engine started, or one a person turned off and the worker has stopped.
 * The worker's word comes before the process number, which another program may have by now.
 */
function liveStands(x: typeof p.$inferSelect): boolean {
  const pid = liveSlot(x.id)?.pid ?? null;
  if (pid === null) return false;
  if (!x.liveOff) throw refuse("invalid_state", "refusal.liveOn");
  if (x.liveCheck?.why !== "off" && alive(pid)) throw refuse("invalid_state", "refusal.liveTurningOff");
  return true;
}

export function archiveProject(ctx: Ctx, b: ArchiveAidlcProjectBody) {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx, "aidlc.manage", { archivedToo: true });
    const x = await projectRow(tx, ctx.space!.id, true);
    const was = await isSpaceArchived(tx, x.spaceId);
    if (was === b.archived) return projectDto(tx, x);
    if (b.archived) {
      if (x.setup === "pending") throw refuse("invalid_state", "refusal.archiveSetup");
      await assertQuiet(tx, x.id, false);
    }
    await setSpaceArchivedFor(tx, x.spaceId, b.archived);
    await recordActivity(tx, actor, { action: "aidlc.project_archive", target: target(x), before: { archived: was }, after: { archived: b.archived } });
    return projectDto(tx, x);
  });
}

export async function deleteProject(ctx: Ctx, b: DeleteAidlcProjectBody): Promise<void> {
  const { id } = await inSpace(ctx, (tx) => projectRow(tx, ctx.space!.id));
  // The project's turn lock: no request takes its turn while the project goes. And production's: nothing starts the live app.
  const held = await trySessionLock(db.$client, "aidlcProject", id, () => trySessionLock(db.$client, "aidlcProduction", id, async () => {
    const x = await inSpace(ctx, async (tx) => {
      const actor = await manager(tx, ctx, "aidlc.manage", { archivedToo: true });
      if (!isAppAdmin(actor.user.roles)) throw refuse("forbidden", "refusal.deleteAdmin");
      const x = await projectRow(tx, ctx.space!.id, true);
      if (oneSpace(b.name) !== oneSpace(x.name)) throw refuse("bad_request", "refusal.deleteName");
      if (x.setup === "pending") throw refuse("invalid_state", "refusal.deleteSetup");
      await assertQuiet(tx, x.id, !liveStands(x));
      const requests = await tx.$count(r, eq(r.projectId, x.id));
      const s = x.setupSource as Source | null;
      await recordActivity(tx, actor, {
        action: "aidlc.project_delete", target: target(x),
        before: { name: x.name, repoPath: x.repoPath, requests, source: s?.kind === "github" ? s.url : s?.kind === "folder" ? s.path : null },
      });
      await removeSpaceFor(tx, x.spaceId);
      // Aside before the commit, like Remove: a program holding the folder keeps the whole project.
      const root = reposRoot();
      try {
        return { ...x, root, aside: root ? setAsideSetupFolder({ root, slug: x.repoPath, projectId: x.id }) : null };
      } catch {
        throw refuse("invalid_state", "refusal.folderInUse");
      }
    });
    if (x.root) await removeSetupFolder({ root: x.root, slug: x.repoPath, projectId: x.id });
    // Each path is made of the app's own folder and an id from the database, never of a name a person typed.
    for (const dir of [x.aside, deployHome(x.id), path.join(tmpdir(), "aidlc-worker", x.id), path.join(attachmentsRoot(), x.spaceId), path.join(designsRoot(), x.spaceId)]) {
      // The project is gone already: a file still held is left for a cleanup by hand, never an error for the caller.
      try {
        if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      } catch { /* left behind */ }
    }
  }));
  if (held.held && !held.value.held) throw refuse("invalid_state", "refusal.workerLooks");
  if (!held.held) throw refuse("invalid_state", "refusal.aiStarts");
}
