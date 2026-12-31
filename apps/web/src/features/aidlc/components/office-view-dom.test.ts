// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { steps } from "@starterkit/shared/aidlc/run";
import { menuLoader } from "@starterkit/ui/ui/dropdown-menu";
import { getT } from "../i18n";
import { networkOfRun } from "../network";
import { monitorsOf, type Screens } from "../office-monitor";
import { officeOf } from "../office-model";
import type { Mood } from "../office-mood";
import { atCi, logOf } from "../office-story.test-util";
import OfficeEntry from "./office-entry";
import type { OfficeScreenState } from "./office-screen";
import OfficeView from "./office-view";
import { inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The scene, seen from the view: every one built, what it was handed, and whether it was given back. */
interface Built { mood: Mood; intro: boolean; got: Map<string, unknown[]>; disposed: boolean; land: () => void; pick: (who: string) => void; rest: () => void }
const at = vi.hoisted(() => ({ built: [] as Built[], due: false, flown: 0, ready: null as Promise<void> | null, reduced: false, home: undefined as unknown, runs: { runs: null as unknown, failed: false }, run: {} as unknown }));
vi.mock("../office/office-scene", () => ({
  createOffice: async (_: HTMLElement, o: { mood: Mood; intro?: boolean; onFollowEnd: () => void; onPick: (who: string) => void; onRest: () => void }) => {
    const one: Built = { mood: o.mood, intro: !!o.intro, got: new Map(), disposed: false, land: o.onFollowEnd, pick: o.onPick, rest: o.onRest }, take = (name: string) => (...a: unknown[]) => { one.got.set(name, a); return null; };
    at.built.push(one);
    return {
      ready: at.ready ?? Promise.resolve(), still: () => document.createElement("canvas"), dispose: () => { one.disposed = true; },
      pin: (el: unknown, to: string) => take(`pin ${to}`)(el), ...Object.fromEntries(["show", "follow", "aim", "tag", "quality", "dash", "pile", "screens", "letGo", "places", "fly", "tour", "pace", "settle", "replay", "mood"].map((k) => [k, take(k)])),
    };
  },
}));
vi.mock("../office-intro", async (real) => ({ ...(await real<object>()), introDue: () => at.due, introSeen: () => { at.due = false; at.flown++; } }));
vi.mock("@starterkit/ui/motion", async (real) => ({ ...(await real<object>()), usePrefersReducedMotion: () => at.reduced }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), useParams: () => ({}) }));
vi.mock("../use-aidlc-home", () => ({ useAidlcHomeData: () => ({ data: at.home }) }));
vi.mock("../use-aidlc", async (real) => ({ ...(await real<object>()), useAidlcLive: () => null }));
vi.mock("../office-run", () => ({ useOfficeRun: () => at.run, useOfficeRuns: () => at.runs }));

const LOG = { items: [] as unknown[], missing: false, failed: false, retry: () => {} };
const t = getT("en"), run = atCi(), log = logOf(run), net = networkOfRun(run), scene = officeOf(steps(run), net);
const screens: Screens = { desks: { builder: monitorsOf(t, "builder", { run, log, blocks: [] }) ?? [] }, rack: null };
const view = () => inApp(h(OfficeView, { scene, screens, narration: "The checks run.", said: { ci: "Running" } as never, run: "#7 Add a date filter", onClose: () => {} }));

const NOON = new Date(2026, 11, 31, 12).getTime(), clock = (h: number, m = 0) => act(async () => { vi.setSystemTime(new Date(2026, 11, 31, h, m)); document.dispatchEvent(new Event("visibilitychange")); });
/** The new scene has come up under the old picture, and that has faded. */
const faded = () => act(async () => { for (const name of ["transitionend", "webkitTransitionEnd"]) el("office-held")?.dispatchEvent(new Event(name, { bubbles: true })); });
let root: Root | null = null, asked: string[] = [], had: typeof HTMLCanvasElement.prototype.getContext;
const mount = () => { const el = document.createElement("div"); document.body.append(el); root = createRoot(el); };
const put = (node: ReturnType<typeof view>) => act(async () => { root!.render(node); });
/** So many seconds later: the scene's code is here, and every wait in between is over. */
const later = (seconds: number) => act(async () => { await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(seconds * 1000); });
const el = (slot: string) => document.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
/** The last puff of cloud is away. */
const part = () => act(async () => { const puff = el("office-loader")!.querySelector("i:last-of-type")!; for (const name of ["animationend", "webkitAnimationEnd"]) puff.dispatchEvent(new Event(name, { bubbles: true })); });
const close = async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; };
const mode = () => document.querySelector('[data-slot="office"]')?.getAttribute("data-mode");
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance", "Date"], now: NOON });
  Object.assign(at, { built: [], due: false, flown: 0, ready: null, reduced: false, home: undefined, runs: { runs: null, failed: false }, run: { data: null, words: null, log: LOG, project: "", pending: false, failed: false } });
  asked = []; had = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = ((kind: string) => { asked.push(kind); return {}; }) as never;
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});
afterEach(async () => { await close(); HTMLCanvasElement.prototype.getContext = had; vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("the office's graphics contexts: the browser keeps only so many before it drops the oldest", () => {
  it("opened and closed twenty times: asked once whether it can draw, and every scene built is given back", async () => {
    for (let i = 0; i < 20; i++) { mount(); await put(view()); await later(2.5); expect(mode()).toBe("scene"); await close(); }
    expect(asked.filter((k) => k.startsWith("webgl")).length).toBeLessThanOrEqual(1);
    expect(at.built).toHaveLength(20);
    expect(at.built.every((b) => b.disposed)).toBe(true);
  });

  it("the sidebar's office is built once: loading, the runs' names, then the run itself never build it again", async () => {
    const screen: OfficeScreenState = { host: document.createElement("div"), mode: "layer", open: () => {}, close: () => {} }, entry = () => inApp(h(OfficeEntry, { screen, project: null }));
    document.body.append(screen.host!);
    mount(); await put(entry()); await later(2.5);
    at.home = { needsAction: { items: [] }, tiles: { runningByStage: { building: 1 }, waitingOnPeople: 0 }, runs: { ended: 0, spentUsd: 0 } }; at.runs = { runs: [{ runId: "r1", spaceId: "s1", name: "#7 Add a date filter", title: "Add a date filter", tier: 5 }], failed: false };
    at.run = { ...(at.run as object), pending: true };
    await put(entry());
    const d = { run, source: "live", rules: { ci: 2, rework: 2, replan: 1 }, waitingFor: null };
    at.run = { data: d, words: { line: { text: "The checks run." } }, log: { ...LOG, items: log }, project: "Tasks app", pending: false, failed: false };
    await put(entry());
    expect(screen.host!.textContent).toContain("Add a date filter");
    expect(at.built).toHaveLength(1);
    expect(at.built[0]!.disposed).toBe(false);
  });
});

describe("night falls while the office is open: the scene is built again", () => {
  it("the new one gets everything the first one had: the run, the wall screen, the monitors, the bubble and both labels", async () => {
    mount(); await put(view()); await later(2.5);
    const had = [...at.built[0]!.got.keys()].sort();
    expect(had).toEqual(expect.arrayContaining(["dash", "follow", "pin folder", "pin tablet", "screens", "show"]));
    await clock(18, 15); await later(2.5);
    expect(at.built.map((b) => [b.mood, b.disposed])).toEqual([["day", true], ["night", false]]);
    expect(mode()).toBe("scene");
    const now = at.built[1]!.got;
    expect([...now.keys()].sort()).toEqual(expect.arrayContaining(had));
    expect(now.get("screens")).toEqual([screens]);
    for (const k of ["follow", "pin folder", "pin tablet"]) expect((now.get(k)![0] as HTMLElement).isConnected, k).toBe(true);
  });
  it("the last picture stands until the new one is up: no loader, no drone, and the bars stay", async () => {
    let up = () => {};
    mount(); await put(view()); await later(2.5); await part();
    at.ready = new Promise<void>((done) => { up = done; }); at.due = true;
    await clock(18, 15); await later(2.5);
    const words = el("office-title")!.textContent;
    expect([mode(), !!el("office-held")!.querySelector("canvas"), el("office-loader"), !!el("office-full"), !!el("office-camera")]).toEqual(["loading", true, null, true, true]);
    expect(words).not.toContain(t("office.loading"));
    await act(async () => up()); await later(0.1);
    expect([mode(), at.built[1]!.intro, el("office-held")!.className.includes("opacity-0"), el("office-loader")]).toEqual(["scene", false, true, null]);
    await faded(); expect(el("office-held")).toBeNull();
  });
  it("from morning to evening the light alone changes, by itself at the hour", async () => {
    vi.setSystemTime(new Date(2026, 11, 31, 9, 59, 50));
    mount(); await put(view()); await later(2.5);
    expect([at.built[0]!.mood, at.built[0]!.got.get("mood")]).toEqual(["morning", ["morning"]]);
    await later(10); expect(at.built[0]!.got.get("mood")).toEqual(["day"]);
    await clock(16); expect([at.built.length, at.built[0]!.disposed, at.built[0]!.got.get("mood")]).toEqual([1, false, ["evening"]]);
  });
});

describe("the loader (PRD 12.12.7a): nobody sees the office being built", () => {
  const lines = [0, 1, 2, 3].map((i) => t(`office.load.${i as 0 | 1 | 2 | 3}`));
  const said = () => lines.findIndex((x) => el("office-loader")!.textContent!.includes(x));
  it("the logo is drawn first, then the scene is built; it stands at least 1.7 seconds, saying where the team is", async () => {
    mount(); await put(view());
    expect(said()).toBe(0);
    expect(document.querySelector('[data-slot="office-still"]')).toBeNull();
    await later(1.1); expect(at.built).toHaveLength(0);
    await later(0.3); expect(at.built).toHaveLength(1);
    expect([said(), mode()]).toEqual([3, "loading"]);
    // What its screens say is on them before anyone sees them.
    expect(["dash", "screens"].map((k) => at.built[0]!.got.has(k))).toEqual([true, true]);
    await later(0.2); expect(mode()).toBe("loading");
    await later(0.5); expect(mode()).toBe("scene");
    expect(el("office-loader")!.dataset.leaving).toBe("true");
    await part(); expect(el("office-loader")).toBeNull();
  });
  it("a slow device: it says so after 8 seconds, and the way back comes out from under it", async () => {
    let ready = () => {};
    at.ready = new Promise((done) => { ready = done; });
    mount(); await put(view());
    const bar = () => el("office-title")!.parentElement!.className;
    await later(7.5); expect(said()).toBe(2);
    expect(el("office-loader")!.textContent).not.toContain(t("office.load.slow")); expect(bar()).toContain("z-10");
    await later(1); expect(el("office-loader")!.textContent).toContain(t("office.load.slow")); expect(bar()).toContain("z-30");
    ready(); await later(1);
    expect(mode()).toBe("scene");
  });
  it("with reduced motion there is none: the still picture is there at once", async () => {
    at.reduced = true;
    mount(); await put(view()); await later(2.5);
    expect([el("office-loader"), mode(), at.built.length]).toEqual([null, "still", 0]);
  });
});

describe("the drone's way in, once a session", () => {
  const esc = { current: null as (() => boolean) | null };
  const flying = () => inApp(h(OfficeView, { scene, screens, narration: "The checks run.", said: { builder: { recent: [{ text: "Running the tests", at: 1 }] } }, escRef: esc, onClose: () => {} }));
  const open = async () => { at.due = true; mount(); await put(flying()); await later(2.5); return at.built[0]!; };
  it("waits for the clouds, however late the scene is, then flies; no bubble over the tower until it has landed", async () => {
    const one = await open();
    expect([one.intro, one.got.has("fly"), at.flown, el("office-intro-skip")]).toEqual([true, false, 0, null]);
    expect(el("office-bubble")!.textContent).toBe("");
    await part();
    expect([one.got.has("fly"), at.flown, el("office-intro-skip")!.textContent]).toEqual([true, 1, t("office.intro.skip")]);
    await act(async () => one.land());
    expect(el("office-intro-skip")).toBeNull();
    expect(el("office-bubble")!.textContent).not.toBe("");
    // Opened again: straight to the office.
    await close(); mount(); await put(flying()); await later(2.5); await part();
    expect([at.built[1]!.intro, at.built[1]!.got.has("fly"), el("office-intro-skip")]).toEqual([false, false, null]);
  });
  it("Skip intro and Esc end it over the office; under the loader Esc still leaves", async () => {
    const one = await open();
    expect(esc.current!()).toBe(false);
    await part();
    let took = false;
    await act(async () => { took = esc.current!(); });
    expect(took).toBe(true);
    expect([one.got.get("aim"), el("office-intro-skip")]).toEqual([[{ kind: "auto" }], null]);
    await close(); const two = (at.built = [], await open()); await part();
    await act(async () => el("office-intro-skip")!.click());
    expect([two.got.get("aim"), el("office-intro-skip")]).toEqual([[{ kind: "auto" }], null]);
  });
  it("Replay intro flies it again though it was seen, once: nightfall after it goes straight to the office", async () => {
    mount(); await put(flying()); await later(2.5); await part();
    expect(at.built[0]!.intro).toBe(false);
    await act(async () => el("office-intro-again")!.click()); await later(2.5);
    expect([at.built[0]!.disposed, at.built[1]!.intro, el("office-intro-again")]).toEqual([true, true, null]);
    await part();
    expect([at.built[1]!.got.has("fly"), el("office-intro-skip")!.textContent]).toEqual([true, t("office.intro.skip")]);
    await act(async () => at.built[1]!.land());
    expect(el("office-intro-again")).not.toBeNull();
    await clock(19); await later(2.5);
    expect([at.built[2]!.mood, at.built[2]!.intro]).toEqual(["night", false]);
  });
});

/** Chooses `to` under `from` in the office's menu. */
const pickIn = async (from: string, to: string) => {
  await act(async () => { await menuLoader.load(); });
  const press = (x: Element | null | undefined, key: string) => act(async () => { (x as HTMLElement).focus(); x!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); await vi.advanceTimersByTimeAsync(50); });
  await press(el("office-more"), "Enter");
  await press([...document.querySelectorAll('[role="menuitem"]')].find((x) => x.textContent!.startsWith(from)), "ArrowRight");
  await press([...document.querySelectorAll('[role="menuitemradio"]')].find((x) => x.textContent === to), "Enter");
};
describe("the time of day in the menu", () => {
  afterEach(() => localStorage.clear());
  const pick = (to: string) => pickIn(t("office.mood"), to);
  it("the viewer's choice goes before the clock, is remembered, and Auto gives it back to the clock", async () => {
    mount(); await put(view()); await later(2.5); await part();
    await pick(t("office.mood.evening")); expect([at.built.length, at.built[0]!.got.get("mood")]).toEqual([1, ["evening"]]);
    await clock(20); expect(at.built.length).toBe(1);
    await close(); mount(); await put(view()); await later(2.5); await part();
    expect(at.built[1]!.mood).toBe("evening");
    await pick(t("office.mood.auto")); await later(2.5);
    expect([at.built.length, at.built[2]!.mood]).toEqual([3, "night"]);
  });
  it("there is nothing to light over the still picture", async () => {
    localStorage.setItem("aidlc.office.quality", "still");
    mount(); await put(view()); await later(2.5);
    await act(async () => { await menuLoader.load(); });
    await act(async () => { el("office-more")!.focus(); el("office-more")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await vi.advanceTimersByTimeAsync(50); });
    const items = [...document.querySelectorAll('[role="menuitem"]')].map((x) => x.textContent!);
    expect([items.some((x) => x.startsWith(t("office.quality"))), items.some((x) => x.startsWith(t("office.mood")))]).toEqual([true, false]);
  });
});

describe("Still, the lowest quality (PRD 12.12.7)", () => {
  afterEach(() => localStorage.clear());
  const pick = (to: string) => pickIn(t("office.quality"), to);
  it("no scene is built, it says why, and the menu leads back to one", async () => {
    localStorage.setItem("aidlc.office.quality", "still");
    mount(); await put(view()); await later(2.5);
    expect([mode(), at.built.length, el("office-loader"), el("office-note")!.textContent]).toEqual(["still", 0, null, t("office.stillChosen")]);
    await pick(t("office.quality.auto")); await later(2.5);
    expect([mode(), at.built.length]).toEqual(["scene", 1]);
    await pick(t("office.quality.still")); await later(0.1);
    expect([mode(), at.built[0]!.disposed, !!el("office-still")]).toEqual(["still", true, true]);
  });
});

describe("the other requests' papers on the round table (PRD 12.12.5)", () => {
  const picked: string[] = [];
  const runs = { at: 1, total: 3, next: () => {}, pick: (id: string) => { picked.push(id); }, auto: null, urgent: null, others: [{ runId: "r2", name: "#8 Sort the list" }, { runId: "r3", name: "#9 Add a cart" }] };
  it("the scene gets how many, a screen reader the same words, and a click lists them to choose from", async () => {
    mount(); await put(inApp(h(OfficeView, { scene, screens, narration: "", runs: runs as never, onClose: () => {} }))); await later(2.5);
    expect(at.built[0]!.got.get("pile")).toEqual([2]);
    expect(el("office-others-text")!.textContent).toBe(t("office.otherRuns", { n: 2 }));
    await act(async () => { await menuLoader.load(); });
    await act(async () => { at.built[0]!.pick("pile"); await vi.advanceTimersByTimeAsync(50); });
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(items.map((x) => x.textContent)).toEqual(["#8 Sort the list", "#9 Add a cart"]);
    await act(async () => { items[1]!.focus(); items[1]!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await vi.advanceTimersByTimeAsync(50); });
    expect(picked).toEqual(["r3"]);
  });
  it("the keyboard reaches them after the last person, and their label shows over them", async () => {
    mount(); await put(inApp(h(OfficeView, { scene, screens, narration: "", runs: runs as never, onClose: () => {} }))); await later(2.5);
    const papers = el("office-others-text")!, first = document.querySelector<HTMLElement>('[data-slot="office-roster"] [data-who]')!;
    // Between the last person and the first area.
    const area = document.querySelector<HTMLElement>('[data-who="area:table"]')!;
    await act(async () => { area.focus(); });
    await act(async () => { area.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
    expect(document.activeElement).toBe(papers);
    expect([el("office-hover")!.textContent, papers.tabIndex, first.tabIndex]).toEqual([t("office.otherRuns", { n: 2 }), 0, -1]);
    await act(async () => { papers.click(); await vi.advanceTimersByTimeAsync(50); });
    expect(document.querySelectorAll('[data-slot="office-others"] [role="menuitem"]').length).toBe(2);
  });
});

describe("the replay in the scene (PRD 12.12)", () => {
  it("it starts with the Owner coming in, goes on by itself, and can be paused, sped up, skipped and left", async () => {
    const went: string[] = [];
    const show = (at1: number, next = true) => put(inApp(h(OfficeView, { scene, screens, narration: "The checks run.", onClose: () => {}, replay: at1 ? { at: at1, total: 3, next: next ? () => { went.push("next"); } : null, leave: () => { went.push("leave"); } } : undefined })));
    mount(); await show(0); await later(2.5);
    const got = at.built[0]!.got;
    expect([got.get("tour"), got.get("pace"), got.has("replay")]).toEqual([[false], [1], false]);
    await show(1);
    expect([got.get("tour"), got.get("pace"), got.has("replay")]).toEqual([[true], [1], true]);
    await act(async () => el("office-replay-speed")!.click()); expect(got.get("pace")).toEqual([2]);
    // Built as the bar at the top right: tools are icons with a name, lines stand between the groups.
    const lines = () => el("office-replay")!.querySelectorAll(":scope > span.w-px").length, pause = () => el("office-replay-pause")!;
    expect([pause().getAttribute("aria-label"), pause().textContent, lines()]).toEqual(["Pause", "", 2]);
    await act(async () => el("office-replay-pause")!.click()); expect(got.get("pace")).toEqual([0]); expect(pause().getAttribute("aria-label")).toBe("Play");
    await act(async () => at.built[0]!.rest()); expect(went).toEqual(["next"]);
    await act(async () => el("office-replay-next")!.click()); expect([went.length, got.has("settle"), got.get("pace")]).toEqual([2, true, [2]]);
    await show(3, false);
    expect(el("office-replay-next")).toBeNull();
    await act(async () => at.built[0]!.rest());
    await act(async () => el("office-replay-leave")!.click()); expect(went).toEqual(["next", "next", "leave"]);
    await show(0); expect([got.get("tour"), got.get("pace")]).toEqual([[false], [1]]);
  });
});

describe("where the camera looks (PRD 12.12.6): it follows the work, or stays where the viewer put it", () => {
  const press = (slot: string) => act(async () => el(slot)!.click()), aim = () => at.built.at(-1)!.got.get("aim")?.[0];
  const pick = (w: string) => act(async () => at.built.at(-1)!.pick(w));
  const esc = { current: null as (() => boolean) | null };
  const shown = (extra: object = {}) => put(inApp(h(OfficeView, { scene, screens, narration: "The checks run.", onClose: () => {}, escRef: esc, ...extra })));
  it("one button goes over the whole office and back to the work", async () => {
    mount(); await shown(); await later(2.5);
    expect(el("office-camera")!.getAttribute("aria-label")).toBe("See the whole office");
    await press("office-camera"); expect([aim(), el("office-camera")!.getAttribute("aria-label")]).toEqual([{ kind: "wide" }, "Follow the work"]);
    await press("office-camera"); expect([aim(), el("office-camera")!.getAttribute("aria-label")]).toEqual([{ kind: "auto" }, "See the whole office"]);
  });
  it("a click on an area goes down there; its line and Esc go back to the whole office, and only the next Esc leaves", async () => {
    mount(); await shown(); await later(2.5);
    await pick("area:glass"); expect(aim()).toEqual({ kind: "area", at: "glass" }); expect(el("office-area")!.textContent).toBe("Glass roomBack to the whole office");
    let kept = true;
    await act(async () => { kept = esc.current!(); }); expect([kept, aim(), el("office-area")]).toEqual([true, { kind: "wide" }, null]);
    await act(async () => { kept = esc.current!(); }); expect(kept).toBe(false);
  });
  it("from a desk or the wall screen it goes back where it was; beside an open card a click only closes that", async () => {
    mount(); await shown(); await later(2.5);
    await pick("area:desks"); await pick("dash"); expect([aim(), el("office-area")]).toEqual([{ kind: "dash" }, null]);
    await act(async () => { esc.current!(); }); expect(aim()).toEqual({ kind: "area", at: "desks" });
    await press("office-camera"); await pick("builder"); expect(el("office-card")).not.toBeNull();
    await pick("area:table"); expect([el("office-card"), aim()]).toEqual([null, { kind: "auto" }]);
  });
  it("nightfall builds the scene again and keeps the choice; the keyboard reaches every area", async () => {
    mount(); await shown(); await later(2.5);
    await press("office-camera"); await clock(19); await later(2.5);
    expect([at.built.length, aim()]).toEqual([2, { kind: "wide" }]);
    const areas = [...document.querySelectorAll<HTMLElement>('[data-who^="area:"]')];
    expect(areas.map((a) => a.textContent)).toEqual(["Round table", "Agents' desks", "Glass room", "Game corner", "Table tennis and reading corner", "Pantry and lifts"].map((a) => `Look closer: ${a}`));
    await act(async () => { areas[3]!.focus(); }); expect(el("office-hover")!.textContent).toBe("Game corner");
    await act(async () => { areas[3]!.click(); }); expect(aim()).toEqual({ kind: "area", at: "lounge" });
  });
});
