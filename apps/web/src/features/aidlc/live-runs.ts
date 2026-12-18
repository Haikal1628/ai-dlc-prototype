/**
 * One space's AI-DLC run stream (API `modules/aidlc/stream.ts`, design ruling on WB 4c D): a frame only names a run that
 * changed (`{id, seq}`), never its content, so the page reads through its normal permission-checked GETs. The same
 * bounded connection as the notifications stream: a burst is one refresh, an error reconnects with backoff, a hidden or
 * offline page holds no connection, and the end of the session or of the reader's access stops it.
 */
export function connectAidlcRuns(spaceId: string, refresh: () => void): () => void {
  let source: EventSource | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0, stopped = false, ended = false;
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
    current.addEventListener("run", () => { failures = 0; resync(); });
    current.addEventListener("sync", () => { failures = 0; resync(); });
    current.addEventListener("session-ended", end);
    current.addEventListener("access-ended", end);
    current.onerror = () => {
      if (source !== current) return;
      disconnect();
      // A normal read after the break: it catches what changed meanwhile and an expired session.
      resync();
      if (active()) retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** Math.min(failures++, 5)) + Math.random() * 500);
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
