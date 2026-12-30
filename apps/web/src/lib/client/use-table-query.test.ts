// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { useNewKeys } from "@starterkit/ui/motion";
import { AIDLC_DECISIONS } from "@/lib/shared/queries";
import { useTableQuery } from "./use-table-query";

const s = vi.hoisted(() => ({ search: "", rows: {} as Record<string, string[]>, wait: null as Promise<void> | null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/decisions", useSearchParams: () => new URLSearchParams(s.search) }));
vi.mock("@/lib/client/prefs-context", () => ({ usePrefs: () => ({ prefs: { views: {}, columns: {} }, update: () => undefined }) }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { id: "u" }, perms: new Set<string>() }) }));
vi.mock("@/lib/client/api", () => ({ api: async (url: string) => {
  await s.wait;
  const items = s.rows[/tab=(\w+)/.exec(url)?.[1] ?? "waitingForMe"]!.map((id) => ({ id }));
  return { items, total: items.length, page: 1, pageSize: 15, totalCapped: false };
} }));

/** As DataTable does with what a list spreads on it. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const DEF = AIDLC_DECISIONS(null);
function List() {
  const q = useTableQuery<{ id: string }, Record<string, string>>(DEF as never);
  const lit = useNewKeys(q.rows.map((r) => r.id), { enabled: q.flashNew.highlightNew, scope: q.flashNew.highlightScope });
  return h("ul", null, q.rows.map((r) => h("li", { key: r.id, className: lit.has(r.id) ? "new" : undefined }, r.id)));
}
const box = document.createElement("div");
const words = (sel: string) => [...box.querySelectorAll(sel)].map((el) => el.textContent);
const settle = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
let stop: (() => void) | null = null;
afterEach(() => { stop?.(); stop = null; });

it("flashNew: a row that arrives in the list on screen is new once; the first load and another tab's rows never are (U13)", async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRoot(box);
  stop = () => root.unmount();
  const draw = () => act(async () => root.render(h(QueryClientProvider, { client: qc }, h(List))));
  s.rows = { waitingForMe: ["a", "b"], decidedByMe: ["x", "y"] };
  await draw(); await settle();
  expect([words("li"), words("li.new")]).toEqual([["a", "b"], []]);

  s.rows.waitingForMe = ["c", "a", "b"];
  await act(async () => { await qc.invalidateQueries(); }); await settle();
  expect([words("li"), words("li.new")]).toEqual([["c", "a", "b"], ["c"]]);

  // Another tab: the old rows stay while it loads, then its own come. Neither is an arrival.
  let answer = () => {};
  s.wait = new Promise((r) => { answer = r; });
  s.search = "tab=decidedByMe";
  await draw();
  expect(words("li")).toEqual(["c", "a", "b"]);
  answer(); s.wait = null; await settle();
  expect([words("li"), words("li.new")]).toEqual([["x", "y"], []]);

  // Back to the first tab once that flash is over, answered from memory at once.
  await settle(1300);
  s.search = "";
  await draw(); await settle();
  expect([words("li"), words("li.new")]).toEqual([["c", "a", "b"], []]);
});
