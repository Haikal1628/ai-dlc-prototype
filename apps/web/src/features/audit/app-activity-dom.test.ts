// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { AppActivityNav } from "./app-activity";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/audit/activity", useRouter: () => ({ push }) }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ perms: new Set(["audit.view"]), starter: false }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount() {
  const box = document.body.appendChild(document.createElement("div"));
  await act(async () => { createRoot(box).render(h(AppActivityNav, { current: "changes", tabs: false, segment: true })); });
  return [...box.querySelectorAll<HTMLButtonElement>("[role=radio]")];
}

describe("the Changes / Sign-ins segment (mockup app-activity)", () => {
  it("opens the other log at its own URL", async () => {
    push.mockClear();
    const [, signIns] = await mount();
    await act(async () => { signIns!.click(); });
    expect(push).toHaveBeenCalledWith("/audit/auth");
  });
  it("pressing the log already open does nothing: its filters and the history stay", async () => {
    push.mockClear();
    const [changes] = await mount();
    await act(async () => { changes!.click(); });
    expect(push).not.toHaveBeenCalled();
  });
});
