import { and, eq, inArray, lt, max, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type Tx } from "../../kernel/db";
import { log } from "../../kernel/log";
import { spaces as spaceTable, withSpace } from "../spaces";
import { cutBlock } from "./rules";
import { aidlcActivity as a } from "./schema";
import { activityChanged } from "./stream";

/**
 * Live activity's limits (design ruling, 23 Dec 2026; estimates to check against the second real run): a block, one insert,
 * the blocks shown per agent attempt and per run, and how long they are kept. Each limit passed writes one line saying so.
 */
export const ACTIVITY = { blockBytes: 4096, batchBytes: 65_536, batchBlocks: 50, flushMs: 500, perAttempt: 2000, perRun: 12_000, days: 7, purgeMax: 10_000 };
export type ActivityLimits = typeof ACTIVITY;
export const STEP_SHORTENED = "Output shortened: the rest of this agent's work in this step is not shown here. The Activity tab keeps what it did.";
export const RUN_SHORTENED = "Output shortened: the rest of the work on this request is not shown here. Its Activity tab keeps what was done.";

type Block = { actor: string; block: string };

/**
 * Where one step's live activity goes: `push` takes each block the engine passes on (already censored there), `close`
 * writes what is left; the worker closes it when the step ends, also when it fails. Blocks are written in batches, outside
 * the step's transaction; a batch that fails is logged and dropped, never failing the step (the run log stays whole).
 * An attempt is the blocks of one agent in a row within the step.
 *
 * Censoring happens in the engine, on the whole block, before it gets here; the 4 KB cut here comes after it, so a cut
 * never leaves half a secret that no pattern knows (worker.test "a secret across the 4 KB line"). Known limit (design
 * ruling, 23 Dec 2026): censoring reads one block at a time, so a token the model itself writes over two blocks keeps the
 * half without its prefix. Transport never splits a block (stream-json, whole messages and tool calls).
 */
export function activitySink(at: { spaceId: string; runId: string }, on: Tx = db, limits: ActivityLimits = ACTIVITY) {
  let pending: Block[] = [], bytes = 0;
  let actor: string | null = null, inAttempt = 0, attemptFull = false;
  let next: number | null = null, runFull = false, closed = false;
  let chain: Promise<void> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function write(take: Block[]) {
    await withSpace({ spaceIds: [at.spaceId], userId: null }, async (tx) => {
      if (next === null) {
        const [m] = await tx.select({ n: max(a.seq) }).from(a).where(eq(a.runId, at.runId));
        next = (m?.n ?? 0) + 1;
        // Past the run's share and its line: nothing more (the line is written once, at perRun + 1).
        runFull = next > limits.perRun + 1;
      }
      const rows: (typeof a.$inferInsert)[] = [];
      for (const x of take) {
        if (runFull) break;
        const full = next! > limits.perRun;
        rows.push({ id: Bun.randomUUIDv7(), spaceId: at.spaceId, runId: at.runId, seq: next!, actor: x.actor, block: full ? RUN_SHORTENED : x.block });
        next! += 1;
        if (full) runFull = true;
      }
      // One insert stays within batchBytes.
      let chunk: typeof rows = [], size = 0;
      for (const row of rows) {
        const b = Buffer.byteLength(row.block);
        if (chunk.length && size + b > limits.batchBytes) { await tx.insert(a).values(chunk); chunk = []; size = 0; }
        chunk.push(row); size += b;
      }
      if (chunk.length) await tx.insert(a).values(chunk);
      if (rows.length) await activityChanged(tx, at.spaceId, at.runId, rows.at(-1)!.seq);
    }, on);
  }
  function flush() {
    clearTimeout(timer); timer = undefined;
    if (!pending.length) return;
    const take = pending; pending = []; bytes = 0;
    chain = chain.then(() => write(take)).catch((e: unknown) => {
      // The seq is read again on the next batch, so a failed one leaves no gap that blocks the rest.
      next = null;
      log.warn({ error: e instanceof Error ? e.name : "unknown" }, "aidlc: live activity not written");
    });
  }
  return {
    push(who: string, block: string) {
      if (closed || runFull) return;
      if (who !== actor) { actor = who; inAttempt = 0; attemptFull = false; }
      if (attemptFull) return;
      const shown = inAttempt >= limits.perAttempt ? STEP_SHORTENED : cutBlock(block, limits.blockBytes);
      if (shown === STEP_SHORTENED) attemptFull = true; else inAttempt += 1;
      pending.push({ actor: who, block: shown });
      bytes += Buffer.byteLength(shown);
      if (pending.length >= limits.batchBlocks || bytes >= limits.batchBytes) flush();
      else timer ??= setTimeout(flush, limits.flushMs);
    },
    /** Writes what is left and waits for every batch; the sink takes nothing after. */
    async close() {
      closed = true;
      flush();
      await chain;
    },
  };
}

/**
 * The janitor's share (every 5 minutes): activity older than ACTIVITY.days goes, at most purgeMax rows a run. A run's last
 * block keeps its number with its text emptied (review, 23 Dec 2026): a run that waits a week at a gate and goes on
 * numbers on from there and stays past its run limit, so a reader's `after` still finds what comes next. Answers how many
 * rows went or were emptied.
 */
export async function purgeActivity(on: Tx = db, now = new Date()): Promise<number> {
  const ids = (await on.select({ id: spaceTable.id }).from(spaceTable)).map((x) => x.id);
  if (!ids.length) return 0;
  const cutoff = new Date(now.getTime() - ACTIVITY.days * 86_400_000);
  return withSpace({ spaceIds: ids, userId: null }, async (tx) => {
    const b = alias(a, "later");
    const last = tx.select({ seq: max(b.seq) }).from(b).where(eq(b.runId, a.runId));
    const old = tx.select({ id: a.id }).from(a).where(and(inArray(a.spaceId, ids), lt(a.at, cutoff), lt(a.seq, last))).limit(ACTIVITY.purgeMax);
    const gone = (await tx.delete(a).where(inArray(a.id, old)).returning({ id: a.id })).length;
    const emptied = await tx.update(a).set({ block: "" }).where(and(inArray(a.spaceId, ids), lt(a.at, cutoff), ne(a.block, ""))).returning({ id: a.id });
    return gone + emptied.length;
  }, on);
}
