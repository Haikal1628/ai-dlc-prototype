import { answeredHere } from "@/lib/client/api";

/**
 * One space's AI-DLC run stream (API `modules/aidlc/stream.ts`, design ruling on WB 4c D): a frame only names a run that
 * changed (`{id, seq}`), never its content, so the page reads through its normal permission-checked GETs. The same
 * bounded connection as the notifications stream: a burst is one refresh, an error reconnects with backoff, a hidden or
 * offline page holds no connection, and the end of the session or of the reader's access stops it.
 */
/**
 * `onLive` (Q5): called with the time the next try starts while the stream is broken ("Live updates paused" with a
 * countdown), and with null once a frame arrives again.
 */
export function connectAidlcRuns(spaceId: string, refresh: () => void, onLive?: (retryAt: number | null) => void, onActivity?: (runId: string) => void): () => void {
  // The guided training: its example lives in the page, so there is no space to listen to.
  if (answeredHere()) return () => {};
  let source: EventSource | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0, stopped = false, ended = false, paused = false;
  const live = () => { if (paused) { paused = false; onLive?.(null); } };
  const active = () => !stopped && !ended && document.visibilityState !== "hidden" && navigator.onLine;
  function resync() {
    if (refreshTimer !== undefined) return;
    refreshTimer = setTimeout(() => { refreshTimer = undefined; if (!stopped) refresh(); }, 50);
  }
  function disconnect() {
    source?.close(); source = undefined;
    clearTimeout(retry); retry = undefined;
  }
  function end() { ended = true; disconnect(); resync(); }
  function connect() {
    if (!active() || source) return;
    const current = new EventSource(`/api/spaces/${encodeURIComponent(spaceId)}/aidlc/stream`);
    source = current;
    current.addEventListener("run", () => { failures = 0; live(); resync(); });
    current.addEventListener("sync", () => { failures = 0; live(); resync(); });
    // Live activity grew (`{id, seq}` only): that run's Terminal reads its new blocks; nothing else refetches.
    current.addEventListener("activity", (e) => {
      failures = 0; live();
      let id: unknown;
      try { id = (JSON.parse((e as MessageEvent<string>).data) as { id?: unknown }).id; } catch { return; }
      if (typeof id === "string") onActivity?.(id);
    });
    current.addEventListener("session-ended", end);
    current.addEventListener("access-ended", end);
    current.onerror = () => {
      if (source !== current) return;
      disconnect();
      // A normal read after the break: it catches what changed meanwhile and an expired session.
      resync();
      if (active()) {
        const wait = Math.min(30_000, 1000 * 2 ** Math.min(failures++, 5)) + Math.random() * 500;
        retry = setTimeout(connect, wait);
        paused = true; onLive?.(Date.now() + wait);
      }
    };
  }
  // Back on the page or the network: what changed while away is read once, then the stream goes on.
  function resume() { disconnect(); if (active()) { failures = 0; resync(); connect(); } }
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("online", resume);
  window.addEventListener("offline", resume);
  connect();
  return () => {
    stopped = true; disconnect(); clearTimeout(refreshTimer);
    document.removeEventListener("visibilitychange", resume);
    window.removeEventListener("online", resume);
    window.removeEventListener("offline", resume);
  };
}
