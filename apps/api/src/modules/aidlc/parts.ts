import { and, asc, count, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { matchPart, partId, partsRefusal, stubSuggest, SUGGEST_AGAIN_MAX, takenFrom, WHOLE_APP, type Part } from "@starterkit/shared/aidlc/parts";
import type { AidlcPartsDto, MatchPartBody, MatchPartDto, PlacePartBody, PlacePartDto, SavePartsBody, SuggestPartsBody, SuggestPartsDto } from "@starterkit/shared/contracts/aidlc";
import type { db, InTx } from "../../kernel/db";
import { enqueue, QUEUES } from "../../kernel/jobs";
import { recordActivity } from "../audit";
import type { Ctx } from "../auth";
import { withSpace } from "../spaces";
import { users } from "../users";
import { readSettings, codeFolders, FEATURES, partsBase, topFolders, writeAreas, type RepoSettings } from "./parts-git";
import { keptReason, refuse, refuseAs } from "./refuse";
import { resolveRepo } from "./repos";
import { aidlcParts as pt, aidlcProjects as p, aidlcRuns as r } from "./schema";
import { aheadOfNew } from "./rules";
import { APP_ROOT, inSpace, iso, manager, member, orgKilled, projectRow, reposRoot, setupBlocks, slotRuns, slotsOf } from "./service";

/**
 * Parts (PRD 0.85; the engine's areas, contract 0.79 §3). The database holds the web's copy; saving enqueues
 * `aidlc.parts_write`, whose worker commits the list into the target repository's `.aidlc/project.json` on main.
 *
 * The model behind "Suggest parts", "Add a part" and a request's part is the `PartsModel` port. Only the stub exists:
 * word rules, no call, no cost. The real one (Claude Opus 5.5, effort medium, its cost recorded like any agent call) is
 * added once Alvien approves the key and the spend (PRD 0.88).
 */
export interface PartsModel {
  suggest(i: { description: string; folders: readonly string[]; base: string }): Promise<Part[]>;
  place(sentence: string, parts: readonly Part[], base: string): Promise<{ part: Part; takenFrom: string | null }>;
  match(text: string, parts: readonly Part[]): Promise<{ id: string; word: string | null }>;
}
export const stubModel: PartsModel = {
  suggest: async (i) => stubSuggest(i),
  place: async (sentence, parts, base) => {
    const [made] = stubSuggest({ description: sentence, folders: [], base });
    const taken = takenFrom(sentence, parts);
    let id = made!.id;
    for (let n = 2; parts.some((x) => x.id === id); n++) id = `${made!.id}-${n}`;
    return { part: { ...made!, id, paths: [`${base}${id}/`] }, takenFrom: taken };
  },
  match: async (text, parts) => matchPart(text, parts),
};
const model = (): PartsModel => stubModel;

const WEEK = 7 * 86_400_000;
const target = (x: { id: string; name: string }) => ({ type: "aidlc_project", id: x.id, label: x.name });
const shape = (x: typeof pt.$inferSelect): Part => ({ id: x.key, name: x.name, sentence: x.sentence, paths: x.paths });
const rowsOf = (tx: InTx, projectId: string) => tx.select().from(pt).where(eq(pt.projectId, projectId)).orderBy(asc(pt.position));

/** The target repository's settings on main, or null when the repository or its settings are not there. */
async function settingsOf(repoPath: string): Promise<{ dir: string; s: RepoSettings } | null> {
  const repo = resolveRepo(repoPath, reposRoot(), APP_ROOT);
  if ("problem" in repo) return null;
  const s = await readSettings(repo.path);
  return s ? { dir: repo.path, s } : null;
}

/** Where the code is: the settings' builderPaths, or "src/" when the repository names none (or is not there). */
const builderOf = (s: RepoSettings | undefined) => (s?.builderPaths.length ? s.builderPaths : ["src/"]);
/** Where a new part's folder goes: in the settings' first builderPath, or "src/" when the repository names none (or is not there). */
const baseOf = async (repo: { dir: string; s: RepoSettings } | null) => partsBase(repo?.dir ?? null, repo?.s.builderPaths[0] ?? "src/");

/** A part the requester chose (PRD 1.10): one the project has now, or the whole app. */
function chosenPart(id: string, parts: readonly Part[]): string {
  if (id !== WHOLE_APP && !parts.some((y) => y.id === id)) throw refuse("invalid_state", "refusal.partGone");
  return id;
}
/** A request's part: the one chosen, else read from its words; null for the whole app. */
export async function requestArea(tx: InTx, projectId: string, text: string, chosen?: string): Promise<string | null> {
  const parts = (await rowsOf(tx, projectId)).map(shape);
  if (chosen) return chosenPart(chosen, parts) === WHOLE_APP ? null : chosen;
  if (!parts.length) return null;
  const m = await model().match(text, parts);
  return m.id === WHOLE_APP ? null : m.id;
}

/** The Parts tab: every member reads it. */
export function partsOf(ctx: Ctx): Promise<AidlcPartsDto> {
  return inSpace(ctx, async (tx) => partsDto(tx, await projectRow(tx, ctx.space!.id)));
}
async function partsDto(tx: InTx, x: typeof p.$inferSelect): Promise<AidlcPartsDto> {
  const rows = await rowsOf(tx, x.id);
  const since = new Date(Date.now() - WEEK);
  const runs = await tx.select({ area: r.area, n: count() }).from(r).where(and(eq(r.projectId, x.id), isNotNull(r.area), gte(r.createdAt, since))).groupBy(r.area);
  // Who usually works on a part: its most frequent requesters (up to 3), by name.
  const who = await tx.select({ area: r.area, name: users.name, n: count() }).from(r).innerJoin(users, eq(sql`${users.id}::text`, r.requester))
    .where(and(eq(r.projectId, x.id), isNotNull(r.area))).groupBy(r.area, users.name).orderBy(desc(count()), asc(users.name));
  const repo = await settingsOf(x.repoPath);
  return {
    parts: rows.map((y) => ({
      ...shape(y), runsThisWeek: runs.find((u) => u.area === y.key)?.n ?? 0,
      usual: who.filter((w) => w.area === y.key).slice(0, 3).map((w) => w.name),
    })),
    sharedPaths: repo?.s.sharedPaths ?? [],
    suggestsLeft: SUGGEST_AGAIN_MAX - x.partsSuggests,
    write: { state: x.partsWrite as AidlcPartsDto["write"]["state"], error: x.partsWriteError, reason: keptReason(x.partsWriteError), at: x.partsWriteAt ? iso(x.partsWriteAt) : null, commit: x.partsCommit },
  };
}

/**
 * "Suggest parts" (step 1) and "Suggest again" (Not quite, at most 5 per split). Nothing is saved but the split's
 * count: the suggestion is used only once the PO agrees and saves it.
 */
export function suggestParts(ctx: Ctx, b: SuggestPartsBody): Promise<SuggestPartsDto> {
  return inSpace(ctx, async (tx) => {
    await manager(tx, ctx, "aidlc.parts");
    const x = await projectRow(tx, ctx.space!.id, true);
    let used = b.again ? x.partsSuggests : 0;
    if (b.again && used >= SUGGEST_AGAIN_MAX) throw refuse("invalid_state", "refusal.partSuggestMax", { n: SUGGEST_AGAIN_MAX });
    if (b.again) used += 1;
    if (used !== x.partsSuggests) await tx.update(p).set({ partsSuggests: used }).where(eq(p.id, x.id));
    const repo = await settingsOf(x.repoPath);
    const base = await baseOf(repo), folders = repo ? await topFolders(repo.dir, base.endsWith(FEATURES) ? [base] : await codeFolders(repo.dir, repo.s.builderPaths)) : [];
    return { parts: await model().suggest({ description: b.description, folders, base }), suggestsLeft: SUGGEST_AGAIN_MAX - used };
  });
}

/** "Add a part": one sentence; the model places it and names the part it takes code from. Nothing is saved yet. */
export function placePart(ctx: Ctx, b: PlacePartBody): Promise<PlacePartDto> {
  return inSpace(ctx, async (tx) => {
    await manager(tx, ctx, "aidlc.parts");
    const x = await projectRow(tx, ctx.space!.id);
    const parts = (await rowsOf(tx, x.id)).map(shape);
    const out = await model().place(b.sentence, parts, await baseOf(await settingsOf(x.repoPath)));
    const from = out.takenFrom ? parts.find((y) => y.id === out.takenFrom) : undefined;
    return { part: out.part, takenFrom: from ? { id: from.id, name: from.name } : null };
  });
}

/** New request's check step: the part read from the words, or the whole app. Every member may ask. */
export function matchRequest(ctx: Ctx, b: MatchPartBody): Promise<MatchPartDto> {
  return inSpace(ctx, async (tx) => {
    await member(tx, ctx);
    const x = await projectRow(tx, ctx.space!.id);
    const parts = (await rowsOf(tx, x.id)).map(shape);
    const m = b.part ? { id: chosenPart(b.part, parts), word: null } : parts.length ? await model().match(b.text, parts) : { id: WHOLE_APP, word: null };
    const ahead = aheadOfNew(m.id, await slotsOf(tx, x.id), await slotRuns(tx, x.id));
    return {
      id: m.id, name: parts.find((y) => y.id === m.id)?.name ?? null, word: m.word, parts: parts.length, choices: parts.map((y) => ({ id: y.id, name: y.name })),
      ahead: ahead && { run: ahead.number, whole: ahead.lane === WHOLE_APP && parts.length > 0 }, aiStopped: !!x.killedAt || !!(await orgKilled(tx)),
    };
  });
}

/** "Looks right", Add, Rename and Remove: the whole list, checked against the repository's settings, then written by the worker. */
export function saveParts(ctx: Ctx, b: SavePartsBody): Promise<AidlcPartsDto> {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx, "aidlc.parts");
    const x = await projectRow(tx, ctx.space!.id, true);
    setupBlocks(x);
    // "app" names the whole app's turn (`WHOLE_APP`): a new part named App becomes app-2.
    const ids = new Set<string>([WHOLE_APP]);
    const parts: Part[] = b.parts.map((y) => {
      let id = y.id ?? partId(y.name);
      if (!y.id) for (let n = 2; ids.has(id); n++) id = `${partId(y.name)}-${n}`;
      ids.add(id);
      return { id, name: y.name, sentence: y.sentence, paths: y.paths };
    });
    const repo = await settingsOf(x.repoPath);
    const problem = partsRefusal(parts, { builderPaths: repo ? await codeFolders(repo.dir, builderOf(repo.s)) : builderOf(undefined), sharedPaths: repo?.s.sharedPaths ?? [] });
    if (problem) throw refuseAs("bad_request", problem);
    const rows = await rowsOf(tx, x.id), before = rows.map(shape);
    if (JSON.stringify(before) === JSON.stringify(parts)) return partsDto(tx, x);
    // A part kept by its key keeps the run whose turn it is (pesanan B3): a rename or a new part never frees it mid-step.
    const turn = new Map(rows.map((y) => [y.key, y.slotRunId]));
    await tx.delete(pt).where(eq(pt.projectId, x.id));
    if (parts.length) {
      await tx.insert(pt).values(parts.map((y, i) => ({ id: Bun.randomUUIDv7(), spaceId: x.spaceId, projectId: x.id, key: y.id, name: y.name, sentence: y.sentence, paths: y.paths, position: i, slotRunId: turn.get(y.id) ?? null })));
    }
    const [y] = await tx.update(p).set({ partsSuggests: 0, partsWrite: "pending", partsWriteError: null }).where(eq(p.id, x.id)).returning();
    await enqueue(QUEUES.aidlcPartsWrite, { spaceId: x.spaceId, projectId: x.id }, { key: x.id, tx });
    const names = (l: Part[]) => l.map((y) => `${y.name} (${y.paths.join(", ")})`);
    await recordActivity(tx, actor, { action: "aidlc.parts_save", target: target(x), before: { parts: names(before) }, after: { parts: names(parts) } });
    return partsDto(tx, y!);
  });
}

/** "Try again" after a failed write: the saved parts go to the worker once more. */
export function retryPartsWrite(ctx: Ctx): Promise<AidlcPartsDto> {
  return inSpace(ctx, async (tx) => {
    const actor = await manager(tx, ctx, "aidlc.parts");
    const x = await projectRow(tx, ctx.space!.id, true);
    setupBlocks(x);
    if (x.partsWrite !== "failed") throw refuse("invalid_state", "refusal.partsNotWaiting");
    const [y] = await tx.update(p).set({ partsWrite: "pending", partsWriteError: null }).where(eq(p.id, x.id)).returning();
    await enqueue(QUEUES.aidlcPartsWrite, { spaceId: x.spaceId, projectId: x.id }, { key: x.id, tx });
    await recordActivity(tx, actor, { action: "aidlc.parts_write", target: target(x), after: { retry: true } });
    return partsDto(tx, y!);
  });
}

const Job = z.object({ spaceId: z.uuid(), projectId: z.uuid() });
/** The project's git effect when the job runs, so the test can stand in for the repository. */
export type WriteAreas = typeof writeAreas;

/**
 * The worker's job: commit the saved parts on the target's main, then mark the write (written with its commit, or failed
 * in words). A retry after a crash between the two finds the same areas on main and only marks it.
 */
export async function writePartsJob(on: typeof db, data: unknown, write: WriteAreas = writeAreas): Promise<void> {
  const { spaceId, projectId } = Job.parse(data);
  const at = { spaceIds: [spaceId], userId: null };
  const read = await withSpace(at, async (tx) => {
    const [x] = await tx.select().from(p).where(eq(p.id, projectId));
    return x ? { x, parts: (await rowsOf(tx, projectId)).map(shape) } : null;
  }, on);
  if (!read || read.x.partsWrite === "idle") return;
  const repo = resolveRepo(read.x.repoPath, reposRoot(), APP_ROOT);
  const out = "problem" in repo
    ? { ok: false as const, error: repo.problem }
    : await write(repo.path, read.parts, read.parts.length ? `Parts: ${read.parts.map((y) => y.name).join(", ")}` : "Parts: none, the whole app");
  await withSpace(at, async (tx) => {
    // A save that came in meanwhile has its own job queued (one per project): its parts differ, so leave it pending.
    const now = (await rowsOf(tx, projectId)).map(shape);
    if (JSON.stringify(now) !== JSON.stringify(read.parts)) return;
    const done = out.ok ? { partsWrite: "written", partsCommit: out.commit, partsWriteError: null } : { partsWrite: "failed", partsWriteError: out.error };
    await tx.update(p).set({ ...done, partsWriteAt: new Date() }).where(eq(p.id, projectId));
  }, on);
}
