import { createApp } from "./app";
import { startJanitor } from "./db/janitor";
import { config } from "./kernel/config";
import { client } from "./kernel/db";
import { unexpected } from "./kernel/errors";
import { closeJobs } from "./kernel/jobs";
import { log } from "./kernel/log";
import { closeNotificationStreams } from "./modules/notifications";
import { AIDLC_STREAM_PATH, closeAidlcStreams, ensureReposRoot } from "./modules/aidlc";
import { callsLogged } from "./modules/integrations";
import { isUpload } from "./kernel/parse";

const { API_HOST, API_PORT, NODE_ENV, MAIL_TRANSPORT } = config();
if (NODE_ENV === "production" && MAIL_TRANSPORT === "log") log.warn("ALLOW_MAIL_LOG: production runs with MAIL_TRANSPORT=log; no mail is sent (trial only)");
const app = createApp();
ensureReposRoot();
// `error`: the last resort for anything the app's own handlers let through (Bun's default page would show it).
const server = Bun.serve({ hostname: API_HOST, port: API_PORT, fetch: (r, server) => {
  // Bun's default 10 s idle timeout is shorter than the SSE heartbeat. All other routes keep that default.
  if (r.method === "GET") {
    const path = new URL(r.url).pathname;
    if (path === "/v1/notifications/stream" || AIDLC_STREAM_PATH.test(path)) server.timeout(r, 30);
  }
  // A request's attached file on a slow line may pause longer than 10 s between chunks (F-A7).
  if (isUpload(r)) server.timeout(r, 60);
  return app.handle(r);
}, error: (e) => unexpected(e) });
log.info({ url: server.url.href }, "api listening");
const stopJanitor = startJanitor();

let stopping = false;
/** Stop the janitor and accepting; let its run and the requests in flight (max 10 s) end; close the pool; exit 0. */
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, "shutting down");
  closeNotificationStreams();
  closeAidlcStreams();
  // The janitor's run in flight and the requests in flight both end before the pool closes.
  await Promise.all([stopJanitor(), Promise.race([server.stop(), Bun.sleep(10_000).then(() => server.stop(true))])]);
  await callsLogged(); // the call rows of the last requests are written before the pool closes
  await closeJobs();
  await client.close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
