// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { ApiError } from "@/lib/client/api";
import { InProduction } from "./in-production";
import { inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; });
type Props = Parameters<typeof InProduction>[0];
type Check = NonNullable<Props["check"]>;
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
    expect(el.textContent).toContain("Replaced in production by request 4.");
    expect(el.textContent).not.toContain("This version is live");
    expect(button("Roll back")).toBeUndefined();
    expect(el.querySelector("a")).toBeNull();
  });

  const seen = (c: Partial<Check>): Check => ({ ok: true, at: Date.now(), since: Date.now() - 3_600_000, why: null, detail: null, restartedAt: null, ...c });
  const says = async (c: Partial<Check>) => (await mount({ check: seen(c) })).querySelector('[data-slot="in-production"]')!.textContent;
  const AGO = Date.now() - 5 * 60_000;

  it("says how the version is doing now, not only that it answered at its release", async () => {
    expect(await says({})).toContain("This version is live. Production answered healthy less than a minute ago.");
    expect(await says({ restartedAt: AGO })).toContain("It had stopped, so the worker started it again 5 min ago.");
  });

  it.each([
    [{ why: "unhealthy", detail: "500" }, "This version is live, but it stopped answering as healthy 5 min ago.", "Answer: 500"],
    [{ why: "failed", detail: "bun run serve exited with code 1." }, "The live app is down: it stopped 5 min ago, and it did not stay up when the worker started it again.", "bun run serve exited with code 1."],
    [{ why: "taken" }, "The live app is down: another program on this computer uses its address.", "Close that program."],
    [{ why: "key", detail: "SHOP_TOKEN" }, "The live app is down: the deploy key SHOP_TOKEN is not set.", "Once the key is set"],
  ] as const)("one that is down says so, why, and what to do: %o", async (c, text, more) => {
    const all = await says({ ok: false, since: AGO, ...c });
    expect(all).toContain(text);
    expect(all).toContain(more);
    expect(all).not.toContain("answered healthy");
    expect(button("Roll back")).toBeTruthy();
  });

  it("nobody looked for a while: it does not claim to know", async () => {
    const all = await says({ at: AGO });
    expect(all).toContain("nobody knows whether it still answers: the worker last looked 5 min ago.");
    expect(all).not.toContain("answered healthy");
  });

  const OFF = { at: AGO, byName: "Owen Halim", reason: "Wrong prices." };
  it("whoever may turns it off, with a reason; the one who may not sees no button", async () => {
    await mount({ check: seen({}) });
    expect(button("Turn off the live app")).toBeUndefined();
    await act(async () => root!.unmount());
    document.body.innerHTML = "";
    const onSwitch = vi.fn().mockRejectedValueOnce(new Error("A release is under way.")).mockResolvedValue(undefined);
    await mount({ check: seen({}), onSwitch });
    await act(async () => button("Turn off the live app")!.click());
    await vi.waitFor(() => expect(document.querySelector("textarea")).toBeTruthy());
    const confirm = () => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent?.trim() === "Turn off the live app") as HTMLButtonElement;
    await act(async () => confirm().click());
    await vi.waitFor(() => expect(document.body.textContent).toContain("Write a reason to turn it off."));
    expect(onSwitch).not.toHaveBeenCalled();
    await typeReason(" Wrong prices. ");
    await act(async () => confirm().click());
    await vi.waitFor(() => expect(document.body.textContent).toContain("A release is under way."));
    expect(document.querySelector("textarea")!.value).toBe(" Wrong prices. ");
    await act(async () => confirm().click());
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(onSwitch).toHaveBeenLastCalledWith(false, "Wrong prices.");
    // The same button turns it on again, so whoever works by keyboard is still on it.
    const same = button("Turn off the live app")!;
    await act(async () => root!.render(inApp(h(InProduction, { run: live, blocked: null, busy: false, problem: null, onRollback: async () => true, check: seen({}), off: OFF, onSwitch }), "en")));
    expect(button("Turn on the live app")).toBe(same);
  });

  it("one that is off says who and why, has no link that leads nowhere, and is turned on at once; a refusal is said beside the button", async () => {
    const onSwitch = vi.fn().mockRejectedValueOnce(new ApiError(409, "space_archived", "Restore the project first.")).mockResolvedValue(undefined);
    const el = await mount({ check: seen({ ok: false, why: "off" }), off: OFF, onSwitch });
    expect(el.textContent).toContain("Owen Halim turned the live app off 5 min ago.");
    expect(el.querySelector('[data-slot="live-reason"]')!.textContent).toBe("Reason: Wrong prices.");
    expect(el.querySelector("a")).toBeNull();
    expect(button("Turn off the live app")).toBeUndefined();
    await act(async () => button("Turn on the live app")!.click());
    expect(el.querySelector('[role="alert"]')!.textContent).toBe("Restore the project first.");
    await act(async () => button("Turn on the live app")!.click());
    expect(onSwitch).toHaveBeenLastCalledWith(true, "");
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it("one that is down for want of a key leads whoever manages the project to the keys", async () => {
    const why = { check: seen({ ok: false, why: "key", detail: "SHOP_TOKEN" }), keysHref: "/aidlc/projects/p?tab=settings#deploy-keys" };
    expect((await mount(why)).textContent).not.toContain("Open deploy keys");
    await act(async () => root!.unmount());
    const el = await mount({ ...why, onSwitch: vi.fn() });
    expect([...el.querySelectorAll("a")].find((a) => a.textContent === "Open deploy keys")!.getAttribute("href")).toBe(why.keysHref);
    await act(async () => root!.unmount());
    expect((await mount({ ...why, check: seen({}), onSwitch: vi.fn() })).textContent).not.toContain("Open deploy keys");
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
