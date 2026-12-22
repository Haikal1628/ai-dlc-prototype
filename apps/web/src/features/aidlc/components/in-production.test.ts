// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { InProduction } from "./in-production";
import { inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; });
type Props = Parameters<typeof InProduction>[0];
async function mount(p: Partial<Props> = {}) {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(InProduction, { run: live, blocked: null, busy: false, problem: null, onRollback: async () => true, ...p }), "en")));
  return el;
}
const T = Date.UTC(2026, 11, 18, 9, 0);
// A released run as the run page reads it: its merge commit and production's last healthy answer.
const live = {
  stage: "live", applying: null,
  log: [
    { actor: "Orchestrator", title: "Merged", detail: "", at: T, version: "e518d39129f8835d768dcff4627a6f3c5f04eb79" },
    { actor: "Orchestrator", title: "Production healthy", detail: "", at: T, health: { target: "production", url: "http://127.0.0.1:4802/health", status: 200, ms: 3, ok: true, checks: 1 } },
  ],
} as unknown as RunState;
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);
const typeReason = async (text: string) => {
  const area = document.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("In production (kontrak G3 section 3)", () => {
  it("the live release: its version, production's address to open and Roll back", async () => {
    const el = await mount();
    expect(el.textContent).toContain("This version is live.");
    expect(el.textContent).toContain("e518d39129f8");
    expect(el.querySelector("a")?.getAttribute("href")).toBe("http://127.0.0.1:4802/");
    expect(button("Roll back")).toBeTruthy();
  });

  it("names the version it replaced and how it was released", async () => {
    const el = await mount({ released: { command: "bun run deploy", before: "0123456789abcdef" } });
    expect(el.querySelector('[data-slot="released-with"]')!.textContent).toBe("Version before0123456789abReleased withbun run deploy");
  });

  it("a release a newer one replaced says so, offers no rollback and no link to production", async () => {
    const el = await mount({ replacedBy: 4 });
    expect(el.textContent).toContain("Replaced in production by run 4.");
    expect(el.textContent).not.toContain("This version is live");
    expect(button("Roll back")).toBeUndefined();
    expect(el.querySelector("a")).toBeNull();
  });

  it("the dialog refuses without a reason and keeps a refused request open with the reason typed", async () => {
    const onRollback = vi.fn().mockRejectedValueOnce(new Error("The rollback was not asked for.")).mockResolvedValue(true);
    await mount({ onRollback });
    await act(async () => button("Roll back")!.click());
    await vi.waitFor(() => expect(document.querySelector("textarea")).toBeTruthy());
    const confirm = () => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent?.trim() === "Roll back") as HTMLButtonElement;
    await act(async () => confirm().click());
    await vi.waitFor(() => expect(document.body.textContent).toContain("Write a reason to roll back."));
    expect(onRollback).not.toHaveBeenCalled();
    await typeReason("The footer shows the wrong word");
    await act(async () => confirm().click());
    await vi.waitFor(() => expect(document.body.textContent).toContain("The rollback was not asked for."));
    expect(document.querySelector("textarea")!.value).toBe("The footer shows the wrong word");
    await act(async () => confirm().click());
    await vi.waitFor(() => expect(onRollback).toHaveBeenLastCalledWith("The footer shows the wrong word"));
  });
});
