// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AidlcEventDto, AidlcHomeDto, AidlcProjectDto, AidlcRunDetailDto } from "@starterkit/shared/contracts/aidlc";
import { lineCases } from "@starterkit/shared/aidlc/line-fixtures.test-util";
import { ApiError } from "@/lib/client/api";
import { aidlcEvents, aidlcHome, aidlcProject, aidlcRun } from "@/lib/shared/queries";
import { messagesOf } from "./i18n";
import { LangProvider } from "./i18n/lang";

/** W1 data hooks: contract-shaped answers in, the page's data and words out; decisions post, then refresh every AI-DLC read. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const calls: { url: string; init?: RequestInit }[] = [];
let answer: (url: string, init?: RequestInit) => unknown;
vi.mock("@/lib/client/api", async (own) => ({
  ...(await own<object>()),
  api: async (url: string, init?: RequestInit) => { calls.push({ url, init }); const a = answer(url, init); if (a instanceof Error) throw a; return a; },
  retryUnlessNotFound: () => false,
}));
const hooks = await import("./use-aidlc");

const S = "0190a0b0-0000-7000-8000-000000000001", R = "0190a0b0-0000-7000-8000-000000000002", P = "0190a0b0-0000-7000-8000-000000000003";
const parked = Object.fromEntries(lineCases())["parked ciLimit one left"]!;
const DETAIL: AidlcRunDetailDto = {
  id: R, number: 7, title: "Export monthly report to CSV", requester: "Rina", stage: "parked", source: "live", seq: 12,
  createdAt: "2026-12-17T01:00:00.000Z", updatedAt: "2026-12-17T02:00:00.000Z", recorded: null,
  path: "full", risk: "Medium", status: "parked", waitingOn: "Approver", limits: { ci: { used: 1, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } }, rules: { ci: 2, rework: 2, replan: 1 }, run: parked as unknown as Record<string, unknown>,
  viewer: { roles: ["Approver"], blocked: { g1: { code: "notAt", d: "g1" }, g2: { code: "notAt", d: "g2" }, g3: { code: "notAt", d: "g3" }, rollback: { code: "notAt", d: "rollback" }, answer: { code: "notAt", d: "answer" }, parked: null, release: null }, moveFull: false, stop: false, reopen: false, tryAgain: false, review: null },
  waitingFor: null,
};
const HOME: AidlcHomeDto = {
  canCreateProject: false, projectsRoot: null, githubPush: false, projectsLeftOut: 0, orgKill: { on: false, at: null, byName: null, reason: null, canChange: false },
  needsAction: { items: [{ runId: R, projectId: P, projectName: "Tasks app", spaceId: S, number: 7, title: DETAIL.title, gate: "parked", role: "Approver", waitingMs: 60_000, risk: null, blocker: false, pool: ["Dimas"], yours: false }], total: 1, typicalWaitMs: null },
  runs: { range: "today", from: 0, started: 0, previous: 0, ended: 0, merged: 0, typicalMs: null, spentUsd: null, queued: 0, dots: [] },
  tiles: { projects: { active: 1, total: 1 }, runningByStage: {}, waitingOnPeople: 1, parked: 1, mergedThisWeek: 0, openRequests: 1, cost: { usd: 0.4, lowerBound: false } },
  projects: [{ id: P, spaceId: S, name: "Tasks app", roles: ["Approver"], canRequest: true, decidesOwn: true, setup: "ready", running: 0, waiting: 1, killed: false, live: false, kill: null, idle: false, archived: false, lastFinished: null, members: { names: ["Dimas"], total: 1 }, notLive: null, hourly: [], lastActivityAt: null, parts: [] }],
};
const PROJECT = { id: P, name: "Tasks app" } as unknown as AidlcProjectDto;
const EVENTS = { items: [{ seq: 1, at: "2026-12-17T01:00:00.000Z", event: { title: "Request snapshot taken" } }] as AidlcEventDto[], total: 1, page: 1, pageSize: 100 };
const ROUTES: Record<string, unknown> = { [aidlcHome().url]: HOME, [aidlcProject(S).url]: PROJECT, [aidlcRun(S, R).url]: DETAIL, [aidlcEvents(S, R).url]: EVENTS };

let root: Root, qc: QueryClient, out: Record<string, unknown>;
beforeEach(() => { calls.length = 0; answer = (url) => ROUTES[url] ?? new ApiError(404, "not_found", "Not found."); });
afterEach(() => act(() => root?.unmount()));
async function mount(lang: "en" | "id", use: () => Record<string, unknown>) {
  document.body.innerHTML = '<div id="root"></div>';
  root = createRoot(document.getElementById("root")!);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Probe() { out = use(); return null; }
  await act(async () => root.render(h(QueryClientProvider, { client: qc }, h(LangProvider, { value: lang, messages: messagesOf(lang), children: h(Probe) }))));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const data = (k: string) => (out[k] as { data?: unknown }).data;

describe("reads", () => {
  it("Home, the project, a run and its events, each from its own URL under the aidlc key", async () => {
    await mount("en", () => ({ home: hooks.useAidlcHome(), project: hooks.useAidlcProject(S), run: hooks.useAidlcRun(S, R), events: hooks.useAidlcEvents(S, R) }));
    expect(calls.map((c) => c.url).sort()).toEqual([aidlcEvents(S, R).url, aidlcHome().url, aidlcProject(S).url, aidlcRun(S, R).url].sort());
    expect(data("home")).toEqual(HOME);
    expect(data("project")).toEqual(PROJECT);
    expect(data("events")).toEqual(EVENTS);
    expect(qc.getQueryData(aidlcRun(S, R).key)).toEqual(DETAIL);
  });
  it("the run comes with its words in the viewer's language, the English kept as the original", async () => {
    await mount("id", () => ({ run: hooks.useAidlcRun(S, R) }));
    const run = out.run as ReturnType<typeof hooks.useAidlcRun>;
    expect(run.words?.line.text).toBe("Diparkir: Pengecekan otomatis project terus gagal. Menunggu Admin.");
    expect(run.words?.blocked.g1).toEqual({ text: "Request ini tidak sedang menunggu persetujuan rencana.", original: "This request is not waiting for plan approval." });
    expect(run.words?.blocked.parked).toBeNull();
  });
});

describe("actions", () => {
  it("Q20: moving a light run to the full path posts to its path route, keeps the answer as the run and refreshes the run", async () => {
    const after = { ...DETAIL, stage: "planning", path: "full" as const };
    answer = (url, init) => (init?.method === "POST" ? after : ROUTES[url]);
    await mount("en", () => ({ run: hooks.useAidlcRun(S, R), act: hooks.useAidlcActions(S) }));
    calls.length = 0;
    const a = out.act as ReturnType<typeof hooks.useAidlcActions>;
    let ok: unknown;
    await act(async () => { ok = await a.moveFull(R, "It touches sign-in too."); });
    expect(ok).toEqual(after);
    expect(calls[0]).toMatchObject({ url: `${aidlcRun(S, R).url}/path`, init: { method: "POST", body: JSON.stringify({ to: "full", reason: "It touches sign-in too." }) } });
    expect(calls.slice(1).map((c) => c.url)).toContain(aidlcRun(S, R).url);
  });
  it("stopping one request posts its reason to the stop route, keeps the answer as the run and refreshes the run", async () => {
    answer = (url, init) => (init?.method === "POST" ? DETAIL : ROUTES[url]);
    await mount("en", () => ({ run: hooks.useAidlcRun(S, R), act: hooks.useAidlcActions(S) }));
    calls.length = 0;
    let ok: unknown;
    await act(async () => { ok = await (out.act as ReturnType<typeof hooks.useAidlcActions>).stop(R, "Wrong page."); });
    expect(ok).toEqual(DETAIL);
    expect(calls[0]).toMatchObject({ url: `${aidlcRun(S, R).url}/stop`, init: { method: "POST", body: JSON.stringify({ reason: "Wrong page." }) } });
    expect(calls.slice(1).map((c) => c.url)).toContain(aidlcRun(S, R).url);
  });
  it("opening a closed request again posts its reason to the reopen route, keeps the answer as the run and refreshes the run", async () => {
    answer = (url, init) => (init?.method === "POST" ? DETAIL : ROUTES[url]);
    await mount("en", () => ({ run: hooks.useAidlcRun(S, R), act: hooks.useAidlcActions(S) }));
    calls.length = 0;
    let ok: unknown;
    await act(async () => { ok = await (out.act as ReturnType<typeof hooks.useAidlcActions>).reopen(R, "Needed after all."); });
    expect(ok).toEqual(DETAIL);
    expect(calls[0]).toMatchObject({ url: `${aidlcRun(S, R).url}/reopen`, init: { method: "POST", body: JSON.stringify({ reason: "Needed after all." }) } });
    expect(calls.slice(1).map((c) => c.url)).toContain(aidlcRun(S, R).url);
  });
  it("PRD 11.1: a check of QA's result posts to the run's review route with the verdict it read, keeps the answer as the run", async () => {
    const after = { ...DETAIL, viewer: { ...DETAIL.viewer, review: { verdictSeq: 12, pass: true, mine: "qaMissed" as const } } };
    answer = (url, init) => (init?.method === "POST" ? after : ROUTES[url]);
    await mount("en", () => ({ run: hooks.useAidlcRun(S, R), act: hooks.useAidlcActions(S) }));
    calls.length = 0;
    const a = out.act as ReturnType<typeof hooks.useAidlcActions>;
    const body = { label: "qaMissed" as const, blind: true, note: "No header row.", verdictSeq: 12 };
    let ok: unknown;
    await act(async () => { ok = await a.review(R, body); });
    expect(ok).toEqual(after);
    expect(calls[0]).toMatchObject({ url: `${aidlcRun(S, R).url}/review`, init: { method: "POST", body: JSON.stringify(body) } });
    expect(calls.slice(1).map((c) => c.url)).toContain(aidlcRun(S, R).url);
  });
  it("a decision posts the gate's body to the run, keeps the answer as the run and refreshes every AI-DLC read", async () => {
    const after = { ...DETAIL, stage: "building" };
    answer = (url, init) => (init?.method === "POST" ? after : ROUTES[url]);
    await mount("en", () => ({ run: hooks.useAidlcRun(S, R), act: hooks.useAidlcActions(S) }));
    calls.length = 0;
    const a = out.act as ReturnType<typeof hooks.useAidlcActions>;
    await act(async () => { await a.decide(R, { gate: "parked", choice: "resume", reason: "" }); });
    expect(calls[0]).toMatchObject({ url: `${aidlcRun(S, R).url}/decisions`, init: { method: "POST", body: JSON.stringify({ gate: "parked", choice: "resume", reason: "" }) } });
    expect(calls.slice(1).map((c) => c.url)).toContain(aidlcRun(S, R).url);
    expect((out.act as ReturnType<typeof hooks.useAidlcActions>).problem).toBeNull();
  });
  it("a refusal is worded in the viewer's language with the server's English kept, and the run is read again", async () => {
    answer = (url, init) => (init?.method === "POST" ? new ApiError(409, "invalid_state", "The commit changed (now abcdef1). Read the new evidence, then decide.") : ROUTES[url]);
    await mount("id", () => ({ run: hooks.useAidlcRun(S, R), act: hooks.useAidlcActions(S) }));
    calls.length = 0;
    let ok: unknown = "unset";
    await act(async () => { ok = await (out.act as ReturnType<typeof hooks.useAidlcActions>).decide(R, { gate: "parked", choice: "close", reason: "No longer needed." }); });
    expect(ok).toBe(false);
    expect((out.act as ReturnType<typeof hooks.useAidlcActions>).problem).toEqual({ text: "Request berubah saat Anda memutuskan. Baca lagi, lalu putuskan.", original: "The commit changed (now abcdef1). Read the new evidence, then decide." });
    expect(calls.slice(1).map((c) => c.url)).toContain(aidlcRun(S, R).url);
  });
  it("a request posts to the space's runs and answers the new run", async () => {
    answer = (url, init) => (init?.method === "POST" ? DETAIL : ROUTES[url]);
    await mount("en", () => ({ act: hooks.useAidlcActions(S) }));
    let made: unknown;
    await act(async () => { made = await (out.act as ReturnType<typeof hooks.useAidlcActions>).submit({ title: "Add a farewell message", text: "Users get a farewell message with their name." }); });
    expect(calls.find((c) => c.init?.method === "POST")).toMatchObject({ url: `/api/spaces/${S}/aidlc/runs` });
    expect(made).toEqual(DETAIL);
  });
});

describe("how often a page asks again about the live app", () => {
  it("soon while a switch is on its way, often while a key is missing, else once a minute", () => {
    const off = { by: "ana", at: 1, reason: "x" };
    expect([hooks.liveEvery(off, null), hooks.liveEvery(null, { why: "off" }), hooks.liveEvery(null, { why: "key" }), hooks.liveEvery(null, { why: "failed" }), hooks.liveEvery(null, { why: null }), hooks.liveEvery(off, { why: "off" })])
      .toEqual([3_000, 3_000, 10_000, 60_000, 60_000, 60_000]);
  });
});
