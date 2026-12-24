import { and, eq } from "drizzle-orm";
import { isSuperadmin } from "@starterkit/shared/permissions";
import { db, type InTx } from "../../kernel/db";
import { listenSignal, signalIn } from "../../kernel/db-signal";
import { ApiError } from "../../kernel/errors";
import { type Ctx, sessions, sessionLive } from "../auth";
import { spaceAccessOf, spaceExists } from "../spaces";
import { users } from "../users";
import { holdsAidlcMembers } from "./app-admin";
import { accessCheckDue } from "./rules";

/**
 * The run event stream of one space (design ruling on WB 4c D), the notifications stream's pattern: invalidation only.
 * A frame names a run that changed and its seq, `{id, seq}`, never its content; the page refetches through the normal
 * GETs, where row level security applies. Signals are sent inside the writing transaction, so they arrive only after it
 * commits. On every flush the session and the reader's aidlc.view are checked again.
 */
// Known duplicate: the connection handling below is an adapted copy of modules/notifications/stream.ts, whose internals
// that module does not export. The shared part (caps, heartbeat, lifetime, slow-reader close) is the one to extract into
// the kernel when a third stream comes.
export const AIDLC_CHANNEL = "starterkit_aidlc_runs";
/** The stream's exact path, for the server's longer idle timeout (index.ts). */
export const AIDLC_STREAM_PATH = /^\/v1\/spaces\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/aidlc\/stream$/;
const HEARTBEAT_MS = 15_000;
const LIFETIME_MS = 300_000;
const streams = new Map<() => void, string>();

/** No content crosses the channel: the space, the run and its seq. */
export const runChanged = (tx: InTx, spaceId: string, runId: string, seq: number) => signalIn(tx, AIDLC_CHANNEL, `${spaceId} ${runId} ${seq}`);
/** A run's live activity grew to `seq` (activity.ts): the same shape, never a block's content. */
export const activityChanged = (tx: InTx, spaceId: string, runId: string, seq: number) => signalIn(tx, AIDLC_CHANNEL, `${spaceId} ${runId} ${seq} activity`);

/** Active connections only. Called before the API pool shuts down. */
export function closeAidlcStreams(): void { for (const close of streams.keys()) close(); }

/** The session is live and the reader still reads this space's AI-DLC data (a removed role ends the stream). */
async function allowed(ctx: Ctx, spaceId: string): Promise<"ok" | "session" | "access"> {
  const live = await db.select({ id: sessions.id }).from(sessions).innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, ctx.sid), eq(users.id, ctx.user.id), sessionLive(), eq(users.isActive, true), eq(users.mustChangePassword, false)));
  if (live.length !== 1) return "session";
  if (isSuperadmin(ctx.user.roles)) return (await spaceExists(db, spaceId)) ? "ok" : "access";
  if ((await spaceAccessOf(db, ctx.user.id, spaceId)).can.has("aidlc.view")) return "ok";
  // The app's Admin reads every AI-DLC project without being its member (PRD 4.3): their role as it is now, not as the stream opened.
  return (await db.transaction((tx) => holdsAidlcMembers(tx, ctx.user.id, spaceId))) ? "ok" : "access";
}

export async function aidlcStream(ctx: Ctx, request: Request): Promise<Response> {
  const spaceId = ctx.space!.id;
  if (streams.size >= 2048 || [...streams.values()].filter((id) => id === ctx.user.id).length >= 8) {
    throw new ApiError("rate_limited", "Too many live run connections. Close an unused tab and try again.");
  }
  let stopped = false, checking = false, resync = false, okAt: number | null = null;
  const changed = new Map<string, number>(), grew = new Map<string, number>();
  let controller: ReadableStreamDefaultController<Uint8Array>;
  let subscription: Awaited<ReturnType<typeof listenSignal>> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let lifetime: ReturnType<typeof setTimeout> | undefined;
  let release: () => void;
  const ended = new Promise<void>((resolve) => { release = resolve; });
  const encoder = new TextEncoder();
  function close() {
    if (stopped) return;
    stopped = true;
    clearInterval(heartbeat); clearTimeout(lifetime);
    request.signal.removeEventListener("abort", close);
    streams.delete(close);
    release();
    void subscription?.unlisten().catch(() => undefined);
    try { controller.close(); } catch { /* Body cancellation may already have closed it. */ }
  }
  const body = new ReadableStream<Uint8Array>({ start(c) { controller = c; }, cancel: close }, { highWaterMark: 32 });
  function send(frame: string) {
    if (stopped) return;
    // A slow reader reconnects and resyncs instead of growing an unbounded queue.
    if ((controller.desiredSize ?? 0) <= 0) { close(); return; }
    controller.enqueue(encoder.encode(frame));
  }
  async function flush() {
    if (checking || stopped) return;
    checking = true;
    try {
      do {
        if (accessCheckDue({ runs: changed.size, again: resync, okAt, now: Date.now() })) {
          const state = await allowed(ctx, spaceId);
          if (state !== "ok") { send(`event: ${state === "session" ? "session-ended" : "access-ended"}\ndata: {}\n\n`); close(); return; }
          okAt = Date.now();
        }
        const runs = [...changed], blocks = [...grew]; changed.clear(); grew.clear();
        const again = resync; resync = false;
        if (again) send("event: sync\ndata: {}\n\n");
        for (const [id, seq] of runs) send(`event: run\ndata: ${JSON.stringify({ id, seq })}\n\n`);
        for (const [id, seq] of blocks) send(`event: activity\ndata: ${JSON.stringify({ id, seq })}\n\n`);
        if (!again && !runs.length && !blocks.length) send(": keepalive\n\n");
      } while ((changed.size || grew.size || resync) && !stopped);
    } catch { close(); }
    finally { checking = false; }
  }
  function receive(payload: string) {
    const [space, id, seq, kind] = payload.split(" ");
    if (space !== spaceId || !id) return;
    const into = kind === "activity" ? grew : changed;
    into.set(id, Math.max(into.get(id) ?? 0, Number(seq) || 0));
    void flush();
  }
  function ready() { resync = true; void flush(); }
  streams.set(close, ctx.user.id);
  request.signal.addEventListener("abort", close, { once: true });
  // Also bounds a failed initial LISTEN handshake; a late subscription is released below.
  lifetime = setTimeout(close, 10_000);
  if (request.signal.aborted) close();
  try {
    const listening = listenSignal(AIDLC_CHANNEL, receive, ready).then(async (value) => {
      subscription = value;
      if (stopped) await subscription.unlisten();
    });
    await Promise.race([listening, ended]);
    if (!stopped) {
      clearTimeout(lifetime);
      lifetime = setTimeout(close, LIFETIME_MS);
      heartbeat = setInterval(() => void flush(), HEARTBEAT_MS);
    }
  } catch (e) { close(); throw e; }
  return new Response(body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-store, no-transform" } });
}
