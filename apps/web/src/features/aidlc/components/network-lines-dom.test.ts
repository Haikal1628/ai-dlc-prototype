// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Limit, Step, StepKey } from "@starterkit/shared/aidlc/run";
import { intakeDone, newRun, planReady, systemStop, triaged, type RunState } from "@starterkit/shared/aidlc/run";
import { networkOf, networkOfRun } from "../network";
import { NetworkView } from "./network-view";
import type { ComponentProps } from "react";
import { inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The network's lines as controls (Q34; FR-UI-23, FR-UI-26): click or keyboard, a name, and what was handed over. */
const KEYS: StepKey[] = ["request", "triage", "planning", "g1", "building", "ci", "qa", "verified", "g2", "merge"];
const steps: Step[] = KEYS.map((key, i) => ({ key, label: key, actor: "Orchestrator", state: i < 6 ? "done" : i === 6 ? "current" : "todo" }));
const L = { ci: { used: 0, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } } satisfies Record<string, Limit>;
const LOG = [{ seq: 4, at: Date.now() - 6 * 60_000, actor: "Orchestrator", kind: "step", title: "Work handed over", text: "",
  handoff: { from: "Builder", to: "QA", artifacts: [{ path: "src/date-filter.ts", version: "abcdef12".repeat(8) }, { path: ".aidlc/runs/5/departures.md", version: "12345678".repeat(8) }] } }] as unknown as RunEvent[];

let root: Root | null = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; });
async function mount(o: Partial<ComponentProps<typeof NetworkView>> = {}) {
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root!.render(inApp(h(NetworkView, { network: networkOf(steps, L), now: "", cost: { spentUsd: 0 }, log: LOG, onSeeWork: () => {}, ...o }))));
}
const line = (id: string) => [...document.querySelectorAll<SVGGElement>("[data-edge]")].find((x) => x.getAttribute("data-edge") === id)!;
const panel = () => document.querySelector("[data-slot=net-panel]")?.textContent ?? "";

describe("network lines", () => {
  it("every line is a focusable button with a name that says who, to whom and its state; none is hidden", async () => {
    await mount();
    const all = [...document.querySelectorAll("[data-edge]")];
    expect(all.map((x) => x.getAttribute("aria-label"))).toEqual([
      "Product Owner to System Analyst, handed over", "System Analyst to Software Engineer, handed over", "Software Engineer to Automatic checks, handed over",
      "Automatic checks to QA Engineer, on its way", "QA Engineer to Admin, not handed over yet",
    ]);
    for (const x of all) {
      expect([x.getAttribute("role"), x.getAttribute("tabindex")]).toEqual(["button", "0"]);
      expect(x.closest("[aria-hidden]")).toBeNull();
      expect(x.querySelector(".group-focus-visible\\:opacity-100")).not.toBeNull();
    }
  });

  it("a click shows the artifact handed over, its version and when, in place of the desk", async () => {
    await mount();
    await act(async () => line("ci>qa").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(line("ci>qa").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelectorAll("[data-desk][aria-pressed=true]")).toHaveLength(0);
    for (const w of ["Automatic checks to QA Engineer", "Software Engineer", "src/date-filter.ts", "departures.md", "abcdef12", "6 min"]) expect(panel()).toContain(w);
    expect(panel()).not.toContain(".aidlc/runs");
  });

  it("Enter and Space open it too; a line the log says nothing about says so", async () => {
    await mount();
    for (const [key, id] of [["Enter", "ci>qa"], [" ", "planner>builder"]] as const) {
      await act(async () => line(id).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
      expect(line(id).getAttribute("aria-pressed")).toBe("true");
    }
    // The work is past this line: nothing more will come, so no "yet".
    expect(panel()).toContain("This request's log did not record the file handed over here.");
    await act(async () => line("qa>approver").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(panel()).toContain("The log has no handoff on this line yet.");
  });

  it("closing the panel gives the focus back to the line", async () => {
    await mount();
    await act(async () => line("ci>qa").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await act(async () => { document.querySelector<HTMLButtonElement>("[aria-label=\"Close the handoff's details\"]")!.click(); await new Promise((r) => setTimeout(r, 50)); });
    expect(panel()).toBe("");
    expect(document.activeElement).toBe(line("ci>qa"));
  });
});

const click = (id: string) => act(async () => { line(id).dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const M = { cost: 0, ms: 1 };
const run = (roles?: Parameters<typeof newRun>[0]["roles"]): RunState => triaged(intakeDone(newRun({ id: 5, title: "Add a filter", text: "New", requester: "rina", at: 0, roles }), 1), 2);

describe("what a line says when the log is not here, or lacks it", () => {
  it("not loaded: no fact about the line, but that it failed, with the way to try again", async () => {
    let tries = 0;
    await mount({ log: [], logState: "failed", onRetryLog: () => { tries++; } });
    await click("planner>builder");
    expect(panel()).toContain("Couldn't load this request's events");
    expect(panel()).not.toMatch(/did not record|no handoff/);
    await act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Try again")!.click());
    expect(tries).toBe(1);
  });
  it("loading: it says so, and neither the line nor the desk says there is nothing", async () => {
    await mount({ log: [], logState: "loading" });
    expect(panel()).not.toContain("Nothing yet.");
    await click("planner>builder");
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(document.querySelector("[aria-busy=true]")?.textContent).toBe("Loading this request's events.");
    expect(panel()).not.toMatch(/did not record|no handoff/);
  });
  it("a run longer than the page reads says that", async () => {
    await mount({ log: [], logState: "cut" });
    await click("planner>builder");
    expect(panel()).toContain("more events than this page reads");
  });
  it("a handoff from before the part that is missing is never shown as the latest without a note", async () => {
    await mount({ logState: "cut", wholeFrom: 301, details: { builder: { recent: [{ text: "Fix pushed", at: Date.now(), seq: 4 }] } } });
    await click("ci>qa");
    expect(panel()).toContain("src/date-filter.ts");
    expect(panel()).toContain("A newer one may be among the events not shown here.");
    await act(async () => document.querySelector<HTMLButtonElement>('[data-desk="builder"]')!.click());
    expect(panel()).toContain("Newer activity may be among the events not shown here.");
    await act(async () => document.querySelector<HTMLButtonElement>('[data-desk="planner"]')!.click());
    expect(panel()).toContain("Nothing in the events shown here.");
    await act(async () => root!.unmount());
    await mount({ logState: "cut", wholeFrom: 2 });
    await click("ci>qa");
    expect(panel()).not.toContain("A newer one may be");
  });
  it("some events not loaded: the line that finds none says so and offers to try again", async () => {
    let tries = 0;
    await mount({ log: [], logState: "partial", wholeFrom: Infinity, onRetryLog: () => { tries++; } });
    await click("planner>builder");
    expect(panel()).toContain("Some of this request's events aren't loaded. None of those loaded has a handoff on this line.");
    await act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent === "Try again")!.click());
    expect(tries).toBe(1);
  });
  it("an ended run never says yet", async () => {
    await mount({ log: [], network: networkOf(steps, L, { ended: true }) });
    await click("qa>approver");
    expect(panel()).toContain("This request ended before anything was handed over here.");
    await click("planner>builder");
    expect(panel()).toContain("did not record");
    expect(panel()).not.toMatch(/\byet\b/);
  });
});

describe("motion", () => {
  const moves = () => document.querySelectorAll("animate, animateMotion").length;
  const real = window.matchMedia;
  afterEach(() => { window.matchMedia = real; });
  it("a handoff under way moves; reduced motion draws the same line still", async () => {
    await mount();
    expect(moves()).toBeGreaterThan(0);
    await act(async () => root!.unmount());
    window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof window.matchMedia;
    await mount();
    expect(moves()).toBe(0);
    expect(line("ci>qa").getAttribute("data-state")).toBe("active");
    // What CSS animates it stops itself, by the reduced-motion variant.
    for (const x of document.querySelectorAll("[class*=animate-]")) expect(x.getAttribute("class")).not.toMatch(/(^|\s)animate-/);
  });
  it("a parked run moves nothing, the person it waits on included", async () => {
    await mount({ network: networkOfRun(systemStop(planReady(run(), 3, M), "killSwitch", "On.", 4), { mine: true }) });
    expect(document.querySelector('[data-desk="approver"]')!.getAttribute("data-state")).toBe("waiting");
    expect(moves()).toBe(0);
    expect(document.querySelectorAll("[data-desk] [class*=animate-]")).toHaveLength(0);
  });
});

describe("an old run's retired role", () => {
  it("the panel names it, and See the work opens its own work", async () => {
    const seen: string[] = [];
    await mount({ network: networkOfRun(run(["BusinessAnalyst"])), onSeeWork: (id) => seen.push(id) });
    expect(panel()).toContain("Business Analyst: working");
    expect(panel()).toContain("a role that no longer exists. The System Analyst does that job today.");
    await act(async () => [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("See the work"))!.click());
    expect(seen).toEqual(["BusinessAnalyst"]);
  });
});
