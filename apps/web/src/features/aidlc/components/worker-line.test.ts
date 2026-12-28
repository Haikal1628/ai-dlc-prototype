// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workerEvery } from "../use-worker";
import { inApp } from "./render.test-util";
import WorkerLine from "./worker-line";

const s = vi.hoisted(() => ({ bar: {} as Record<string, unknown>, api: vi.fn() }));
vi.mock("../top-bar", () => ({ useBar: () => s.bar }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: s.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
beforeEach(() => { s.api.mockReset(); s.bar = { projects: [{ id: "a" }], q: { data: { canCreateProject: false } } }; });
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
async function show(answer: { on: boolean; at: string | null }) {
  s.api.mockResolvedValue(answer);
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(WorkerLine))));
  await vi.waitFor(() => expect(s.api).toHaveBeenCalledWith("/api/aidlc/worker"));
  // The answer reaches the page a turn after the call.
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return el.textContent;
}
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000 - 5_000).toISOString();

describe("the line that says the worker is off", () => {
  it("says since when, what waits and who can start it", async () => {
    const text = await show({ on: false, at: minutesAgo(5) });
    expect(text).toContain("(the worker) is off, last seen 5 min ago");
    expect(text).toContain("wait until it runs again");
    expect(text).toContain("Whoever runs this server can start it.");
  });
  it("a worker that never ran has no time to name", async () => {
    expect(await show({ on: false, at: null })).toContain("isn't running yet");
  });
  it("nothing while it runs", async () => expect(await show({ on: true, at: minutesAgo(0) })).toBe(""));
  it("nothing for someone without a project; for someone who may make one, yes", async () => {
    s.bar = { projects: [], q: { data: { canCreateProject: false } } };
    expect(await show({ on: false, at: null })).toBe("");
    await act(async () => root!.unmount());
    s.bar = { projects: [], q: { data: { canCreateProject: true } } };
    expect(await show({ on: false, at: null })).toContain("isn't running yet");
  });
  it("asks again sooner while it is off", () => {
    expect([workerEvery(undefined), workerEvery({ on: true, at: null }), workerEvery({ on: false, at: null })]).toEqual([30_000, 30_000, 10_000]);
  });
});
