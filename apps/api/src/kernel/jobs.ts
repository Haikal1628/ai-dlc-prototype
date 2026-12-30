// The job kernel: pg-boss queues in PostgreSQL, no broker. pg-boss's schema is installed by
// db:migrate (migrateJobs, as the owner); here pg-boss runs with migrate: false, as the app role, over a Bun SQL pool of
// its own.
import { SQL } from "bun";
import { REPORT_LIMITS } from "@starterkit/shared/reports";
import { sql } from "drizzle-orm";
import { fromBunSql, fromDrizzle, PgBoss, type ConstructorOptions, type JobResult, type QueueOptions } from "pg-boss";
import type { InTx } from "./db";
import { loadJobsConfig } from "./config";
import { errorDetail } from "./errors";
import { log } from "./log";

/**
 * The queues. A module that runs background work adds its queue here, with its concurrency and options, and registers
 * its handler in src/worker.ts. Each job carries a key (the record it works on): see `enqueue`.
 */
export const QUEUES = {
  /** Housekeeping that a module runs off the request path (e.g. ensureMonthPartitions, kernel/partitions.ts). */
  maintenance: "maintenance",
  mappingExecute: "mappings.execute",
  reportSend: "reports.send",
  reportMake: "reports.make",
  approvalRecipients: "approval_recipients",
  notificationFanout: "notification_fanout",
  notificationEmail: "notification_email",
  notificationSweep: "notification_reconcile",
  /** One step of an AI-DLC run (DEC-066): a decision's git effect or the next agent step; one queued and one active per run. */
  aidlcAdvance: "aidlc.advance",
  /** Parts (PRD 0.85): commit a project's saved parts into its repository's .aidlc/project.json on main; one per project. */
  aidlcPartsWrite: "aidlc.parts_write",
  /** The gate clock (Q2): every 5 minutes, wake the runs waiting on a person past their time; one at a time. */
  aidlcSla: "aidlc.sla",
  /** The daily summary (F-A12): 08:00 Asia/Jakarta, one per person. */
  aidlcDigest: "aidlc.digest",
  /** Every minute: the runs sent while AI was stopped start once both kill switches are off (a crash loses none). */
  aidlcStart: "aidlc.start",
  /** New project (F-A5): make its folder; one per project, so a Retry never runs beside a job still active. */
  aidlcSetup: "aidlc.setup",
  /** F-A5: send a run's approved merge to its project's source folder or GitHub repository, never forced; one per run. */
  aidlcPush: "aidlc.push",
  /** Look at one project's live app now: a person turned it off or on (PRD 8.6); one per project. */
  aidlcLive: "aidlc.live",
  /** After a merge: the project's oldest waiting design is drawn in Figma; one per project, since two would write one file. */
  aidlcFigma: "aidlc.figma",
  /** A security check of a whole repository (PRD 19.9); one per check, and one at a time in a worker: its scanners are heavy. */
  aidlcSecurity: "aidlc.security",
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Jobs of one queue a worker process runs at once (WorkerTuning.concurrency overrides it). */
export const CONCURRENCY: Record<QueueName, number> = { "mappings.execute": 2, "reports.send": 2, "reports.make": REPORT_LIMITS.concurrentJobs, maintenance: 1, approval_recipients: 1, notification_fanout: 2, notification_email: 4, notification_reconcile: 1, "aidlc.advance": 2 , "aidlc.parts_write": 1, "aidlc.sla": 1, "aidlc.digest": 1, "aidlc.start": 1, "aidlc.setup": 1, "aidlc.push": 1, "aidlc.live": 1, "aidlc.figma": 1, "aidlc.security": 1 };

/**
 * Queue options that boss() writes to every queue on start (create, then update, so an existing queue takes a change).
 * heartbeatSeconds: a running handler refreshes its job every heartbeatSeconds / 2 (pg-boss's default refresh); a job
 * whose worker died is failed and retried once its heartbeat is that old, plus up to one supervise pass (60 s), instead
 * of waiting out expireInSeconds (pg-boss's default 900 s, still the bound on a handler that is alive but stuck). A
 * handler past its expiry is failed and its signal aborted (JobHandler `signal`). Set expireInSeconds above a queue's
 * longest legitimate run.
 */
export const QUEUE_OPTIONS: Record<QueueName, QueueOptions> = {
  "mappings.execute": { heartbeatSeconds: 30, expireInSeconds: 330 },
  "reports.send": { heartbeatSeconds: 30, expireInSeconds: 330 },
  "reports.make": { heartbeatSeconds: 30, expireInSeconds: 630 },
  maintenance: { heartbeatSeconds: 30, expireInSeconds: 600 },
  approval_recipients: { heartbeatSeconds: 30, expireInSeconds: 600 },
  notification_fanout: { heartbeatSeconds: 30, expireInSeconds: 120, retryLimit: 5, retryDelay: 5, retryBackoff: true },
  notification_email: { heartbeatSeconds: 30, expireInSeconds: 120, retryLimit: 2, retryDelay: 30 },
  notification_reconcile: { heartbeatSeconds: 30, expireInSeconds: 600 },
  // An agent step may run a model for hours and nothing limits it (PRD 1.27), so the expiry is pg-boss's longest, 24 h;
  // a worker that died is caught by its heartbeat instead.
  "aidlc.advance": { heartbeatSeconds: 30, expireInSeconds: 24 * 60 * 60 },
  "aidlc.parts_write": { heartbeatSeconds: 30, expireInSeconds: 300 },
  "aidlc.sla": { heartbeatSeconds: 30, expireInSeconds: 300 },
  "aidlc.digest": { heartbeatSeconds: 30, expireInSeconds: 600 },
  "aidlc.start": { heartbeatSeconds: 30, expireInSeconds: 300 },
  // A copy from GitHub may take minutes (setupRepo allows 10).
  "aidlc.setup": { heartbeatSeconds: 30, expireInSeconds: 900 },
  "aidlc.push": { heartbeatSeconds: 30, expireInSeconds: 900, retryLimit: 5, retryDelay: 30, retryBackoff: true },
  "aidlc.live": { heartbeatSeconds: 30, expireInSeconds: 900 },
  // Agent calls, like aidlc.advance: no time limit.
  "aidlc.figma": { heartbeatSeconds: 30, expireInSeconds: 24 * 60 * 60 },
  "aidlc.security": { heartbeatSeconds: 30, expireInSeconds: 24 * 60 * 60 },
};

/** The cron time zone of every schedule. */
export const JOB_TZ = "Asia/Jakarta";

/**
 * How long stop() waits for running jobs: 5 s under the pod's default terminationGracePeriodSeconds (30 s), so the jobs
 * still running are failed (and retried by another worker) before the kill instead of waiting out their heartbeat.
 */
const STOP_GRACE_MS = 25_000;

/** A job's handler; `signal` aborts when pg-boss gave the job up (expired, or the worker stops past its grace). */
/**
 * `final`: this is the job's last attempt (its retries are used up), so a throw now fails it for good; a handler whose
 * failure would leave work stuck acts on it (the aidlc worker parks the run, Q65).
 */
export type JobHandler = (job: { id: string; data: unknown; signal?: AbortSignal; final?: boolean }) => Promise<void>;
/** Whether a fetched job (with metadata) is on its last attempt. */
const lastTry = (job: { retryCount: number; retryLimit: number }) => job.retryCount >= job.retryLimit;

let pool: SQL | undefined;
/**
 * pg-boss's pool: DATABASE_URL, JOBS_POOL_MAX connections (3 by default, apart from the API's and the worker's pools),
 * the API pool's timeouts (its statements are short). Opened on first use, so db:migrate can import QUEUES without a
 * DATABASE_URL.
 */
function jobsPool(): SQL {
  if (pool) return pool;
  const { DATABASE_URL, JOBS_POOL_MAX } = loadJobsConfig(process.env);
  return (pool = new SQL(DATABASE_URL, { max: JOBS_POOL_MAX, connection: { statement_timeout: 5000, idle_in_transaction_session_timeout: 10000 } }));
}

/**
 * pg-boss over Bun's SQL. Bun hands a uuid[] back as its text ("{a,b}"), where pg-boss reads a list: the refresh of a
 * running job (every heartbeatSeconds / 2) then never found that job among the ids, and aborted its signal as if another
 * worker had taken it. Every handler that heeds its signal was cut off after 15 s.
 */
function bunDb(): NonNullable<ConstructorOptions["db"]> {
  const db = fromBunSql(jobsPool());
  return {
    ...db,
    async executeSql(text, values) {
      const out = await db.executeSql(text, values);
      for (const row of out.rows as { ids?: unknown }[]) if (typeof row.ids === "string") row.ids = row.ids.slice(1, -1).split(",").filter(Boolean);
      return out;
    },
  };
}

function newBoss(options: ConstructorOptions): PgBoss {
  const b = new PgBoss({ db: bunDb(), migrate: false, ...options });
  b.on("error", (err) => log.error({ err: errorDetail(err) }, "job queue error"));
  return b;
}

let producer: Promise<PgBoss> | undefined;
/**
 * The process's pg-boss for sending and reading jobs (no maintenance, no cron), started on first use. It brings every
 * queue in line with QUEUE_OPTIONS (`ensureQueues`).
 */
export function boss(): Promise<PgBoss> {
  producer ??= (async () => {
    const b = newBoss({ supervise: false, schedule: false });
    await b.start();
    await syncQueues(b, QUEUE_OPTIONS);
    return b;
  })().catch((err: unknown) => {
    producer = undefined;
    throw err;
  });
  return producer;
}

/**
 * Creates the queues that don't exist yet, all `stately` (per key at most one job queued and one active; a queue's
 * policy is fixed once created), then writes `options` to each, existing ones included (pg-boss's createQueue leaves an
 * existing queue as it is). A job keeps the options its queue had when it was sent. Retries (2) and retention stay
 * pg-boss's defaults.
 */
export async function ensureQueues(options: Record<QueueName, QueueOptions> = QUEUE_OPTIONS): Promise<void> {
  await syncQueues(await boss(), options);
}

const wakeOnCommit = (name: QueueName) => name === QUEUES.notificationFanout || name === QUEUES.approvalRecipients;

async function syncQueues(b: PgBoss, options: Record<QueueName, QueueOptions>): Promise<void> {
  for (const name of Object.values(QUEUES)) {
    const notify = wakeOnCommit(name);
    await b.createQueue(name, { notify, policy: name === QUEUES.notificationFanout || name === QUEUES.notificationEmail ? "standard" : "stately", ...options[name] });
    await b.updateQueue(name, { ...options[name], notify });
  }
}

/**
 * Queues a job of `queue` under `key` (the record it works on), to start no sooner than `startAfter`; `id` = the
 * job's id when the caller keeps it; `tx` = the transaction to write the job in, so it commits (or
 * not) with the caller's rows; `singletonSeconds` = at most one job of that key in each such slot of time. Null when a
 * job with that key is already queued: the two are merged (one queued and one
 * active per key, never two of either).
 */
export async function enqueue(queue: QueueName, data: object, opts: { key: string; startAfter?: Date; id?: string; tx?: InTx; singletonSeconds?: number }): Promise<string | null> {
  return (await boss()).send(queue, data, {
    singletonKey: opts.key, startAfter: opts.startAfter, id: opts.id, singletonSeconds: opts.singletonSeconds, ...(opts.tx ? { db: fromDrizzle(opts.tx, sql) } : {}),
  });
}

/**
 * Whether job `id` of `queue` may still run: queued, waiting for a retry or running. False once it completed, failed
 * for good or was cancelled, and for a job pg-boss doesn't have (never sent, or deleted after its retention).
 */
export async function jobAlive(queue: QueueName, id: string): Promise<boolean> {
  const job = await (await boss()).getJobById(queue, id);
  return !!job && (job.state === "created" || job.state === "retry" || job.state === "active");
}

/**
 * Sends `data` to `queue` under `key` on every `cron` occurrence, evaluated in Asia/Jakarta. Replaces the schedule of
 * the same queue and key. Occurrences missed while no worker ran come as one job for the latest of them (catch-up).
 */
export async function scheduleEvery(queue: QueueName, key: string, cron: string, data: object): Promise<void> {
  await (await boss()).schedule(queue, cron, data, { tz: JOB_TZ, key, singletonKey: key, missed: "once" });
}

export async function unschedule(queue: QueueName, key: string): Promise<void> {
  await (await boss()).unschedule(queue, key);
}

/** pg-boss intervals a test shortens, and per-queue concurrency it changes; production keeps the defaults. */
export type WorkerTuning = { pollingSeconds?: number; superviseSeconds?: number; concurrency?: Partial<Record<QueueName, number>> };

const running = new Set<PgBoss>();

/**
 * Runs `handlers`, each queue at most CONCURRENCY[queue] jobs at once in this process, plus pg-boss's maintenance
 * (expiry of jobs whose worker died) and the cron. A handler that throws fails the job, which pg-boss retries. Returns
 * stop: it takes no new job, waits for the running ones (STOP_GRACE_MS at most) and fails what is still running.
 */
export async function startWorker(handlers: Partial<Record<QueueName, JobHandler>>, tuning: WorkerTuning = {}): Promise<() => Promise<void>> {
  const { pollingSeconds = 2, superviseSeconds = 60, concurrency = {} } = tuning;
  for (const [queue, limit] of Object.entries(concurrency)) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Worker concurrency must be a positive integer.");
    if (queue === QUEUES.reportMake && limit > CONCURRENCY[queue]) throw new Error("At most two reports may run per worker.");
  }
  await boss(); // the queues exist
  // reindex: false: REINDEX needs the owner, and the worker connects as the app role.
  const b = newBoss({ supervise: true, schedule: true, reindex: false, useListenNotify: true, superviseIntervalSeconds: superviseSeconds, monitorIntervalSeconds: superviseSeconds });
  await b.start();
  for (const [queue, handle] of Object.entries(handlers) as [QueueName, JobHandler][]) {
    const options = { localConcurrency: concurrency[queue] ?? CONCURRENCY[queue], pollingIntervalSeconds: pollingSeconds };
    if (wakeOnCommit(queue)) {
      // PostgreSQL coalesces identical NOTIFYs in a transaction. Each busy slot checks once more for work
      // after its job, then sleeps on an empty fetch. One job per callback keeps pg-boss's expiry and ack per job.
      for (let slot = 0; slot < options.localConcurrency; slot++) {
        const registered: Promise<string> = b.work(queue, { pollingIntervalSeconds: pollingSeconds, perJobResults: true, includeMetadata: true }, async ([job]): Promise<JobResult[]> => {
          if (!job) return [];
          try {
            job.signal.throwIfAborted();
            await handle({ ...job, final: lastTry(job) });
            return [{ id: job.id, status: "completed" }];
          } catch (error) {
            return [{ id: job.id, status: "failed", output: errorDetail(error) }];
          } finally {
            b.notifyWorker(await registered);
          }
        });
        await registered;
      }
    } else {
      await b.work(queue, { ...options, includeMetadata: true }, async ([job]) => { if (job) await handle({ ...job, final: lastTry(job) }); });
    }
  }
  running.add(b);
  return async () => {
    running.delete(b);
    await b.stop({ graceful: true, timeout: STOP_GRACE_MS, close: false });
  };
}

/** Takes no new job of `queue` in this process and waits for its running ones, however long they take. The other queues go on. */
export async function finishQueue(queue: QueueName): Promise<void> {
  await Promise.all([...running].map((b) => b.offWork(queue, { wait: true })));
}

/**
 * True while a worker runs and each of its queue loops has fetched within 60 s or holds a job (the worker's /healthz).
 * A worker with no handlers counts as alive while started.
 */
export function workerAlive(now = Date.now()): boolean {
  if (!running.size) return false;
  for (const b of running) {
    for (const w of b.getWipData()) if (w.count === 0 && now - (w.lastFetchedOn ?? w.createdOn) > 60_000) return false;
  }
  return true;
}

/** Stops the sending pg-boss and closes pg-boss's pool (after every stop() returned; the worker's shutdown). */
export async function closeJobs(): Promise<void> {
  const b = producer && (await producer.catch(() => undefined));
  producer = undefined;
  await b?.stop({ graceful: false, close: false });
  await pool?.close();
  pool = undefined;
}

/** Whether `cron` is a schedule pg-boss accepts, evaluated in Asia/Jakarta (a schedule a user enters, at save). */
export async function isCron(cron: string): Promise<boolean> {
  const b = await boss();
  try {
    b.previewSchedule(cron, { tz: JOB_TZ, count: 1 });
    return true;
  } catch {
    return false;
  }
}
