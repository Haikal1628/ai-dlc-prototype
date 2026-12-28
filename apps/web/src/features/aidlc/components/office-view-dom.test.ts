// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { steps } from "@starterkit/shared/aidlc/run";
import { getT } from "../i18n";
import { networkOfRun } from "../network";
import { monitorsOf, type Screens } from "../office-monitor";
import { officeOf } from "../office-model";
import { atCi, logOf } from "../office-story.test-util";
import OfficeEntry from "./office-entry";
import type { OfficeScreenState } from "./office-screen";
import OfficeView from "./office-view";
import { inApp } from "./render.test-util";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The scene, seen from the view: every one built, what it was handed, and whether it was given back. */
interface Built { dark: boolean; got: Map<string, unknown[]>; disposed: boolean }
const at = vi.hoisted(() => ({ built: [] as { dark: boolean; got: Map<string, unknown[]>; disposed: boolean }[], theme: "light", home: undefined as unknown, running: undefined as unknown, run: {} as unknown }));
vi.mock("../office/office-scene", () => ({
  createOffice: (_: HTMLElement, o: { dark: boolean }) => {
    const one: Built = { dark: o.dark, got: new Map(), disposed: false }, take = (name: string) => (...a: unknown[]) => { one.got.set(name, a); return null; };
    at.built.push(one);
    return {
      ready: Promise.resolve(), dispose: () => { one.disposed = true; },
      pin: (el: unknown, to: string) => take(`pin ${to}`)(el), ...Object.fromEntries(["show", "follow", "aim", "tag", "quality", "dash", "screens", "letGo", "places"].map((k) => [k, take(k)])),
    };
  },
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: at.theme }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), useParams: () => ({}) }));
vi.mock("../use-aidlc-home", () => ({ useAidlcHomeData: () => ({ data: at.home }) }));
vi.mock("../use-aidlc", async (real) => ({ ...(await real<object>()), useAidlcLive: () => null, useAidlcWorkingNow: () => ({ data: at.running }) }));
vi.mock("../office-run", () => ({ useOfficeRun: () => at.run }));

const t = getT("en"), run = atCi(), log = logOf(run), net = networkOfRun(run), scene = officeOf(steps(run), net);
const screens: Screens = { desks: { builder: monitorsOf(t, "builder", { run, log, blocks: [] }) ?? [] }, rack: null };
const view = () => inApp(h(OfficeView, { scene, screens, narration: "The checks run.", said: { ci: "Running" } as never, run: "#7 Add a date filter", onClose: () => {} }));

let root: Root | null = null, asked: string[] = [], had: typeof HTMLCanvasElement.prototype.getContext;
const mount = () => { const el = document.createElement("div"); document.body.append(el); root = createRoot(el); };
const put = (node: ReturnType<typeof view>) => act(async () => { root!.render(node); });
const close = async () => { await act(async () => root?.unmount()); root = null; document.body.innerHTML = ""; };
const mode = () => document.querySelector('[data-slot="office"]')?.getAttribute("data-mode");
beforeEach(() => {
  Object.assign(at, { built: [], theme: "light", home: undefined, running: undefined, run: { data: null, words: null, log: [], project: "", pending: false, failed: false } });
  asked = []; had = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = ((kind: string) => { asked.push(kind); return {}; }) as never;
  vi.stubGlobal("fetch", () => new Promise(() => {}));
});
afterEach(async () => { await close(); HTMLCanvasElement.prototype.getContext = had; vi.unstubAllGlobals(); });

describe("the office's graphics contexts: the browser keeps only so many before it drops the oldest", () => {
  it("opened and closed twenty times: asked once whether it can draw, and every scene built is given back", async () => {
    for (let i = 0; i < 20; i++) { mount(); await put(view()); expect(mode()).toBe("scene"); await close(); }
    expect(asked.filter((k) => k.startsWith("webgl")).length).toBeLessThanOrEqual(1);
    expect(at.built).toHaveLength(20);
    expect(at.built.every((b) => b.disposed)).toBe(true);
  });

  it("the sidebar's office is built once: loading, the runs' names, then the run itself never build it again", async () => {
    const screen: OfficeScreenState = { host: document.createElement("div"), mode: "layer", open: () => {}, close: () => {} }, entry = () => inApp(h(OfficeEntry, { screen, project: null }));
    document.body.append(screen.host!);
    mount(); await put(entry());
    at.home = { needsAction: { items: [] }, tiles: { runningByStage: { building: 1 }, waitingOnPeople: 0 }, runs: { ended: 0, spentUsd: 0 } }; at.running = { items: [{ id: "r1", spaceId: "s1", projectId: "p1", updatedAt: "2026-12-28T00:00:00Z", risk: null, number: 7, title: "Add a date filter" }] };
    at.run = { ...(at.run as object), pending: true };
    await put(entry());
    const d = { run, source: "live", rules: { ci: 2, rework: 2, replan: 1 }, waitingFor: null };
    at.run = { data: d, words: { line: { text: "The checks run." } }, log, project: "Tasks app", pending: false, failed: false };
    await put(entry());
    expect(screen.host!.textContent).toContain("Add a date filter");
    expect(at.built).toHaveLength(1);
    expect(at.built[0]!.disposed).toBe(false);
  });
});

describe("another theme while the office is open: the scene is built again", () => {
  it("the new one gets everything the first one had: the run, the wall screen, the monitors, the bubble and both labels", async () => {
    mount(); await put(view());
    const had = [...at.built[0]!.got.keys()].sort();
    expect(had).toEqual(expect.arrayContaining(["dash", "follow", "pin folder", "pin tablet", "screens", "show"]));
    at.theme = "dark"; await put(view());
    expect(at.built.map((b) => [b.dark, b.disposed])).toEqual([[false, true], [true, false]]);
    expect(mode()).toBe("scene");
    const now = at.built[1]!.got;
    expect([...now.keys()].sort()).toEqual(expect.arrayContaining(had));
    expect(now.get("screens")).toEqual([screens]);
    for (const k of ["follow", "pin folder", "pin tablet"]) expect((now.get(k)![0] as HTMLElement).isConnected, k).toBe(true);
  });
});
