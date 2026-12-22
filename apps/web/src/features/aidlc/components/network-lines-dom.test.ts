// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Limit, Step, StepKey } from "@starterkit/shared/aidlc/run";
import { networkOf } from "../network";
import { NetworkView } from "./network-view";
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
async function mount() {
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root!.render(inApp(h(NetworkView, { network: networkOf(steps, L), now: "", cost: { spentUsd: 0, capUsd: 1 }, log: LOG, onSeeWork: () => {} }))));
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
