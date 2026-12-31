// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client/api";
import { inApp } from "./render.test-util";

/** Releasing the version in main from the project's page (PRD 19.6 R-3): what happens is said first, sent once, and a refusal stays. */
const calls = vi.hoisted(() => ({ api: vi.fn(), toast: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: calls.push }) }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: Object.assign(calls.toast, { success: calls.toast, error: vi.fn() }) }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { ReleaseAgainLine } = await import("./release-again");

const S = "0190a0b0-0000-7000-8000-000000000001", R = "0190a0b0-0000-7000-8000-000000000002";
const version = { run: 7, runId: R, title: "Change the banner", stage: "rolledBack" as const, may: true };
let root: Root | undefined;
beforeEach(() => { calls.api.mockReset(); calls.toast.mockReset(); calls.push.mockReset(); });
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
async function show(o: { may?: boolean; unfinished?: true; archived?: boolean; lang?: "en" | "id" } = {}) {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(ReleaseAgainLine, { space: S, version: { ...version, may: o.may ?? true, ...(o.unfinished ? { unfinished: true as const } : {}) }, archived: o.archived ?? false }), o.lang ?? "en")));
  return el;
}
const dialog = () => document.querySelector('[role="dialog"]')!;
const press = (inside: Element, text: string) => act(async () => { [...inside.querySelectorAll("button")].find((b) => b.textContent === text)!.click(); });

describe("the version in the app's code that is not live", () => {
  it("names the request and why, says what comes, sends the reason once and opens the request", async () => {
    calls.api.mockResolvedValue({ id: R });
    const el = await show();
    expect(el.textContent).toContain("#7 Change the banner");
    await press(el, "Release this version");
    expect(dialog().textContent).toContain("No AI works on it, and no new request is needed.");
    await press(dialog(), "Release this version");
    expect(calls.api.mock.calls.filter(([, i]) => i?.method === "POST")).toEqual([[`/api/spaces/${S}/aidlc/runs/${R}/release-again`, { method: "POST", body: JSON.stringify({ reason: "" }) }]]);
    expect(calls.push).toHaveBeenCalledWith(`/aidlc/requests/${R}`);
  });
  it("a release that could not be put back does not say the version is not live", async () => {
    const text = (await show({ unfinished: true })).textContent!;
    expect(text).toContain("The last release did not finish");
    expect(text).not.toContain("not live yet");
  });
  it("a refusal stays in the dialog", async () => {
    calls.api.mockImplementation(async (_: string, init?: { method?: string }) => { if (init?.method === "POST") throw new ApiError(409, "invalid_state", "Request #9 brought a newer version."); return {}; });
    const el = await show();
    await press(el, "Release this version");
    await press(dialog(), "Release this version");
    expect(dialog().querySelector('[role="alert"]')!.textContent).toBe("Request #9 brought a newer version.");
    expect(calls.push).not.toHaveBeenCalled();
  });
  it("whoever may not release it, or an archived project, gets the reason and no dialog", async () => {
    for (const o of [{ may: false }, { archived: true }]) {
      const el = await show(o);
      const b = [...el.querySelectorAll("button")].find((x) => x.textContent!.includes("Release this version"))!;
      expect(b.getAttribute("aria-disabled")).toBe("true");
      await act(async () => b.click());
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      await act(async () => root!.unmount());
      document.body.innerHTML = "";
    }
    expect((await show({ lang: "id" })).textContent).toContain("Rilis versi ini");
  });
});
