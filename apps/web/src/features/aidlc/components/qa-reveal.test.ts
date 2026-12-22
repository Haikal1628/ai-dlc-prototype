// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { DUR } from "@starterkit/ui/motion";
import { QaColumns } from "./qa-view";
import { inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Pesanan C4 c (PRD 12.11, 12.12 step 8): a verdict that lands while the view is open turns its goals one by one.
const T = Date.UTC(2026, 11, 18, 8, 0, 0);
const ev = (seq: number, e: Partial<RunEvent>): RunEvent =>
  ({ v: 4, run: 1, seq, at: T + seq * 1000, actor: "QA", kind: "step", source: "agent", basis: "narrative", title: "", text: "", policyVersion: "p", ...e }) as RunEvent;
const started = [ev(1, { title: "Step started" })];
const judged = [...started, ev(2, { title: "QA verdict: FAIL", text: "Cost $0.03.", criteria: [
  { criterion: "Zero shows No open tasks", met: true, evidence: "openCount([]) is \"No open tasks\"." },
  { criterion: "One task reads 1 open task", met: false, evidence: "openCount([a]) is \"1 open tasks\"." },
] })];
const state = (el: HTMLElement) => [...el.querySelectorAll('[data-slot="qa-goal"]')].map((b) => b.getAttribute("data-checking") ? "checking" : b.getAttribute("data-met"));
const step = () => act(async () => { vi.advanceTimersByTime(DUR.draw * 1000); });

describe("QA goals turn one by one when the verdict arrives (pesanan C4 c)", () => {
  let el: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  beforeEach(() => { vi.useFakeTimers(); el = document.createElement("div"); document.body.append(el); root = createRoot(el); });
  afterEach(async () => { await act(async () => root.unmount()); el.remove(); vi.useRealTimers(); });

  it("a verdict that lands while the view is open: every goal checking, then each in turn, the verdict last", async () => {
    await act(async () => root.render(inApp(h(QaColumns, { events: started, practice: false }))));
    expect(el.textContent).toContain("Goals show here once the QA Engineer has judged the work.");
    await act(async () => root.render(inApp(h(QaColumns, { events: judged, practice: false }))));
    expect(state(el)).toEqual(["checking", "checking"]);
    expect(el.querySelector('[data-slot="qa-verdict"]')).toBeNull();
    expect(el.textContent).toContain("0 of 2 met");
    await step();
    expect(state(el)).toEqual(["true", "checking"]);
    expect(el.textContent).toContain("1 of 2 met");
    // The newest goal is open, with its evidence.
    expect(el.querySelector('[data-slot="qa-evidence"]')!.textContent).toContain("Zero shows No open tasks");
    await step();
    expect(state(el)).toEqual(["true", "false"]);
    expect(el.querySelector('[data-slot="qa-verdict"]')!.getAttribute("data-verdict")).toBe("FAIL");
    expect(el.querySelector('[data-slot="qa-evidence"]')!.textContent).toContain("One task reads 1 open task");
  });

  it("a verdict already there when the view opens shows whole at once: nothing replays", async () => {
    await act(async () => root.render(inApp(h(QaColumns, { events: judged, practice: false }))));
    expect(state(el)).toEqual(["true", "false"]);
    expect(el.querySelector('[data-slot="qa-verdict"]')).not.toBeNull();
  });

  it("with reduced motion a new verdict shows whole at once", async () => {
    const mm = vi.spyOn(window, "matchMedia").mockImplementation((q: string) => ({
      matches: q.includes("reduce"), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    }) as MediaQueryList);
    await act(async () => root.render(inApp(h(QaColumns, { events: started, practice: false }))));
    await act(async () => root.render(inApp(h(QaColumns, { events: judged, practice: false }))));
    expect(state(el)).toEqual(["true", "false"]);
    expect(el.querySelector('[data-slot="qa-verdict"]')).not.toBeNull();
    mm.mockRestore();
  });
});
