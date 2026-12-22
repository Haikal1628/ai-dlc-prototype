// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inApp } from "./components/render.test-util";
import { KillRow } from "./kill-row";

const bar = vi.hoisted(() => ({ value: {} as Record<string, unknown>, api: vi.fn() }));
vi.mock("./top-bar", () => ({ useBar: () => bar.value }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: bar.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KILL = { at: "2026-12-18T12:52:00.000Z", byName: "Ana", reason: "x" };
const p = (id: string, name: string, kill: typeof KILL | null, roles = ["Owner"]) => ({ id, spaceId: `s-${id}`, name, roles, live: true, kill, running: 1, parts: [] });
let root: Root | undefined;
beforeEach(() => { bar.api.mockReset().mockResolvedValue({}); });
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
async function show(projects: ReturnType<typeof p>[], selected: string | null, orgKill = { on: false, canChange: false }) {
  bar.value = { projects, selected, q: { data: { orgKill } } };
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(KillRow))));
  return document.querySelector<HTMLElement>('[data-slot="kill-row"]')!;
}

describe("the Stop AI row (Q61: it does not follow the picker)", () => {
  for (const canChange of [false, true]) {
    it(`the picked project is stopped while another runs: still Stop AI, and it opens the dialog (${canChange ? "app Admin" : "Product Owner"})`, async () => {
      const row = await show([p("a", "Tasks app", KILL), p("b", "Invoice portal", null)], "a", { on: false, canChange });
      expect(row.textContent).toBe("Stop AI");
      await act(async () => row.click());
      await vi.waitFor(async () => { await act(async () => undefined); expect(document.querySelector('[role="dialog"]')).not.toBeNull(); }, { timeout: 20_000 });
      const text = document.querySelector('[role="dialog"]')!.textContent;
      expect(text).toContain("AI already stopped");
      expect(text).toContain("Turn on AI");
    }, 30_000);
  }
  it("an app Admin's Turn on lifts the organisation's switch alone, whatever the picker shows", async () => {
    const row = await show([p("a", "Tasks app", KILL), p("b", "Invoice portal", KILL)], "a", { on: true, canChange: true });
    expect(row.textContent).toBe("AI stoppedTurn on");
    await act(async () => row.querySelector("button")!.click());
    expect(bar.api.mock.calls.map(([path]) => path)).toEqual(["/api/aidlc/kill"]);
  });
  it("a Product Owner whose every project is stopped lifts each; under the organisation's switch there is no Turn on", async () => {
    const all = [p("a", "Tasks app", KILL), p("b", "Invoice portal", KILL)];
    const row = await show(all, "a");
    await act(async () => row.querySelector("button")!.click());
    expect(bar.api.mock.calls.map(([path]) => path)).toEqual(["/api/spaces/s-a/aidlc/project/kill", "/api/spaces/s-b/aidlc/project/kill"]);
    await act(async () => root!.unmount());
    expect((await show(all, null, { on: true, canChange: false })).textContent).toBe("AI stopped");
  });
});
