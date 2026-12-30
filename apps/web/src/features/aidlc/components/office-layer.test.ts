// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { limits, steps, type RunState } from "@starterkit/shared/aidlc/run";
import { ruledBy } from "@starterkit/shared/aidlc/org-policy";
import { menuLoader } from "@starterkit/ui/ui/dropdown-menu";
import { getT } from "../i18n";
import { restScene } from "../office-model";
import { atG1, atG3, building, live, logOf, merged } from "../office-story.test-util";
import { stood } from "../run-place";
import OfficeLayer from "./office-layer";
import type { OfficeScreenState } from "./office-screen";
import { inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@starterkit/ui/motion", async (real) => ({ ...(await real<object>()), usePrefersReducedMotion: () => true }));
vi.mock("next/navigation", () => ({ useParams: () => ({}) }));

/** The office around what the API says now: the worker, the other requests, and how the live version is doing (§12.12.8). */
const t = getT("en"), NOW = Date.now();
let root: Root | null = null, api: Record<string, unknown> = {};
beforeEach(() => {
  api = {};
  vi.stubGlobal("fetch", async (url: string) => {
    const hit = Object.entries(api).find(([k]) => String(url).includes(k));
    if (!hit) return new Promise(() => {}); // not asked for by the test: still loading
    return new Response(JSON.stringify(hit[1]), { status: 200, headers: { "content-type": "application/json" } });
  });
});
afterEach(async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const WORKER = "/api/aidlc/worker", RUN = "/aidlc/runs/r1";
async function open(run: RunState, o: { recorded?: boolean; own?: boolean } = {}) {
  const host = document.createElement("div"), el = document.createElement("div");
  document.body.append(host, el);
  const screen: OfficeScreenState = { host, mode: "layer", open: () => {}, close: () => {} }, policy = ruledBy({ ci: 2, rework: 2, replan: 1 }), log = logOf(run);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(OfficeLayer, {
    screen, ...(o.own ? { logState: "ready" as const } : { place: { space: "s1", id: "r1" } }), narration: "The Software Engineer builds it.", run: "#7 Add a date filter", title: "Add a date filter", onClose: () => {},
    from: { steps: steps(stood(run)), limits: limits(run, policy), net: { run, log, mine: false, recorded: !!o.recorded, policy, newest: true } },
  }))));
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const slot = (s: string) => host.querySelector(`[data-slot="${s}"]`);
  return { text: host.textContent!, said: slot("office-said")?.textContent ?? "", note: slot("office-note")?.textContent ?? "", title: slot("office-title")!.textContent!, who: (w: string) => host.querySelector(`#office-who-${w}`)!.textContent!, release: slot("office-release-text")?.textContent ?? null, lamp: slot("office-live") };
}
const queued = (r: RunState): RunState => ({ ...r, log: [...r.log, { actor: "Orchestrator", title: "Queued", text: "Waiting for its turn: the AI is stopped. It starts once the AI is turned on.", at: 9 }] });

describe("nobody works on the request", () => {
  it("the worker runs: the Software Engineer is at work", async () => {
    api[WORKER] = { on: true, at: null };
    const s = await open(building());
    expect([s.title.includes(t("office.word.build")), s.who("builder").startsWith("Working"), s.text.includes("The Software Engineer builds it.")]).toEqual([true, true, true]);
  });
  it("the worker is off: it says so in view, and nobody is said to work", async () => {
    api[WORKER] = { on: false, at: null };
    const s = await open(building());
    expect(s.title).toContain(t("office.word.waiting"));
    expect(s.note).toContain(t("now.offHelp"));
    expect(s.who("builder")).toMatch(/^Waiting/);
    expect(s.text).not.toContain("The Software Engineer builds it.");
  });
  it("queued: the request says behind what, and its agent is free", async () => {
    api[WORKER] = { on: true, at: null };
    const s = await open(queued(building()));
    expect(s.title).toContain("Queued");
    expect(s.who("builder")).toMatch(/^Waiting/);
    expect(s.text).toContain("the AI is stopped");
  });
  it("a person's turn and a recorded run stay as they are with the worker off", async () => {
    api[WORKER] = { on: false, at: null };
    const s = await open(atG1());
    expect([s.note.includes(t("now.offHelp")), s.who("owner").includes(t("office.turn"))]).toEqual([false, true]);
    await act(async () => root?.unmount()); document.body.innerHTML = "";
    expect((await open(building(), { recorded: true })).who("builder")).toBe("Stopped here");
  });
});

describe("what a screen reader and the still picture say too", () => {
  it("the release approval: whose turn it is, not that the change is going out", async () => {
    const s = await open(atG3());
    expect(s.text).toContain("turn: approve the release");
    expect(s.text).not.toContain(t("office.stage.merge"));
  });
  it("the last line said while the folder changed hands", async () => {
    const s = await open(building());
    expect(s.said).toMatch(new RegExp(`^${t("office.said")} · UI/UX Designer · .+`));
  });
});

describe("the replay of a whole request, as still pictures (reduced motion)", () => {
  const slot = (s: string) => document.querySelector<HTMLElement>(`[data-slot="${s}"]`), stage = () => slot("office-still")!.getAttribute("data-stage");
  const start = async () => {
    await act(async () => { await menuLoader.load(); });
    await act(async () => { slot("office-more")!.focus(); slot("office-more")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await new Promise((r) => setTimeout(r, 30)); });
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((x) => x.textContent === t("office.film.start"))!;
    await act(async () => { item.click(); await new Promise((r) => setTimeout(r, 30)); });
  };
  it("from its arrival to its end, a scene at a time, then back to now", async () => {
    const s = await open(merged(), { own: true });
    expect(stage()).toBe("done");
    await start();
    expect([stage(), slot("office-replay")!.textContent!.includes(t("office.stage.gather"))]).toEqual(["gather", true]);
    // Nothing of now in it, and nothing that moves to pause.
    expect([slot("office-need"), slot("office-replay-pause"), s.text.includes(t("office.stage.done"))]).toEqual([null, null, true]);
    const seen: string[] = [stage()!], names = [slot("office-replay")!.textContent!];
    while (slot("office-replay-next")) { await act(async () => slot("office-replay-next")!.click()); seen.push(stage()!); names.push(slot("office-replay")!.textContent!); }
    expect(seen).toEqual(["gather", "planning", "planning", "g1", "build", "build", "ci", "qa", "qa", "g2", "merge", "done"]);
    // A scene names the agent who works in it, also where the step's own sentence names another.
    const by = { 1: "System Analyst", 2: "Solution Architect", 4: "UI/UX Designer", 5: "Software Engineer", 7: "Security Engineer", 8: "QA Engineer" };
    expect(Object.entries(by).filter(([n, who]) => !names[+n]!.includes(who))).toEqual([]);
    expect(document.activeElement).toBe(slot("office-replay-leave"));
    await act(async () => slot("office-replay-leave")!.click());
    expect([slot("office-replay"), stage()]).toEqual([null, "done"]);
  });
  it("not offered while the request is under way, nor away from its own page", async () => {
    await open(building(), { own: true });
    expect(slot("office-more")).toBeNull();
    await act(async () => root?.unmount()); document.body.innerHTML = "";
    await open(merged());
    expect(slot("office-more")).toBeNull();
  });
});

describe("no request on screen", () => {
  it("whoever works on another project's request is at work, not on a break", async () => {
    api["/api/aidlc/requests"] = { items: [{ id: "r9", spaceId: "s9", projectId: "p9", projectName: "Shop", number: 9, title: "Add a cart", run: building() }], total: 1, page: 1, pageSize: 25 };
    const host = document.createElement("div"), el = document.createElement("div");
    document.body.append(host, el);
    root = createRoot(el);
    await act(async () => root!.render(inApp(h(OfficeLayer, { screen: { host, mode: "layer", open: () => {}, close: () => {} }, from: { scene: restScene() }, narration: "", onClose: () => {} }))));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(host.querySelector("#office-who-builder")!.textContent).toBe("Working on #9 Add a cart");
    expect(host.querySelector('[data-slot="office-still"] [data-who="builder"]')!.getAttribute("data-doing")).toBe("work");
  });
});

describe("the release lamp of a live request", () => {
  const check = { ok: true, at: NOW, since: NOW - 9e5, why: null, detail: null, restartedAt: null };
  it("nobody looked yet: green, the log's own word", async () => {
    const s = await open(live());
    expect([s.lamp?.getAttribute("class"), s.release]).toEqual(["fill-healthy-mark", "Release · Live"]);
  });
  it("not well: red; turned off by a person: dark; each in words", async () => {
    api[RUN] = { liveCheck: { ...check, ok: false, why: "taken" }, liveOff: null };
    const s = await open(live());
    expect([s.lamp?.getAttribute("class"), s.release]).toEqual(["fill-down-mark", `Release · ${t("liveNow.taken")}`]);
    await act(async () => root?.unmount()); document.body.innerHTML = "";
    api[RUN] = { liveCheck: { ...check, ok: false, why: "off" }, liveOff: { at: NOW, byName: "Rina", reason: "Maintenance" } };
    const off = await open(live());
    expect(off.lamp).toBeNull();
    expect(off.release).toContain("Rina turned the live app off");
  });
});
