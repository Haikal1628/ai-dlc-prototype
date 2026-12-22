// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inApp } from "./components/render.test-util";
import { ApiError } from "@/lib/client/api";
import { KillRow } from "./kill-row";

const bar = vi.hoisted(() => ({ value: {} as Record<string, unknown>, api: vi.fn(), ok: vi.fn(), bad: vi.fn() }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: bar.ok, error: bar.bad } }));
vi.mock("./top-bar", () => ({ useBar: () => bar.value }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: bar.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KILL = { at: "2026-12-18T12:52:00.000Z", byName: "Ana", reason: "x" };
const p = (id: string, name: string, kill: typeof KILL | null, roles = ["Owner"]) => ({ id, spaceId: `s-${id}`, name, roles, live: true, kill, running: 1, parts: [] });
let root: Root | undefined;
beforeEach(() => { bar.ok.mockReset(); bar.bad.mockReset(); bar.api.mockReset().mockResolvedValue({}); });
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
      // The organisation's switch comes on while the dialog is open: a project's own Turn on would start nothing.
      bar.value = { ...bar.value, q: { data: { orgKill: { on: true, canChange } } } };
      await act(async () => root!.render(inApp(h(KillRow))));
      expect(document.querySelector('[role="dialog"]')!.textContent).not.toContain("Turn on AI");
    }, 30_000);
  }
  it("an app Admin's Turn on lifts the organisation's switch alone, whatever the picker shows", async () => {
    const row = await show([p("a", "Tasks app", KILL), p("b", "Invoice portal", KILL)], "a", { on: true, canChange: true });
    expect(row.textContent).toBe("AI stoppedTurn on");
    await act(async () => row.querySelector("button")!.click());
    expect(bar.api.mock.calls.map(([path]) => path)).toEqual(["/api/aidlc/kill"]);
  });
  it("the row's Turn on failing says what is still stopped and why, for the organisation and for some of the projects", async () => {
    const all = [p("a", "Tasks app", KILL), p("b", "Invoice portal", KILL)];
    const answer = (on: boolean) => bar.api.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (init?.method !== "POST") return { orgKill: { on }, projects: [{ spaceId: "s-a", kill: on ? KILL : null }, { spaceId: "s-b", kill: KILL }] };
      if (path.includes("s-a")) return {};
      throw new ApiError(403, "forbidden", "Your role doesn't allow this.");
    });
    answer(true);
    let row = await show(all, null, { on: true, canChange: true });
    await act(async () => row.querySelector("button")!.click());
    expect(bar.bad.mock.calls).toEqual([["AI is still stopped: the switch for all projects is still on. Your role doesn't allow this."]]);
    expect(row.querySelector("button")!.disabled).toBe(false);
    await act(async () => root!.unmount());
    document.body.innerHTML = "";
    answer(false);
    row = await show(all, null);
    await act(async () => row.querySelector("button")!.click());
    expect(bar.bad.mock.calls[1]).toEqual(["AI is still stopped in 1 of 2 projects. Your role doesn't allow this."]);
    expect(bar.ok).not.toHaveBeenCalled();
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
