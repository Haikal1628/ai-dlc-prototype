/**
 * The keys a project's releases need (kontrak G3 section 6): the deploy settings on main name them, the app's Admin fills
 * them in on the project's Settings, and only the worker reads a value, for a deploy step or to start the live app again.
 * Values are encrypted in `aidlc_deploy_keys` and never answered, logged or kept in the activity log. The file a person
 * could fill in before (`<deploy home>/deploy/secrets.json`) still counts where the page holds no value.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { isAppAdmin } from "@starterkit/shared/aidlc/app-admin";
import { deployOf } from "@starterkit/shared/aidlc/deploy";
import type { RunState } from "@starterkit/shared/aidlc/run";
import type { RunRecord } from "@starterkit/shared/aidlc/store";
import type { DeployKeyBody, DeployKeysDto } from "@starterkit/shared/contracts/aidlc";
import { decryptSecret, encryptSecret } from "../../kernel/crypto";
import type { InTx } from "../../kernel/db";
import { ApiError } from "../../kernel/errors";
import { enqueue, QUEUES } from "../../kernel/jobs";
import { recordActivity } from "../audit";
import type { Ctx } from "../auth";
import { isSpaceArchived } from "../spaces";
import { readSettings } from "./parts-git";
import { resolveRepo } from "./repos";
import { aidlcDeployKeys as k, aidlcRuns as r, deployKeyAad } from "./schema";
import { APP_ROOT, deployHome, inSpace, liveSlot, manager, namesOf, projectRow, reposRoot } from "./service";

/** The settings name at most 20 keys; the rest is what earlier versions used. */
const MAX_KEPT = 60;

/** A stored value, or null when it can't be decrypted (another DATA_ENCRYPTION_KEY since): the key counts as not set. */
function valueOf(projectId: string, x: { name: string; valueEnc: string }): string | null {
  try {
    return decryptSecret(x.valueEnc, deployKeyAad(projectId, x.name));
  } catch {
    return null;
  }
}

/** The project's keys with their values, for the worker only. */
export async function deployKeyValues(tx: InTx, projectId: string): Promise<Map<string, string>> {
  const rows = await tx.select({ name: k.name, valueEnc: k.valueEnc }).from(k).where(eq(k.projectId, projectId));
  return new Map(rows.flatMap((x) => { const v = valueOf(projectId, x); return v === null ? [] : [[x.name, v] as const]; }));
}

/** The names the file on this computer has a value for, read as the engine reads it (`homeSecrets`). */
function inFile(projectId: string): Set<string> {
  try {
    const x = JSON.parse(readFileSync(path.join(deployHome(projectId), "deploy", "secrets.json"), "utf8")) as Record<string, unknown>;
    return new Set(Object.entries(x).flatMap(([name, v]) => (typeof v === "string" && v ? [name] : [])));
  } catch {
    return new Set();
  }
}

/** What the last readiness check of a stopped request asked for: main's settings may have changed since. */
const asked = (run: RunState): string[] => run.log.findLast((e) => e.readiness)?.readiness?.secrets.map((s) => s.name) ?? [];

async function settingsOn(repoPath: string): Promise<{ settings: DeployKeysDto["settings"]; names: string[] }> {
  const repo = resolveRepo(repoPath, reposRoot(), APP_ROOT), read = "problem" in repo ? null : await readSettings(repo.path);
  if (!read) return { settings: "unreadable", names: [] };
  const deploy = deployOf(read.raw.deploy);
  return !deploy ? { settings: "none", names: [] } : deploy.ok ? { settings: "ok", names: deploy.deploy.production.secrets } : { settings: "broken", names: [] };
}

/** Whoever manages the project reads which keys it needs and which are filled in; never a value. */
export async function deployKeys(ctx: Ctx): Promise<DeployKeysDto> {
  const { x, rows, by, stopped, archived } = await inSpace(ctx, async (tx) => {
    const x = await projectRow(tx, ctx.space!.id);
    const rows = await tx.select().from(k).where(eq(k.projectId, x.id)).orderBy(asc(k.name));
    const parked = await tx.select({ id: r.id, number: r.number, record: r.record }).from(r).where(and(eq(r.projectId, x.id), eq(r.stage, "parked"))).orderBy(asc(r.number));
    const stopped = parked.map((y) => ({ id: y.id, number: y.number, run: (y.record as RunRecord).run })).filter((y) => y.run.parkCause === "deployNotReady");
    return { x, rows, by: await namesOf(tx, rows.map((y) => y.setBy)), stopped, archived: await isSpaceArchived(tx, x.spaceId) };
  });
  // Read from git after the transaction, so a slow disk holds no connection of the pool.
  const { settings, names } = await settingsOn(x.repoPath), file = inFile(x.id), kept = new Map(rows.map((y) => [y.name, y]));
  const needed = [...new Set([...names, ...stopped.flatMap((y) => asked(y.run))])];
  return {
    settings,
    keys: [...needed, ...rows.map((y) => y.name).filter((n) => !needed.includes(n))].map((name) => {
      const y = kept.get(name), app = y !== undefined && valueOf(x.id, y) !== null;
      return {
        name, needed: needed.includes(name), from: app ? "app" as const : file.has(name) ? "file" as const : null,
        at: app ? y.setAt.toISOString() : null, byName: app ? by.get(y.setBy) ?? null : null,
      };
    }),
    waiting: stopped.map((y) => ({ id: y.id, number: y.number })),
    mayEdit: isAppAdmin(ctx.user.roles) && !archived,
  };
}

/** The app's Admin fills a key in, replaces it, or removes it (`value` null). A running live app keeps the old value until it starts again. */
export async function setDeployKey(ctx: Ctx, b: DeployKeyBody): Promise<DeployKeysDto> {
  await inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx);
    if (!isAppAdmin(actor.user.roles)) throw new ApiError("forbidden", "Only an Admin can fill in deploy keys.");
    // The project's row lock: two people never both pass the limit, or write two entries for one change.
    const x = await projectRow(tx, ctx.space!.id, true), at = and(eq(k.projectId, x.id), eq(k.name, b.name));
    const had = (await tx.select({ name: k.name }).from(k).where(at)).length > 0;
    if (b.value === null) {
      if (!had && inFile(x.id).has(b.name)) throw new ApiError("invalid_state", "This key is in a file on the server, so it can't be removed here. Fill in a value here to use that one instead.");
      if (!had) return;
      await tx.delete(k).where(at);
    } else {
      if (!had && (await tx.$count(k, eq(k.projectId, x.id))) >= MAX_KEPT) throw new ApiError("invalid_state", "This project keeps too many deploy keys. Remove the ones that are not used any more first.");
      const row = { valueEnc: encryptSecret(b.value, deployKeyAad(x.id, b.name)), setBy: actor.user.id, setAt: new Date() };
      await tx.insert(k).values({ spaceId: x.spaceId, projectId: x.id, name: b.name, ...row }).onConflictDoUpdate({ target: [k.projectId, k.name], set: row });
    }
    await recordActivity(tx, actor, {
      action: "aidlc.deploy_key", target: { type: "aidlc_project", id: x.id, label: x.name },
      before: { key: b.name, set: had }, after: { key: b.name, set: b.value !== null },
    });
    // A live app that could not start without this key starts now, not at the worker's next look.
    if (b.value !== null && x.liveCheck?.why === "key" && liveSlot(x.id)) await enqueue(QUEUES.aidlcLive, { spaceId: x.spaceId, projectId: x.id }, { key: x.id, tx });
  });
  return deployKeys(ctx);
}
