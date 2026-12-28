// The worker process: same image as the API, `bun src/worker.ts`. Runs the job handlers and the cron on pg-boss
// (kernel/jobs.ts); its only port is the probe (GET /healthz on API_HOST:WORKER_HEALTH_PORT).
import { loadWorkerConfig, mailConfig } from "./kernel/config";
import { closeJobs, finishQueue, type JobHandler, QUEUES, type QueueName, scheduleEvery, startWorker, workerAlive } from "./kernel/jobs";
import { log } from "./kernel/log";
import { registerModuleDefinitions } from "./modules";
import { aidlcHandlers, DIGEST_CRON, digestHandlers, ensureReposRoot, startLiveWatch, startNoticeSweep, startWorkerSeen, stuckSweep } from "./modules/aidlc";
import { approvalRecipientHandlers, enqueueApprovalRecipients } from "./modules/approvals";
import { prepareReportWorker } from "./modules/reports";
import { mappingHandlers } from "./modules/mappings";
import { notificationHandlers } from "./modules/notifications";
import { workerDb, workerClient } from "./kernel/worker-db";

const { API_HOST, WORKER_HEALTH_PORT } = loadWorkerConfig(process.env);

/**
 * The job handlers, on the worker's pool (kernel/worker-db.ts `workerDb`): a module exports `<module>Handlers(workerDb)`
 * and it is spread in here; schedules (`scheduleEvery`) go right after startWorker.
 */
registerModuleDefinitions();
ensureReposRoot();
// Notification emails need the mail settings and the app's address. Without them the rest of the worker still runs. The
// message names the settings at fault, never a value.
let mail = true;
try {
  if (mailConfig().MAIL_TRANSPORT !== "smtp") log.warn("notification emails go to this log only: MAIL_TRANSPORT is not smtp");
} catch (e) {
  mail = false;
  log.error({ reason: (e as Error).message.replace("Invalid API configuration: ", "") }, "notification emails are off: check the mail settings");
}
let stopping = false;
const reports = await prepareReportWorker(workerDb);
const HANDLERS: Partial<Record<QueueName, JobHandler>> = { ...mappingHandlers(workerDb), ...reports.handlers, ...notificationHandlers(workerDb, mail), ...approvalRecipientHandlers(workerDb), ...aidlcHandlers(workerDb), ...digestHandlers(workerDb, () => stopping) };

const stopWorker = await startWorker(HANDLERS);
// So the website can say that the worker is off, once these signs stop.
const stopSeen = startWorkerSeen(workerDb);
// The AI-DLC gate clock (Q2): every 5 minutes, runs waiting on a person past their time escalate, then park.
await scheduleEvery(QUEUES.aidlcSla, "aidlc-sla", "*/5 * * * *", {});
// The AI-DLC daily summary: 08:00 Asia/Jakarta.
await scheduleEvery(QUEUES.aidlcDigest, "aidlc-digest", DIGEST_CRON, {});
// Notifications and emails that lost their job.
await scheduleEvery(QUEUES.notificationSweep, "notification-sweep", "*/5 * * * *", {});
// Who must act on an AI-DLC run now, and Stop AI, read from what is stored (F-A12).
const stopNotices = startNoticeSweep(workerDb);
// The live apps (PRD 8.6): one that ended with the computer is started again, and each is asked how it is doing.
const stopLiveWatch = startLiveWatch(workerDb);
// Requests sent while AI was stopped start once both kill switches are off: checked every minute, so a crash loses none.
await scheduleEvery(QUEUES.aidlcStart, "aidlc-start", "* * * * *", {});
// Q65: runs whose last job already failed for good let go of their project's turn, once, before new work comes in.
const stuck = await stuckSweep(workerDb).catch((e: unknown) => { log.error({ error: e instanceof Error ? e.name : "unknown" }, "aidlc: stuck run sweep failed"); return []; });
if (stuck.length) log.warn({ runs: stuck.length }, "aidlc: runs whose last step failed for good were let go");
// Include requests that were already waiting when the worker was deployed.
await workerDb.transaction(tx => enqueueApprovalRecipients(tx, {}));
// 200 while the queue loops are alive (fetched within 60 s or holding a job), else 503; anything else 404.
const server = Bun.serve({
  hostname: API_HOST,
  port: WORKER_HEALTH_PORT,
  fetch: async (r) => {
    if (r.method !== "GET" || new URL(r.url).pathname !== "/healthz") return new Response(null, { status: 404 });
    return Response.json({ reports: await reports.capabilities() }, { status: workerAlive() ? 200 : 503, headers: { "Cache-Control": "no-store" } });
  },
});
log.info({ url: server.url.href, reportGeneration: reports.generationStatus }, "worker running");

/** Take no new job, let the running ones end (25 s at most), close both pools, exit 0. */
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, "shutting down");
  // Together: Docker gives a container 10 s, and both only finish the notice or the job they are at.
  await Promise.all([stopSeen(), stopNotices(), stopLiveWatch(), stopWorker()]);
  await server.stop(true);
  await closeJobs();
  await workerClient.close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
// Under `bun run dev` (scripts/dev-worker.ts): new code waits for the AI steps at work, which have no time limit.
if (process.send) {
  process.on("message", (m) => void (m === "reload" ? finishQueue(QUEUES.aidlcAdvance) : Promise.resolve()).then(() => shutdown(String(m))));
  process.on("disconnect", () => void shutdown("disconnect"));
  process.send("running");
}
