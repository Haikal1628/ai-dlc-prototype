// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/client/api";
import { inApp } from "./render.test-util";

const calls = vi.hoisted(() => ({ api: vi.fn(), ok: vi.fn(), bad: vi.fn() }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: calls.ok, error: calls.bad } }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { PortClashNotice } = await import("./port-clash-notice");

const clash = { port: 13707, project: "lapak-kerja", staging: 12004, production: 12005 };
let root: Root | undefined;
beforeEach(() => { vi.clearAllMocks(); calls.api.mockResolvedValue({}); });
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
async function show(manage = true, lang: "en" | "id" = "en") {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(PortClashNotice, { space: "s", clash, manage }), lang)));
  return el;
}
const press = (el: Element, text: string) => act(async () => { [...el.querySelectorAll("button")].find((b) => b.textContent === text)!.click(); });

describe("a new project whose address another project has (PRD 19.6 R-4)", () => {
  it("names that project, offers this one's own ports, and sends the answer", async () => {
    const el = await show();
    expect(el.textContent).toContain("lapak-kerja already uses port 13707");
    expect(el.textContent).toContain("12004");
    await press(el, "Use its own ports");
    expect(calls.api).toHaveBeenCalledWith("/api/spaces/s/aidlc/project/ports", { method: "POST", body: JSON.stringify({ own: true }) });
    await press(el, "Keep the same ports");
    expect(calls.api).toHaveBeenLastCalledWith("/api/spaces/s/aidlc/project/ports", { method: "POST", body: JSON.stringify({ own: false }) });
    expect(calls.ok).toHaveBeenCalledTimes(2);
  });
  it("a refusal is said; whoever does not manage the project reads whom to ask", async () => {
    calls.api.mockRejectedValue(new ApiError(409, "invalid_state", "Already answered."));
    const el = await show();
    await press(el, "Use its own ports");
    expect(calls.bad).toHaveBeenCalledWith("Already answered.");
    await act(async () => root!.unmount());
    const other = await show(false, "id");
    expect(other.querySelector("button")).toBeNull();
    expect(other.textContent).toContain("Minta Product Owner");
  });
});
