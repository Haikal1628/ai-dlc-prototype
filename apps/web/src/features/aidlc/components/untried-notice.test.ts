// @vitest-environment happy-dom
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client/api";
import { decisionBody } from "../run-page";
import { inApp } from "./render.test-util";

/** An app nobody has built or tried: what is missing by name, the tick without which nobody approves, and the way to check it again. */
const calls = vi.hoisted(() => ({ api: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: Object.assign(calls.toast, { success: calls.toast, error: vi.fn() }) }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { DecisionCard } = await import("./decision-card");
const { default: TryAgainDialog } = await import("./try-again-dialog");
await import("./untried-notice");
await import("./g2-facts");

const S = "0190a0b0-0000-7000-8000-000000000001", R = "0190a0b0-0000-7000-8000-000000000002", BY = { kind: "kotlin" as const, missing: ["Gradle", "Android SDK Platform 37"] };
let root: Root | undefined;
beforeEach(() => { calls.api.mockReset(); calls.toast.mockReset(); });
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
async function show(node: ReactNode, lang: "en" | "id" = "en") {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(node, lang)));
  return el;
}
const soon = async (f: () => unknown) => { for (let i = 0; i < 100 && !f(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); };
const named = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === name)!;
const card = (more: object = {}) => {
  const sent: unknown[] = [], onTryAgain = vi.fn();
  return { sent, onTryAgain, node: h(DecisionCard, { variant: "g2", request: "The list of jobs", checks: [], cost: { usd: 1 }, bound: "c".repeat(40), untried: { by: BY, onTryAgain }, onDecide: (d) => { sent.push(d); }, ...more }) };
};

describe("the final approval of an app nobody has tried", () => {
  it("names what is missing; Approve works only after the tick, which goes along; asking for a fix needs none", async () => {
    const c = card(), el = await show(c.node);
    await soon(() => el.querySelector('[data-slot="untried"]') && el.querySelector('[data-slot="g2-facts"]'));
    expect(el.querySelector('[data-slot="untried-missing"]')!.textContent).toBe("Not on this computer: Gradle, Android SDK Platform 37");
    expect(el.textContent).toContain("Tick that you know nobody has tried this app.");
    expect([...el.querySelectorAll("label")].map((l) => l.textContent)).toContain("I know that nobody has built or tried this app");
    await act(async () => named("Approve").click());
    expect(c.sent).toEqual([]);
    await act(async () => el.querySelector<HTMLElement>('[role="checkbox"]')!.click());
    await act(async () => named("Approve").click());
    expect(c.sent).toEqual([{ choice: "approve", reason: "", followed: false, untriedRead: true }]);
    await act(async () => named("Check again").click());
    expect(c.onTryAgain).toHaveBeenCalledOnce();
  });
  it("who may not decide reads it without a tick", async () => {
    const el = await show(card({ blocked: "The requester decides." }).node);
    await soon(() => el.querySelector('[data-slot="untried"]'));
    expect(el.querySelector('[role="checkbox"]')).toBeNull();
  });
  it("the tick is sent with an approval only", () => {
    const run = { reviewSha: "c".repeat(40) } as never;
    expect(decisionBody(run, "g2", "approve", "", undefined, true)).toMatchObject({ choice: "approve", untriedRead: true });
    expect(decisionBody(run, "g2", "rework", "x", undefined, true)).not.toHaveProperty("untriedRead");
    expect(decisionBody(run, "g2", "approve", "")).not.toHaveProperty("untriedRead");
  });
});

describe("checking it again", () => {
  it("says what happens first, sends the reason, and keeps a refusal in the dialog", async () => {
    const onClose = vi.fn();
    await show(h(TryAgainDialog, { space: S, id: R, onClose }));
    const dialog = document.querySelector('[role="dialog"]')!;
    for (const words of ["no AI works on it", "also when it was approved before"]) expect(dialog.textContent).toContain(words);
    calls.api.mockRejectedValueOnce(new ApiError(409, "invalid_state", "This app can't be checked again now."));
    await act(async () => named("Check again").click());
    expect([dialog.querySelector('[role="alert"]')!.textContent, onClose.mock.calls.length]).toEqual(["This app can't be checked again now.", 0]);
    calls.api.mockResolvedValueOnce({});
    await act(async () => named("Check again").click());
    expect(calls.api).toHaveBeenLastCalledWith(`/api/spaces/${S}/aidlc/runs/${R}/try-again`, { method: "POST", body: JSON.stringify({ reason: "" }) });
    expect([calls.toast.mock.calls.length, onClose.mock.calls.length]).toEqual([1, 1]);
  });
  it("reads Indonesian too", async () => {
    await show(h(TryAgainDialog, { space: S, id: R, onClose: () => {} }), "id");
    expect(document.querySelector('[role="dialog"]')!.textContent).toContain("Cek lagi aplikasi ini?");
  });
});
