// A project's design in Figma as the web reads it (docs/aidlc/rancangan-figma.md, step 3): the project's choice and its
// file, a run's newest design and its stored pictures. Nothing here calls Figma; `figma-job.ts` draws.
import { DESIGN_LIMITS, type DesignBasis, type DesignCall, type DesignCheck, type DesignJobState, type DesignScreen, type DesignSpot, type FigmaChoice, figmaUrl } from "@starterkit/shared/aidlc/figma";
import { EVENT_TITLES } from "@starterkit/shared/aidlc/event-titles";
import { designsFirst, type RunState } from "@starterkit/shared/aidlc/run";
import type { AidlcDesignCheckDto, AidlcProjectDto, AidlcRunDesignDto } from "@starterkit/shared/contracts/aidlc";
import { and, asc, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { existsSync, lstatSync, readdirSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { db, type InTx, type Tx } from "../../kernel/db";
import { notFound } from "../../kernel/errors";
import { log } from "../../kernel/log";
import type { Ctx } from "../auth";
import { spaces as spaceTable, withSpace } from "../spaces";
import { dbFolder } from "./attachments";
import { aidlcDecisions as dec, aidlcDesignPictures as pic, aidlcProjects as p, type aidlcProjects, aidlcDesigns as g, aidlcRuns as r } from "./schema";
import { agentsFor, latestOrgPolicy } from "./org-policy";
import { conditionalAgents } from "./rules";
import { inSpace, iso, reposRoot, runRow } from "./service";

/** Where stored pictures live: beside the projects, one folder per database, space and design, never in a repository. */
export const designsRoot = () => path.join(reposRoot() ?? path.join(tmpdir(), "aidlc-worker"), ".aidlc-designs", dbFolder());
export const pictureFile = (x: { spaceId: string; designId: string; id: string }) => path.join(designsRoot(), x.spaceId, x.designId, `${x.id}.png`);

/** The project's Figma choice, its file, the design system's version with its screens, and how its newest job went. */
export async function projectFigma(tx: InTx, x: typeof aidlcProjects.$inferSelect): Promise<Omit<AidlcProjectDto["figma"], "beforePlan">> {
  const of = and(eq(g.spaceId, x.spaceId), eq(g.projectId, x.id));
  const [last] = await tx.select({ state: g.state, created: g.createdAt, finished: g.finishedAt }).from(g).where(of).orderBy(desc(g.createdAt), desc(g.id)).limit(1);
  const [done] = await tx.select({ version: g.version, screens: g.screens }).from(g).where(and(of, eq(g.state, "done"))).orderBy(desc(g.createdAt), desc(g.id)).limit(1);
  return {
    choice: x.figma as FigmaChoice, url: x.figmaFileKey ? figmaUrl(x.figmaFileKey) : null,
    version: done?.version ?? null, screens: done ? (done.screens as DesignScreen[]).length : 0,
    last: last ? { state: last.state as DesignJobState, at: iso(last.finished ?? last.created) } : null,
  };
}

/** When a drawing's cost counts: when it ended, or began while it still draws. One that waits has no time and no cost. */
export const drawnAt = sql<Date>`coalesce(${g.finishedAt}, ${g.startedAt})`.mapWith(g.finishedAt);

/** What each project's drawings in Figma cost since a moment, of one part's requests when `part` is given. */
export async function drawnSince(tx: InTx, projectIds: string[], since: Date, part?: string) {
  if (!projectIds.length) return [];
  return tx.select({ projectId: g.projectId, usd: sql<number>`sum(${g.costUsd})`.mapWith(Number) }).from(g)
    .innerJoin(r, and(eq(r.spaceId, g.spaceId), eq(r.id, g.runId)))
    .where(and(inArray(g.projectId, projectIds), gte(drawnAt, since), part ? eq(r.area, part) : undefined)).groupBy(g.projectId);
}

export const mergeOf = (run: RunState) => run.log.findLast((e) => e.title === EVENT_TITLES.merged);
/** The run's own merge commit, shortened, by what the engine wrote when it made it. */
export const mergedAs = (run: RunState) => /^Merged into main as ([0-9a-f]{7,40})\.$/.exec(mergeOf(run)?.text ?? "")?.[1];

/** Whether the agent that draws is on: in the project, and not turned off everywhere by an Admin. */
export const designerOn = async (tx: InTx, x: { agentRoles: string[] | null }) => agentsFor(conditionalAgents(x), await latestOrgPolicy(tx)).includes("Designer");

/** The design round a plan is asked with (a new app designed before its code), while it waits for its approval; else null. */
export const planRound = (run: RunState): number | null => (run.stage === "g1" && designsFirst(run) ? run.designRound ?? null : null);
type RunRow = Pick<typeof r.$inferSelect, "id" | "spaceId" | "projectId" | "figma" | "record">;
/**
 * What this plan's approval waits for: null when nothing (another run, another stage, or Figma or its agent is off now, so
 * the design stays in the project's files), else the newest drawing of its round, if there is one yet.
 */
export async function planDesign(tx: InTx, run: RunRow): Promise<{ design: typeof g.$inferSelect | null } | null> {
  const round = run.figma ? planRound((run.record as { run: RunState }).run) : null;
  if (round === null) return null;
  const [x] = await tx.select({ figma: p.figma, agentRoles: p.agentRoles }).from(p).where(and(eq(p.spaceId, run.spaceId), eq(p.id, run.projectId)));
  if (x?.figma !== "on" || !(await designerOn(tx, x))) return null;
  const [d] = await tx.select().from(g).where(and(eq(g.spaceId, run.spaceId), eq(g.runId, run.id), eq(g.basis, "design"), eq(g.round, round), ne(g.state, "skipped"))).orderBy(desc(g.createdAt), desc(g.id)).limit(1);
  return { design: d ?? null };
}

/** The design approved with a run's plan, by its last G1 approval; null when that plan was approved without one. */
export async function approvedDesign(tx: InTx, spaceId: string, runId: string): Promise<string | null> {
  const [last] = await tx.select({ designId: dec.designId }).from(dec).where(and(eq(dec.spaceId, spaceId), eq(dec.runId, runId), eq(dec.gate, "g1"), eq(dec.choice, "approve"))).orderBy(desc(dec.seq)).limit(1);
  return last?.designId ?? null;
}

/**
 * The pictures of the design approved with a run's plan, as the Software Engineer and QA get them; none when the plan was
 * approved without one. Only the bytes the engine stored: one that is gone or was changed is left out and logged.
 */
export async function approvedPictures(on: Tx, spaceId: string, runId: string): Promise<{ name: string; file: string }[]> {
  const rows = await withSpace({ spaceIds: [spaceId], userId: null }, async (tx) => {
    const id = await approvedDesign(tx, spaceId, runId);
    return id ? tx.select().from(pic).where(and(eq(pic.spaceId, spaceId), eq(pic.designId, id))).orderBy(asc(pic.position)) : [];
  }, on);
  const out: { name: string; file: string }[] = [];
  for (const x of rows) {
    if (await storedBytes(x)) out.push({ name: `${x.key.replace("/", "-")}.png`, file: pictureFile(x) });
    else log.error({ picture: x.id, design: x.designId }, "aidlc: a stored design picture is missing or was changed");
  }
  return out;
}

/** Whether the drawing touched the Figma file: from the first call that writes in it. */
export const designBegun = (calls: unknown) => (calls as DesignCall[]).some((c) => c.step === "file" || c.step === "version");

/** The engine's notes without Figma's own node ids. */
function notes(c: DesignCheck | null): AidlcDesignCheckDto | null {
  if (!c?.done) return c && { done: false };
  const spots = (xs: readonly DesignSpot[]) => xs.map(({ key, count }) => ({ key, count }));
  return {
    done: true, loose: spots(c.loose), unsure: spots(c.unsure), contrastUnsure: spots(c.contrastUnsure), controls: c.controls,
    contrast: c.contrast.map(({ kind, colours, on, ratio, needs, places }) => ({ kind, colours, on, ratio, needs, places: spots(places) })),
  };
}

/** The run's newest design, whatever its state, with its pictures once done; null: none was ever asked for. */
export function runDesign(ctx: Ctx, runId: string): Promise<AidlcRunDesignDto> {
  return inSpace(ctx, async (tx) => {
    const run = await runRow(tx, ctx.space!.id, runId);
    const [x] = await tx.select().from(g).where(and(eq(g.spaceId, run.spaceId), eq(g.runId, run.id))).orderBy(desc(g.createdAt), desc(g.id)).limit(1);
    const plan = await planDesign(tx, run), state = plan?.design?.state;
    const wait = !plan ? "none" as const : state === "done" ? "ready" as const : state === "failed" ? "failed" as const : "waiting" as const;
    if (!x) return { design: null, plan: wait };
    const pictures = x.state === "done"
      ? await tx.select({ id: pic.id, key: pic.key, width: pic.width, height: pic.height }).from(pic).where(and(eq(pic.spaceId, x.spaceId), eq(pic.designId, x.id))).orderBy(asc(pic.position))
      : [];
    const merge = mergedAs((run.record as { run: RunState }).run);
    return {
      plan: wait,
      design: {
        id: x.id, state: x.state as DesignJobState, basis: x.basis as DesignBasis, begun: designBegun(x.calls), keptVersion: x.keptVersion, commit: x.commit, laterApp: x.basis === "app" && !!x.commit && !!merge && !x.commit.startsWith(merge), reason: x.reason, mayRetry: x.state === "failed" && (x.basis === "app" || plan?.design?.id === x.id) && ctx.space!.can.has("aidlc.manage"), version: x.version, screens: x.screens as DesignScreen[], notInCode: x.notInCode ?? [],
        check: notes(x.checked as DesignCheck | null), pictures, createdAt: iso(x.createdAt), finishedAt: x.finishedAt && iso(x.finishedAt),
      },
    };
  });
}

/**
 * One stored picture of a done design. Its bytes must still be the ones the engine stored: people approve a plan by these
 * pictures, so a file that is gone or was changed on disk is not shown.
 */
export async function designPicture(ctx: Ctx, designId: string, id: string): Promise<Response> {
  const x = await inSpace(ctx, async (tx) => {
    const [row] = await tx.select({ id: pic.id, spaceId: pic.spaceId, designId: pic.designId, size: pic.size, sha256: pic.sha256 }).from(pic)
      .innerJoin(g, and(eq(g.spaceId, pic.spaceId), eq(g.id, pic.designId)))
      .where(and(eq(pic.id, id), eq(pic.designId, designId), eq(pic.spaceId, ctx.space!.id), eq(g.state, "done")));
    return row;
  });
  if (!x) throw notFound("picture");
  const bytes = await storedBytes(x);
  if (!bytes) {
    log.error({ picture: x.id, design: x.designId }, "aidlc: a stored design picture is missing or was changed");
    throw notFound("picture");
  }
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });
}

/** A stored picture's bytes, only while they are the ones the engine stored. */
async function storedBytes(x: { spaceId: string; designId: string; id: string; size: number; sha256: string }) {
  const at = pictureFile(x);
  const bytes = Bun.file(at).size === x.size && x.size <= DESIGN_LIMITS.bytes ? await readFile(at).catch(() => null) : null;
  return bytes && new Bun.CryptoHasher("sha256").update(bytes).digest("hex") === x.sha256 ? bytes : null;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/**
 * The folders of pictures no design holds any more (a worker that died while it stored them; a run, project or space
 * deleted), once they are 24 hours old. Only folders named by an id, as this module makes them. Returns how many went.
 */
export async function purgeDesigns(on: Tx = db, now = Date.now()): Promise<number> {
  const root = designsRoot(), isFolder = (f: string) => { try { return lstatSync(f).isDirectory(); } catch { return false; } };
  if (!existsSync(root)) return 0;
  const ids = (await on.select({ id: spaceTable.id }).from(spaceTable)).map((x) => x.id);
  const kept = ids.length ? await withSpace({ spaceIds: ids, userId: null }, (tx) => tx.select({ id: g.id }).from(g).where(inArray(g.state, ["running", "done"])), on) : [];
  const known = new Set(kept.map((x) => x.id));
  let gone = 0;
  for (const space of readdirSync(root).filter((x) => ID.test(x) && isFolder(path.join(root, x)))) {
    const dir = path.join(root, space);
    for (const id of readdirSync(dir)) {
      const folder = path.join(dir, id);
      if (!ID.test(id) || known.has(id) || !isFolder(folder) || lstatSync(folder).mtimeMs > now - 86_400_000) continue;
      rmSync(folder, { recursive: true, force: true });
      gone++;
    }
    if (!ids.includes(space) && readdirSync(dir).length === 0) rmSync(dir, { recursive: true, force: true });
  }
  return gone;
}
