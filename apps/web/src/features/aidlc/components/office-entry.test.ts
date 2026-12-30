// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { getT } from "../i18n";
import { atG1, building, live, logOf } from "../office-story.test-util";
import OfficeEntry from "./office-entry";
import type { OfficeScreenState } from "./office-screen";
import { inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@starterkit/ui/motion", async (real) => ({ ...(await real<object>()), usePrefersReducedMotion: () => true }));
vi.mock("next/navigation", () => ({ useParams: () => ({}), useRouter: () => ({ push: () => {} }) }));
vi.mock("../use-aidlc", async (real) => ({ ...(await real<object>()), useAidlcLive: () => null }));

/** The sidebar's office around what the API says: which run it opens on, and what makes it leave it (§12.12.5). */
const t = getT("en"), none = { code: "x" };
type Row = { id: string; at: number; run: RunState; waitingOn?: string | null };
let root: Root | null = null, host: HTMLDivElement, active: Row[] = [], cards: { runId: string; gate: string }[] = [], known: Row[] = [], broken = new Set<string>();
const row = (r: Row) => ({ id: r.id, spaceId: "s1", projectId: "p1", number: 7, title: `Title ${r.id}`, updatedAt: new Date(r.at).toISOString(), risk: null, waitingOn: r.waitingOn ?? null, stage: r.run.stage, run: r.run });
const page = (items: unknown[], total = items.length) => ({ items, total, page: 1, pageSize: 100 });
function answer(url: string): unknown {
  if (url.startsWith("/api/aidlc/home")) return { needsAction: { items: cards.map((c) => ({ ...c, projectId: "p1", spaceId: "s1", number: 7, title: `Title ${c.runId}`, waitingMs: 1, blocker: true })) }, tiles: { runningByStage: {}, waitingOnPeople: 0 }, runs: { ended: 0, spentUsd: null } };
  if (url.startsWith("/api/aidlc/requests")) return page(active.map(row));
  const run = known.find((r) => url.includes(`/runs/${r.id}`));
  if (!run) return undefined;
  if (!url.includes("/events")) return { ...row(run), source: "live", rules: { ci: 2, rework: 2, replan: 1 }, viewer: { blocked: { g1: none, g2: none, g3: none, answer: none, parked: none } }, waitingFor: null };
  const n = Number(new URL(url, "http://x").searchParams.get("page")), log = logOf(run.run).map((event) => ({ event }));
  // Three pages, as a longer log has them.
  return page(log.slice((n - 1) * 5, n === 3 ? undefined : n * 5), 250);
}
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  active = []; cards = []; known = []; broken = new Set();
  vi.stubGlobal("fetch", async (url: string) => {
    const body = answer(String(url));
    if (body === undefined) return new Promise(() => {});
    return [...broken].some((x) => String(url).includes(x)) ? new Response(JSON.stringify({ error: { code: "internal", message: "x" } }), { status: 500 }) : new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
});
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); vi.useRealTimers(); });

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function open() {
  host = document.createElement("div");
  const el = document.createElement("div");
  document.body.append(host, el);
  const screen: OfficeScreenState = { host, mode: "layer", open: () => {}, close: () => {} };
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(OfficeEntry, { screen, project: null }))));
  await pass(300);
}
const slot = (s: string) => host.querySelector(`[data-slot="${s}"]`)?.textContent ?? null;

describe("the run the sidebar's office stays on", () => {
  it("two active runs: an event on the other one never takes the office there, and is no more urgent", async () => {
    const a = { id: "a", at: 2_000, run: building() }, b = { id: "b", at: 1_000, run: building() };
    active = [a, b]; known = [a, b];
    await open();
    expect(slot("office-title")).toContain("Title a");
    active = [a, { ...b, at: 3_000 }];
    await pass(16_000);
    expect([slot("office-title")!.includes("Title a"), slot("office-urgent")]).toEqual([true, null]);
    cards = [{ runId: "b", gate: "g1" }];
    await pass(16_000);
    expect(slot("office-title")).toContain("Title a");
    expect(slot("office-urgent")).toContain("Title b");
  });
  it("a run that waits for somebody else is active", async () => {
    const a = { id: "a", at: 1, run: atG1(), waitingOn: "Owner" };
    active = [a]; known = [a];
    await open();
    expect(slot("office-title")).toContain("Title a");
  });
  it("the one on screen went live and was the last: it stays, live, and nothing says that no request is active", async () => {
    const a = { id: "a", at: 1, run: building() };
    active = [a]; known = [a];
    await open();
    active = []; known = [{ ...a, run: live() }];
    await pass(16_000);
    expect(slot("office-title")).toContain("Title a");
    expect(host.textContent).not.toContain(t("office.noRun"));
  });
  it("none active when it opens: it rests", async () => {
    await open();
    expect(slot("office-title")).toContain(t("office.noRun"));
  });
});

describe("a page of the run's events that fails", () => {
  it("the story goes on from the others, and the office says some are missing", async () => {
    const a = { id: "a", at: 1, run: building() };
    active = [a]; known = [a]; broken.add("page=2");
    await open();
    await pass(15_000);
    expect(slot("office-gap")).toContain(t("run.eventsMissing"));
    expect(slot("office-folder-text")).not.toBeNull();
  });
});
