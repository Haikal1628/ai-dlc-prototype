// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { connectAidlcRuns } from "./live-runs";

/** The page follows a run while agents work (PRD 12.11: See the work updates on its own). */
class Source extends EventTarget {
  static all: Source[] = [];
  closed = false;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) { super(); Source.all.push(this); }
  close() { this.closed = true; }
}
const SPACE = "01a2870c-91bc-73c0-b34b-e5d6a6d9c295";
const frame = (type: string, data: unknown = {}) => new MessageEvent(type, { data: JSON.stringify(data) });
let stop: (() => void) | undefined;
beforeEach(() => {
  vi.useFakeTimers(); Source.all = [];
  vi.stubGlobal("EventSource", Source);
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});
afterEach(() => { stop?.(); stop = undefined; vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("opens the space's run stream on its exact path and refreshes once per burst of changed runs, never polling", async () => {
  const refresh = vi.fn(); stop = connectAidlcRuns(SPACE, refresh);
  expect(Source.all[0]!.url).toBe(`/api/spaces/${SPACE}/aidlc/stream`);
  Source.all[0]!.dispatchEvent(frame("run", { id: "r1", seq: 4 }));
  Source.all[0]!.dispatchEvent(frame("run", { id: "r1", seq: 5 }));
  await vi.advanceTimersByTimeAsync(100);
  expect(refresh).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(Source.all).toHaveLength(1);
});

it("a sync frame (after a reconnect) refreshes too; an error reconnects with backoff; cleanup closes it", async () => {
  const refresh = vi.fn(); stop = connectAidlcRuns(SPACE, refresh);
  Source.all[0]!.onerror!();
  expect(Source.all[0]!.closed).toBe(true);
  await vi.advanceTimersByTimeAsync(1600);
  expect(Source.all).toHaveLength(2);
  Source.all[1]!.dispatchEvent(frame("sync"));
  await vi.advanceTimersByTimeAsync(100);
  expect(refresh).toHaveBeenCalled();
  stop(); stop = undefined;
  expect(Source.all[1]!.closed).toBe(true);
});

it("the session or the access ended: it stops and refreshes once, so the page shows why", async () => {
  const refresh = vi.fn(); stop = connectAidlcRuns(SPACE, refresh);
  Source.all[0]!.dispatchEvent(frame("access-ended"));
  await vi.advanceTimersByTimeAsync(100);
  expect(Source.all[0]!.closed).toBe(true);
  expect(refresh).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(Source.all).toHaveLength(1);
});

it("Q5: it reports a broken stream with when it tries again, and live again once a frame arrives", async () => {
  const states: (number | null)[] = [];
  stop = connectAidlcRuns(SPACE, vi.fn(), (retryAt) => states.push(retryAt));
  const t0 = Date.now();
  Source.all[0]!.onerror!();
  expect(states).toHaveLength(1);
  expect(states[0]).toBeGreaterThanOrEqual(t0 + 1000);
  expect(states[0]).toBeLessThanOrEqual(t0 + 1500);
  await vi.advanceTimersByTimeAsync(1600);
  Source.all[1]!.dispatchEvent(frame("sync"));
  expect(states.at(-1)).toBeNull();
});

it("an activity frame reads only that run's live activity: no page refresh; a frame without a run id is ignored", async () => {
  const refresh = vi.fn(), grew = vi.fn(); stop = connectAidlcRuns(SPACE, refresh, undefined, grew);
  Source.all[0]!.dispatchEvent(frame("activity", { id: "r1", seq: 9 }));
  Source.all[0]!.dispatchEvent(frame("activity", { seq: 10 }));
  Source.all[0]!.dispatchEvent(new MessageEvent("activity", { data: "not json" }));
  await vi.advanceTimersByTimeAsync(100);
  expect(grew.mock.calls).toEqual([["r1"]]);
  expect(refresh).not.toHaveBeenCalled();
});
