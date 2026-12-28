// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const START = { animateBell: true, email: true, quietStart: null, quietEnd: null, timeZone: "Asia/Jakarta", version: 1 };
const server = { value: { ...START } as Record<string, unknown>, reads: 0, writes: [] as Record<string, unknown>[], slow: false };
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ starter: false }) }));
vi.mock("@/lib/client/api", () => ({
  errorText: String,
  api: async (url: string, init?: { method?: string; body?: string }) => {
    if (init?.method === "PUT") {
      const { version, ...next } = JSON.parse(init.body!) as Record<string, unknown>;
      if (version !== server.value.version) throw new Error("Your notification preferences changed. Refresh and try again.");
      server.writes.push(next);
      return (server.value = { ...next, version: Number(version) + 1 });
    }
    server.reads++;
    // Every read after the first one never ends: a slow inbox must not hold the switches.
    return server.reads > 1 && server.slow ? new Promise(() => {}) : { ...server.value };
  },
}));
const { NotificationsCard } = await import("./notifications-card");

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
beforeEach(() => { Object.assign(server, { value: { ...START }, reads: 0, writes: [], slow: false }); });
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
const email = () => document.querySelector<HTMLInputElement>('[role="switch"][aria-label="Email"]')!;
const settle = (ok: () => void) => vi.waitFor(async () => { await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); ok(); }, { timeout: 3000 });
async function open() {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(h(QueryClientProvider, { client: new QueryClient() }, h(NotificationsCard))));
  await settle(() => expect(email().disabled).toBe(false));
}

it("a switch that shows its new state takes the next press at once, however slow the rest of the inbox is", async () => {
  await open();
  server.slow = true;
  await act(async () => email().click());
  await settle(() => expect(email().checked).toBe(false));
  expect(email().getAttribute("aria-busy")).toBeNull();
  await act(async () => email().click());
  await settle(() => expect(email().checked).toBe(true));
  expect(server.writes.map((w) => w.email)).toEqual([false, true]);
});

it("a refused save reads the settings again, so the switch shows what is stored", async () => {
  await open();
  server.value = { ...START, version: 5 };
  await act(async () => email().click());
  await settle(() => expect(server.reads).toBe(2));
  await settle(() => expect(email().getAttribute("aria-busy")).toBeNull());
  expect(email().checked).toBe(true);
  expect(server.writes).toEqual([]);
});
