// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Lang } from "../i18n";
import { DecisionCard, type DecisionCardProps } from "./decision-card";
import { both, inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; });
async function mount(p: DecisionCardProps, lang: Lang = "en") {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(DecisionCard, p), lang)));
  return el;
}
const card = (p: DecisionCardProps) => h(DecisionCard, p);
const button = (el: HTMLElement, name: string) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === name)!;
const type = async (el: HTMLElement, text: string) => {
  const area = el.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const none = () => {};

describe("Decision card", () => {
  it("each variant has its title and only its contract's choices (G1 approve/change/reject, G2 approve/rework/reject, parked resume/replan/close)", () => {
    const g1 = both(card({ variant: "g1", summary: "Export to CSV", bound: "b".repeat(64), onDecide: none }));
    expect(g1.en).toContain("G1: approve the Goal Baseline");
    for (const c of ["Approve", "Request changes", "Reject"]) expect(g1.en).toContain(`>${c}<`);
    expect(g1.en).toContain("bbbbbbbbbbbb");
    expect(g1.id).toContain("Setujui");
    const g2 = both(card({ variant: "g2", summary: "Fix the date", bound: "a1b2c3d4e5f6", approvals: { needed: 2, role: "Approver", decided: [{ name: "Dimas Prakoso", at: Date.UTC(2026, 11, 17, 1, 35) }] }, onDecide: none }));
    for (const c of ["Approve", "Request rework", "Reject"]) expect(g2.en).toContain(`>${c}<`);
    expect(g2.en).toContain("1 of 2 approvals");
    expect(g2.en).toContain("Waiting for a Tech Lead");
    expect(g2.id).toContain("1 dari 2 persetujuan");
    expect(g2.en).toContain("Approved at 08:35");
    expect(g2.id).toContain("Disetujui pukul 08:35");
    const light = both(card({ variant: "parked", summary: "CI limit", onDecide: none })).en;
    expect(light).toContain(">Resume run<");
    expect(light).not.toContain(">Replan<");
    expect(both(card({ variant: "parked", summary: "QA limit", full: true, onDecide: none })).en).toContain(">Replan<");
  });

  it("the reason note says it is required to reject only where Reject exists", () => {
    expect(both(card({ variant: "g2", summary: "x", bound: "a1b2c3d", onDecide: none })).en).toContain("Required to reject.");
    expect(both(card({ variant: "parked", summary: "x", onDecide: none })).en).not.toContain("Required to reject");
    expect(both(card({ variant: "parked", summary: "x", onDecide: none })).id).toContain("Disimpan di log run dengan nama Anda.");
  });

  it("Reject and Close run say their intent (caution), Approve is the primary", async () => {
    const el = await mount({ variant: "g2", summary: "x", bound: "a1b2c3d", onDecide: none });
    expect(button(el, "Reject").dataset.variant).toBe("caution");
    expect(button(el, "Approve").dataset.variant).toBe("default");
    await act(async () => root!.unmount()); root = undefined;
    const p = await mount({ variant: "parked", summary: "x", onDecide: none });
    expect(button(p, "Close run").dataset.variant).toBe("caution");
  });

  it("reject needs a reason: blocked with why until one is written, then sends choice and reason", async () => {
    const onDecide = vi.fn();
    const el = await mount({ variant: "g1", summary: "x", bound: "b".repeat(64), onDecide });
    expect(button(el, "Reject").getAttribute("aria-disabled")).toBe("true");
    await act(async () => button(el, "Reject").click());
    expect(onDecide).not.toHaveBeenCalled();
    await type(el, "Out of scope for this quarter.");
    await act(async () => button(el, "Reject").click());
    expect(onDecide).toHaveBeenCalledWith({ choice: "reject", reason: "Out of scope for this quarter." });
    await act(async () => button(el, "Approve").click());
    expect(onDecide).toHaveBeenLastCalledWith({ choice: "approve", reason: "Out of scope for this quarter." });
  });

  it("a viewer who may not decide sees every choice blocked with the reason, and nothing is sent", async () => {
    const onDecide = vi.fn();
    const el = await mount({ variant: "g2", summary: "x", bound: "a1b2c3d", blocked: "You sent this request. G2 must be decided by another Approver.", onDecide });
    for (const b of ["Approve", "Request rework", "Reject"]) expect(button(el, b).getAttribute("aria-disabled")).toBe("true");
    expect(el.querySelector('[data-slot="decision-blocked"]')?.textContent).toBe("You sent this request. G2 must be decided by another Approver.");
    await act(async () => button(el, "Approve").click());
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("while a choice is sent it shows pending and a second press sends nothing; a failure stays in the card", async () => {
    const onDecide = vi.fn();
    const el = await mount({ variant: "g1", summary: "x", bound: "b".repeat(64), pending: "approve", error: "The run moved on. Reload and decide again.", onDecide });
    expect(button(el, "Approve").getAttribute("aria-busy")).toBe("true");
    await act(async () => button(el, "Approve").click());
    expect(onDecide).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain("The run moved on.");
  });

  it("question: each option answers in one press; a written answer goes with Send answer", async () => {
    const onDecide = vi.fn();
    const el = await mount({ variant: "question", summary: "Which date format?", options: ["DD/MM/YYYY", "YYYY-MM-DD"], onDecide }, "id");
    expect(el.textContent).toContain("Pertanyaan dari agent");
    await act(async () => button(el, "YYYY-MM-DD").click());
    expect(onDecide).toHaveBeenCalledWith({ choice: "answer", reason: "YYYY-MM-DD" });
    await type(el, "Use the user's locale.");
    await act(async () => button(el, "Kirim jawaban").click());
    expect(onDecide).toHaveBeenLastCalledWith({ choice: "answer", reason: "Use the user's locale." });
  });

  it("every control is reachable by keyboard: native buttons and a labelled text field", async () => {
    const el = await mount({ variant: "g2", summary: "x", bound: "a1b2c3d", onDecide: none });
    const area = el.querySelector("textarea")!;
    expect(el.querySelector(`label[for="${area.id}"]`)?.textContent).toContain("Reason");
    expect([...el.querySelectorAll("button")].every((b) => b.tabIndex >= 0)).toBe(true);
  });
});
