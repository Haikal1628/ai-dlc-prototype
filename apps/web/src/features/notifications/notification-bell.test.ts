// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { mustChangePassword: false } }) }));
vi.mock("./use-live-notifications", () => ({ useLiveNotifications: () => {} }));
vi.mock("@/lib/client/api", () => ({
  errorText: String,
  api: async (url: string) => url.includes("summary") ? { unread: 2, capped: false, snapshot: "s", updatedAt: "" }
    : url.includes("preferences") ? { animateBell: true, liveUpdates: true } : { items: [], total: 0, page: 1, pageSize: 15 },
}));
const { NotificationBell } = await import("./notification-bell");

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });

it("the bell loads its inbox on demand: tabs and list are not in the shell's first load", () => {
  const s = readFileSync(path.join(import.meta.dirname, "notification-bell.tsx"), "utf8");
  expect(s).not.toMatch(/^import (?!type\b)[^;]*(ui\/tabs|notification-list|notification-panel)"/m);
  expect(s).toMatch(/dynamic<[^(]*\(\(\) => import\("\.\/notification-panel"\)/);
});

it("a press opens the whole popover with focus inside, and its chosen tab is kept after closing", async () => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(h(QueryClientProvider, { client: new QueryClient() }, h(NotificationBell))));
  const bell = () => document.querySelector<HTMLButtonElement>('[data-slot="notification-bell"]')!;
  const panel = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="Notifications"]');
  const settle = (ok: () => void) => vi.waitFor(async () => { await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); ok(); }, { timeout: 5000 });
  expect(panel()).toBeNull();
  await act(async () => bell().click());
  await settle(() => expect(panel()?.textContent).toContain("No notifications yet"));
  expect(panel()!.contains(document.activeElement)).toBe(true);
  expect(document.activeElement).not.toBe(panel());
  const tab = (name: string) => [...panel()!.querySelectorAll<HTMLElement>('[role="tab"]')].find((x) => x.textContent!.startsWith(name))!;
  await act(async () => tab("Archived").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })));
  expect(tab("Archived").getAttribute("aria-selected")).toBe("true");
  await act(async () => bell().click());
  await settle(() => expect(panel()).toBeNull());
  await act(async () => bell().click());
  await settle(() => expect(panel()).not.toBeNull());
  expect(tab("Archived").getAttribute("aria-selected")).toBe("true");
});
