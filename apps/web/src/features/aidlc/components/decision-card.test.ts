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
    expect(g1.en).toContain("Check the plan before work starts");
    for (const c of ["Approve the plan", "Ask for changes", "Reject the request"]) expect(g1.en).toContain(`>${c}<`);
    expect(g1.en).toContain("bbbbbbbbbbbb");
    expect(g1.id).toContain("Periksa rencana sebelum pekerjaan dimulai");
    for (const c of ["Setujui rencana", "Minta perubahan", "Tolak permintaan"]) expect(g1.id).toContain(`>${c}<`);
    const g2 = both(card({ variant: "g2", summary: "Fix the date", bound: "a1b2c3d4e5f6", onDecide: none }));
    expect(g2.en).toContain("Check the finished work before it goes into the app");
    for (const c of ["Approve and add to the app", "Send back to fix", "Reject the work"]) expect(g2.en).toContain(`>${c}<`);
    for (const c of ["Setujui dan masukkan ke aplikasi", "Kembalikan untuk diperbaiki", "Tolak hasil kerja"]) expect(g2.id).toContain(`>${c}<`);
    // One Approver decides G2 (owner's ruling, 2026-12-17): no approval count on the card.
    expect(g2.en).not.toMatch(/approvals/i);
    expect(g2.id).not.toMatch(/persetujuan/i);
    const light = both(card({ variant: "parked", summary: "CI limit", onDecide: none })).en;
    expect(light).toContain(">Try again<");
    expect(light).not.toContain(">Make a new plan<");
    expect(both(card({ variant: "parked", summary: "QA limit", full: true, onDecide: none })).en).toContain(">Make a new plan<");
  });

  it("plain words first (Alvien, 2026-12-17): what to check, a field that asks with an example, the technical names folded away", () => {
    const g2 = both(card({ variant: "g2", summary: "Fix the date", bound: "a1b2c3d4e5f6", onDecide: none }));
    expect(g2.en).toContain("What to check");
    expect(g2.en).toContain("Do the test results below show the work does what was asked?");
    expect(g2.id).toContain("Yang perlu Anda cek");
    expect(g2.en).toContain('placeholder="For example: done tasks still show at the top of the list."');
    expect(g2.id).toContain('placeholder="Contoh: tugas yang sudah selesai masih muncul paling atas."');
    // G2 and the commit sit under "Technical details", after the plain title.
    expect(g2.en).toMatch(/<summary[^>]*>.*Technical details/s);
    expect(g2.en.indexOf("Technical details")).toBeLessThan(g2.en.indexOf("G2 · Commit a1b2c3d4e5f6"));
    expect(g2.en.indexOf("Check the finished work")).toBeLessThan(g2.en.indexOf("G2 · Commit"));
    expect(g2.id).toContain("Detail teknis");
    // A parked run explains each way on, only the ways it has.
    const light = both(card({ variant: "parked", summary: "CI limit", onDecide: none }));
    expect(light.en).toContain("Try again: the agent works on it again, with its tries reset.");
    expect(light.en).not.toContain("Make a new plan:");
    expect(light.id).toContain("Tutup run: run selesai dan tidak ada yang masuk ke aplikasi.");
    expect(light.en).not.toContain("Technical details");
  });

  it("the note says when it may stay empty: needed to reject only where Reject exists", () => {
    expect(both(card({ variant: "g2", summary: "x", bound: "a1b2c3d", onDecide: none })).en).toContain("Optional to approve, needed to reject. Saved in the run&#x27;s history with your name.");
    expect(both(card({ variant: "parked", summary: "x", onDecide: none })).en).not.toContain("needed to reject");
    expect(both(card({ variant: "parked", summary: "x", onDecide: none })).id).toContain("Boleh kosong. Disimpan di riwayat run dengan nama Anda.");
  });

  it("Reject and Close run say their intent (caution), Approve is the primary", async () => {
    const el = await mount({ variant: "g2", summary: "x", bound: "a1b2c3d", onDecide: none });
    expect(button(el, "Reject the work").dataset.variant).toBe("caution");
    expect(button(el, "Approve and add to the app").dataset.variant).toBe("default");
    await act(async () => root!.unmount()); root = undefined;
    const p = await mount({ variant: "parked", summary: "x", onDecide: none });
    expect(button(p, "Close the run").dataset.variant).toBe("caution");
  });

  it("reject needs a reason: blocked with why until one is written, then sends choice and reason", async () => {
    const onDecide = vi.fn();
    const el = await mount({ variant: "g1", summary: "x", bound: "b".repeat(64), onDecide });
    expect(button(el, "Reject the request").getAttribute("aria-disabled")).toBe("true");
    await act(async () => button(el, "Reject the request").click());
    expect(onDecide).not.toHaveBeenCalled();
    await type(el, "Out of scope for this quarter.");
    await act(async () => button(el, "Reject the request").click());
    expect(onDecide).toHaveBeenCalledWith({ choice: "reject", reason: "Out of scope for this quarter." });
    await act(async () => button(el, "Approve the plan").click());
    expect(onDecide).toHaveBeenLastCalledWith({ choice: "approve", reason: "Out of scope for this quarter." });
  });

  it("a viewer who may not decide sees every choice blocked with the reason, and nothing is sent", async () => {
    const onDecide = vi.fn();
    const el = await mount({ variant: "g2", summary: "x", bound: "a1b2c3d", blocked: "You sent this request. G2 must be decided by another Approver.", onDecide });
    for (const b of ["Approve and add to the app", "Send back to fix", "Reject the work"]) expect(button(el, b).getAttribute("aria-disabled")).toBe("true");
    expect(el.querySelector('[data-slot="decision-blocked"]')?.textContent).toBe("You sent this request. G2 must be decided by another Approver.");
    await act(async () => button(el, "Approve and add to the app").click());
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("while a choice is sent it shows pending and a second press sends nothing; a failure stays in the card", async () => {
    const onDecide = vi.fn();
    const el = await mount({ variant: "g1", summary: "x", bound: "b".repeat(64), pending: "approve", error: "The run moved on. Reload and decide again.", onDecide });
    expect(button(el, "Approve the plan").getAttribute("aria-busy")).toBe("true");
    await act(async () => button(el, "Approve the plan").click());
    expect(onDecide).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain("The run moved on.");
  });

  it("question: each option answers in one press; a written answer goes with Send answer", async () => {
    const onDecide = vi.fn();
    const el = await mount({ variant: "question", summary: "Which date format?", options: ["DD/MM/YYYY", "YYYY-MM-DD"], onDecide }, "id");
    expect(el.textContent).toContain("Agent butuh jawaban Anda untuk lanjut");
    expect(el.textContent).toContain("Pilih salah satu jawaban, atau tulis jawaban sendiri.");
    await act(async () => button(el, "YYYY-MM-DD").click());
    expect(onDecide).toHaveBeenCalledWith({ choice: "answer", reason: "YYYY-MM-DD" });
    await type(el, "Use the user's locale.");
    await act(async () => button(el, "Kirim jawaban").click());
    expect(onDecide).toHaveBeenLastCalledWith({ choice: "answer", reason: "Use the user's locale." });
  });

  it("every control is reachable by keyboard: native buttons and a labelled text field", async () => {
    const el = await mount({ variant: "g2", summary: "x", bound: "a1b2c3d", onDecide: none });
    const area = el.querySelector("textarea")!;
    expect(el.querySelector(`label[for="${area.id}"]`)?.textContent).toContain("Your note");
    expect([...el.querySelectorAll("button")].every((b) => b.tabIndex >= 0)).toBe(true);
  });
});
