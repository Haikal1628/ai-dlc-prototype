// @vitest-environment happy-dom
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@starterkit/ui/ui/tooltip";
import { ApiError } from "@/lib/client/api";
import { AuthTextProvider } from "./auth-text";
import { LoginForm } from "./login-form";
import { TwoFactorForm } from "./two-factor-form";
import { authWordsOf } from "./words";

const calls = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => undefined, refresh: () => undefined }) }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
vi.mock("@/components/lazy-confirm", async () => ({ LazyConfirmActionDialog: (await import("@starterkit/ui/ds/confirm-action-dialog")).ConfirmActionDialog }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
async function show(node: ReactNode) {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(h(TooltipProvider, null, h(AuthTextProvider, { lang: "id", words: authWordsOf("id"), children: node }))));
}

describe("the sign-in parts that render outside <main>", () => {
  it("the account's menu and the forget dialog carry the page's language", async () => {
    await show(h(LoginForm, { next: "/", providers: { google: false, apple: false }, accounts: [{ slot: 0, name: "Rina", login: "rina" }] as never }));
    const trigger = document.querySelector<HTMLElement>('[aria-label="Tindakan untuk Rina"]')!;
    await act(async () => { trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 })); trigger.click(); });
    await vi.waitFor(async () => { await act(async () => undefined); expect(document.querySelector('[role="menu"]')).not.toBeNull(); }, { timeout: 20_000 });
    expect(document.querySelector('[role="menu"]')!.getAttribute("lang")).toBe("id");
    await act(async () => document.querySelector<HTMLElement>('[role="menuitem"]')!.click());
    expect(document.querySelector('[role="dialog"]')!.getAttribute("lang")).toBe("id");
  }, 30_000);
});

describe("the code step's 401", () => {
  it("after a trusted-device sign-in names the device; after a password only the expired sign-in", async () => {
    for (const [offerTrust, key] of [[false, "error.device"], [true, "error.expired"]] as const) {
      calls.api.mockRejectedValueOnce(new ApiError(401, "unauthenticated", "x"));
      await show(h(TwoFactorForm, { next: "/", offerTrust }));
      const input = document.querySelector<HTMLInputElement>("#code")!;
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "123456"); input.dispatchEvent(new Event("input", { bubbles: true })); });
      expect(document.querySelector('[role="alert"]')!.textContent).toBe(authWordsOf("id")[key as "error.expired"]);
      await act(async () => root!.unmount());
      document.body.innerHTML = "";
    }
  });
});
