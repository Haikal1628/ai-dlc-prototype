// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement as h } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AidlcEventDto } from "@starterkit/shared/contracts/aidlc";
import type { Page } from "@starterkit/shared/contracts/common";
import { makeEvent } from "@starterkit/shared/aidlc/events";
import { aidlcEvents } from "@/lib/shared/queries";
import { messagesOf } from "./i18n";
import { LangProvider } from "./i18n/lang";

/** The Activity tab's hook: every page of the run's events, the filter given, new since the last visit in this browser. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const urls: string[] = [];
let pages: Record<number, Page<AidlcEventDto>>;
vi.mock("@/lib/client/api", () => ({
  api: async (url: string) => { urls.push(url); const p = Number(new URL(url, "http://x").searchParams.get("page")); return pages[p]; },
  retryUnlessNotFound: () => false,
}));
const { useAidlcActivity, ACTIVITY_MAX_PAGES } = await import("./use-activity");

const S = "0190a0b0-0000-7000-8000-000000000001", R = "0190a0b0-0000-7000-8000-000000000002";
const T = Date.UTC(2026, 11, 17, 2, 0);
const dto = (seq: number): AidlcEventDto => {
  const e = makeEvent({ run: 7, seq, at: T + seq * 1000, actor: seq % 2 ? "Builder" : "CI", kind: "step", title: "CI green", text: "", policyVersion: "p" });
  return { seq, at: new Date(e.at).toISOString(), event: e as unknown as Record<string, unknown> };
};
const pageOf = (n: number, total: number): Page<AidlcEventDto> => ({
  items: Array.from({ length: Math.max(0, Math.min(100, total - (n - 1) * 100)) }, (_, i) => dto((n - 1) * 100 + i + 1)), total, page: n, pageSize: 100,
});
let root: Root, out: ReturnType<typeof useAidlcActivity>;
beforeEach(() => { urls.length = 0; localStorage.clear(); });
afterEach(() => act(() => root?.unmount()));
async function mount(filter = { actor: "" as const, source: "" as const }) {
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById("root")!);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Probe() { out = useAidlcActivity(S, R, filter); return null; }
  await act(async () => root.render(h(QueryClientProvider, { client: qc }, h(LangProvider, { value: "en", messages: messagesOf("en"), children: h(Probe) }))));
  for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe("useAidlcActivity", () => {
  it("reads every page of the log, under the events key, and builds the view", async () => {
    pages = { 1: pageOf(1, 250), 2: pageOf(2, 250), 3: pageOf(3, 250) };
    await mount();
    expect(urls.sort()).toEqual([1, 2, 3].map((p) => aidlcEvents(S, R, p).url).sort());
    expect(out.view?.rows).toHaveLength(250);
    expect(out.view?.lastSeq).toBe(250);
    expect(out.truncated).toBe(false);
  });
  it("past the page cap it keeps the first page and the newest ones, and says the log was cut", async () => {
    pages = Object.fromEntries(Array.from({ length: ACTIVITY_MAX_PAGES + 2 }, (_, i) => [i + 1, pageOf(i + 1, (ACTIVITY_MAX_PAGES + 2) * 100)]));
    await mount();
    expect(urls).toHaveLength(ACTIVITY_MAX_PAGES);
    expect(urls.sort()).toEqual([1, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((p) => aidlcEvents(S, R, p).url).sort());
    expect(out.view?.lastSeq).toBe(1200);
    expect(out.truncated).toBe(true);
  });
  it("first visit: everything is new; the visit is remembered, so the next one marks only what came after", async () => {
    pages = { 1: pageOf(1, 5) };
    await mount();
    expect(out.view?.newCount).toBe(5);
    act(() => root.unmount());
    pages = { 1: pageOf(1, 8) };
    await mount();
    expect(out.view?.newCount).toBe(3);
    expect(out.view?.rows.filter((r) => r.isNew).map((r) => r.seq)).toEqual([8, 7, 6]);
  });
  it("the server's page and the browser's first render agree, though only the browser remembers the last visit", async () => {
    pages = { 1: pageOf(1, 6) };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    qc.setQueryData(aidlcEvents(S, R, 1).key, pages[1]);
    function Marks() { const a = useAidlcActivity(S, R, { actor: "", source: "" }); return h("p", null, (a.view?.rows ?? []).map((r) => (r.isNew ? "N" : "-")).join("")); }
    const tree = () => h(QueryClientProvider, { client: qc }, h(LangProvider, { value: "en", messages: messagesOf("en"), children: h(Marks) }));
    const html = renderToString(tree()); // the server has no memory of this browser's visits
    localStorage.setItem(`aidlc.seen.${R}`, "4");
    document.body.innerHTML = `<div id="root">${html}</div>`;
    const errors: unknown[] = [];
    await act(async () => { root = hydrateRoot(document.getElementById("root")!, tree(), { onRecoverableError: (e) => errors.push(e) }); });
    expect(errors).toEqual([]);
    expect(document.getElementById("root")!.textContent).toBe("NN----");
  });
  it("applies the filter it is given", async () => {
    pages = { 1: pageOf(1, 6) };
    await mount({ actor: "CI" as never, source: "" });
    expect(out.view?.rows.map((r) => r.seq)).toEqual([6, 4, 2]);
  });
});
