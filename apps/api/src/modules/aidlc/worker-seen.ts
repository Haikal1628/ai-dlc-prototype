// Whether the worker runs (PRD 12.0: never silent without a status). Without it no request, project setup or release moves,
// and nothing else would say so: the worker writes the time every SEEN_MS, and a page asks how old that is.
import { sql } from "drizzle-orm";
import type { AidlcWorkerDto } from "@starterkit/shared/contracts/aidlc";
import { db } from "../../kernel/db";
import { errorDetail } from "../../kernel/errors";
import { workerAlive } from "../../kernel/jobs";
import { log } from "../../kernel/log";
import { aidlcOrg as org } from "./schema";

const SEEN_MS = 15_000;
/** Seconds without a sign of the worker before a page says it is off: four signs missed, so a restart is never one. */
const OFF_AFTER_S = 60;

/** The worker's sign of life. Written only while its queue loops run: a worker that hangs is as good as off. */
export function startWorkerSeen(on: typeof db, alive: () => boolean = workerAlive, everyMs = SEEN_MS): () => Promise<void> {
  let writing: Promise<unknown> | null = null;
  const tick = () => {
    if (writing || !alive()) return;
    writing = on.insert(org).values({ id: true, workerSeenAt: sql`now()` }).onConflictDoUpdate({ target: org.id, set: { workerSeenAt: sql`now()` } })
      .catch((e: unknown) => log.error({ err: errorDetail(e) }, "aidlc: the worker's sign of life was not written")).finally(() => (writing = null));
  };
  tick();
  const timer = setInterval(tick, everyMs);
  return async () => {
    clearInterval(timer);
    await writing;
  };
}

/** Both times are the database's, so a server whose clock is off changes nothing. */
export async function workerSeen(): Promise<AidlcWorkerDto> {
  const [o] = await db.select({ at: org.workerSeenAt, on: sql<boolean | null>`${org.workerSeenAt} > now() - make_interval(secs => ${OFF_AFTER_S})` }).from(org);
  return { on: o?.on ?? false, at: o?.at?.toISOString() ?? null };
}
