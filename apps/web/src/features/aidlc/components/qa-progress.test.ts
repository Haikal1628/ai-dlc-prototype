// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { progressBlock } from "@starterkit/shared/aidlc/qa-progress";
import { QaColumns } from "./qa-view";
import { html, inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Pesanan C4c (PRD 12.11, 12.12): QA's progress goal by goal while it works, told as progress, then replaced by the verdict.
const ev = (seq: number, e: Partial<RunEvent>): RunEvent =>
  ({ v: 4, run: 1, seq, at: seq * 1000, actor: "Orchestrator", kind: "step", source: "engine", basis: "narrative", title: "", text: "", policyVersion: "p", ...e }) as RunEvent;
const working = [ev(1, { title: "Step started", text: "QA, attempt 1." })];
const PLAN = ["The cart shows the total", "An empty cart says so"];
const judged = [...working, ev(2, { actor: "QA", title: "QA verdict: FAIL", text: "", criteria: [
  { criterion: PLAN[0]!, met: false, evidence: "No total on the page." }, { criterion: PLAN[1]!, met: true, evidence: "\"Your cart is empty\"." },
] })];
const at = (...b: string[]) => b.map((block, i) => ({ seq: i + 1, block }));
const ticks = (el: ParentNode) => [...el.querySelectorAll('[data-slot="qa-goal"]')].map((g) => g.getAttribute("data-tick"));

describe("QA's progress while it works (pesanan C4c)", () => {
  it("the plan's goals with QA's word so far, said to be progress and not the verdict; untold goals are not told yet", () => {
    const out = html(h(QaColumns, { events: working, plan: PLAN, blocks: at(progressBlock(1, 2, false), `Says:\n  ${progressBlock(1, 1, true)}`), live: true }));
    expect(out).toContain("QA&#x27;s progress so far, not the result");
    expect(out).toContain("1 of 2 told");
    expect(out).toContain("Not told yet");
    expect(out).toContain("Not met so far");
    expect(out).not.toContain('data-slot="qa-verdict"');
    const el = document.createElement("div");
    el.innerHTML = out;
    expect(ticks(el)).toEqual(["untold", "false"]);
  });

  it("in Indonesian", () => {
    const out = html(h(QaColumns, { events: working, plan: PLAN, blocks: at(progressBlock(1, 1, true)), live: true }), "id");
    expect(out).toContain("Kemajuan QA sejauh ini, bukan hasil akhirnya");
    expect(out).toContain("Terpenuhi sejauh ini");
    expect(out).toContain("Belum dinilai");
  });

  it("QA's turn ended without a verdict: the view as before, no progress left standing", () => {
    expect(html(h(QaColumns, { events: working, plan: PLAN, blocks: at(progressBlock(1, 1, true)), live: false }))).toContain("Goals show here once the QA Engineer has judged the work.");
  });

  it("no plan or no QA step: the view as before", () => {
    expect(html(h(QaColumns, { events: working, plan: null, blocks: at(progressBlock(1, 1, true)), live: true }))).toContain("Goals show here once the QA Engineer has judged the work.");
    expect(html(h(QaColumns, { events: [], plan: PLAN, blocks: at(progressBlock(1, 1, true)), live: true }))).not.toContain("told");
  });

  it("the verdict replaces the ticks; a goal QA called met that the finding calls not met says so plainly", () => {
    const out = html(h(QaColumns, { events: judged, plan: PLAN, blocks: at(progressBlock(1, 1, true), progressBlock(1, 2, true)), live: true }));
    expect(out).not.toContain("so far");
    expect(out).toContain('data-slot="qa-verdict"');
    expect(out.match(/data-slot="qa-turned"/g)).toHaveLength(1);
    expect(out).toContain("QA&#x27;s progress said met; its final finding is not met.");
  });
});

describe("ticks as they arrive", () => {
  let el: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  beforeEach(() => { el = document.createElement("div"); document.body.append(el); root = createRoot(el); });
  afterEach(async () => { await act(async () => root.unmount()); el.remove(); });
  const popping = () => [...el.querySelectorAll('[data-slot="qa-goal"]')].map((g) => !!g.querySelector(".animate-pop"));

  it("a tick stays when its block leaves the browser's window of newest blocks", async () => {
    const win = (from: number, ...b: string[]) => b.map((block, i) => ({ seq: from + i, block }));
    await act(async () => root.render(inApp(h(QaColumns, { events: working, plan: PLAN, live: true, blocks: win(1, progressBlock(1, 1, true), "Reading src/a.js") }))));
    await act(async () => root.render(inApp(h(QaColumns, { events: working, plan: PLAN, live: true, blocks: win(2, "Reading src/a.js", "Reading src/b.js") }))));
    expect(ticks(el)).toEqual(["true", "untold"]);
  });

  it("ticks there when the view opened show still; a tick that arrives later pops", async () => {
    await act(async () => root.render(inApp(h(QaColumns, { events: working, plan: PLAN, blocks: at(progressBlock(1, 1, true)), live: true }))));
    expect(popping()).toEqual([false, false]);
    await act(async () => root.render(inApp(h(QaColumns, { events: working, plan: PLAN, blocks: at(progressBlock(1, 1, true), progressBlock(1, 2, false)), live: true }))));
    expect(ticks(el)).toEqual(["true", "false"]);
    expect(popping()).toEqual([false, true]);
  });
});
