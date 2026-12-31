// @vitest-environment happy-dom
import { DirectionalLight, Mesh, PlaneGeometry, Raycaster, Vector3, type MeshBasicMaterial, type Object3D, type PerspectiveCamera, type Scene } from "three";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { steps } from "@starterkit/shared/aidlc/run";
import { networkOfRun } from "../network";
import { viewShot } from "../office-area";
import { OVERVIEW, deskShot, type Shot } from "../office-camera";
import { INTRO_SECONDS } from "../office-intro";
import { DESKS, DESK_SCREENS, TOWER } from "../office-layout";
import { officeOf, restScene } from "../office-model";
import type { Quality } from "../office-nav";
import { atG1 } from "../office-story.test-util";
import { createOffice, type Office, type OfficeEvents } from "./office-scene";

/** What the scene asks of the graphics card, in order: the card itself is a stand-in, everything else is the real scene. */
const card = vi.hoisted(() => ({ calls: [] as string[], ratio: 0, compiled: [] as (() => void)[], scene: null as unknown, eye: null as unknown }));
vi.mock("three", async (real) => {
  const three = await real<typeof import("three")>();
  class WebGLRenderer {
    domElement = document.createElement("canvas"); shadowMap = {}; debug = {};
    constructor() { card.calls.push("made"); }
    setPixelRatio(n: number) { card.ratio = n; }
    setSize() {}
    render(s: unknown, eye: unknown) { card.scene = s; card.eye = eye; }
    compileAsync() { return new Promise<void>((done) => card.compiled.push(done)); }
    dispose() { card.calls.push("disposed"); }
    forceContextLoss() { card.calls.push("given back"); }
  }
  class PMREMGenerator { fromScene() { return { texture: new three.Texture(), dispose() {} }; } dispose() {} }
  return { ...three, WebGLRenderer, PMREMGenerator };
});

const pen: unknown = new Proxy(() => {}, { get: (_, k) => (k === "measureText" ? (s: string) => ({ width: s.length * 7 }) : k === Symbol.toPrimitive ? () => 0 : pen), apply: () => pen, set: () => true });
let had: typeof HTMLCanvasElement.prototype.getContext, office: Office | null = null;
// Each test builds the whole office (over a second alone), so a busy machine needs more than the usual five.
vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => {
  had = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = (() => pen) as never;
  Object.defineProperty(document, "fonts", { configurable: true, value: { load: async () => [], ready: Promise.resolve() } });
});
afterAll(() => { HTMLCanvasElement.prototype.getContext = had; });
beforeEach(() => { Object.assign(card, { calls: [], ratio: 0, compiled: [] }); });
afterEach(() => { office?.dispose(); office = null; document.body.innerHTML = ""; });
const open = async (o: { quality?: Quality; intro?: boolean } & OfficeEvents = {}) => { const host = document.createElement("div"); document.body.append(host); office = (await createOffice(host, { mood: "day", quality: "auto", ...o }))!; return { office, host }; };
const settled = async () => { for (const done of card.compiled.splice(0)) done(); await office!.ready; await Promise.resolve(); };

describe("the office gives its graphics context back when it closes", () => {
  it("at once, after everything on it is let go, and takes its canvas along", async () => {
    const { office: o, host } = await open();
    await settled();
    expect(host.querySelectorAll("canvas")).toHaveLength(1);
    o.dispose(); office = null;
    await new Promise((done) => setTimeout(done));
    expect(card.calls).toEqual(["made", "disposed", "given back"]);
    expect(host.querySelectorAll("canvas")).toHaveLength(0);
  });
  it("closed while still compiling: only once that is done", async () => {
    const { office: o } = await open();
    o.dispose(); office = null;
    expect(card.calls).toEqual(["made"]);
    for (const done of card.compiled.splice(0)) done();
    await o.ready; await new Promise((done) => setTimeout(done));
    expect(card.calls).toEqual(["made", "disposed", "given back"]);
  });
});

describe("the office is made a part at a time, so the loader over it keeps moving", () => {
  it("the page gets its turn between the parts", async () => {
    let turns = 0, on = true;
    const turn = () => { turns++; if (on) setTimeout(turn); };
    setTimeout(turn);
    await open({ intro: true }); on = false;
    expect(turns).toBeGreaterThanOrEqual(4);
  });
  it("closed before it is whole: the rest is never made, and what was made is given back", async () => {
    const host = document.createElement("div");
    let asked = 0;
    document.body.append(host);
    expect(await createOffice(host, { mood: "day", quality: "auto", closed: () => ++asked === 2 })).toBeNull();
    expect(card.calls).toEqual(["made", "disposed", "given back"]);
    expect([asked, host.querySelectorAll("canvas").length]).toEqual([2, 0]);
  });
});

describe("a shape is made once and worn by everything of its size", () => {
  it("no rounded box or sphere of the office was made twice", async () => {
    await open({ intro: true }); await settled();
    const made = new Map<string, Set<unknown>>();
    (card.scene as Scene).traverse((x) => {
      if (!(x instanceof Mesh) || !/^(RoundedBox|Sphere)Geometry$/.test(x.geometry.type)) return;
      const size = `${x.geometry.type} ${JSON.stringify(x.geometry.parameters)}`;
      made.set(size, (made.get(size) ?? new Set()).add(x.geometry));
    });
    expect(made.size).toBeGreaterThan(150);
    expect([...made].filter(([, g]) => g.size > 1).map(([size]) => size)).toEqual([]);
  });
});

describe("words to read are drawn sharp (§12.12.7a)", () => {
  it("whatever the quality, as many pixels as the page has or 1.25 of them, at a desk and at the wall screen too; Low has no shadows", async () => {
    vi.stubGlobal("devicePixelRatio", 2);
    const { office: o } = await open({ quality: "low" });
    await settled();
    const lit = () => { let sun = false; (card.scene as Scene).traverse((x) => { if (x instanceof DirectionalLight) sun = x.castShadow; }); return [card.ratio, sun]; };
    o.show(restScene());
    expect(lit()).toEqual([1.25, false]);
    for (const f of [{ kind: "desk", who: "builder" }, { kind: "dash" }] as const) { o.aim(f); expect(lit(), f.kind).toEqual([1.25, false]); }
    o.quality("high"); expect(lit()).toEqual([2, true]);
    o.quality("auto"); expect(lit()).toEqual([1.5, true]);
    vi.unstubAllGlobals();
  });
});

describe("what a desk's screens say can be read from its chair", () => {
  it("nothing on the desk stands in front of them", async () => {
    await open(); await settled();
    const scene = card.scene as Scene, screens: Mesh[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((x) => { if (x instanceof Mesh && x.geometry instanceof PlaneGeometry && x.geometry.parameters.width === 0.72) screens.push(x); });
    expect(screens).toHaveLength(Object.values(DESK_SCREENS).reduce((n, x) => n + x, 0));
    const deskOf = (m: Object3D) => (Object.keys(DESKS) as (keyof typeof DESKS)[]).find((w) => Math.hypot(m.parent!.position.x - DESKS[w].x, m.parent!.position.z - DESKS[w].z) < 0.01)!;
    for (const screen of screens) {
      const who = deskOf(screen), eye = new Vector3(...deskShot(who).pos);
      for (const u of [-0.35, -0.175, 0, 0.175, 0.35]) for (const v of [-0.17, 0, 0.17]) {
        const to = screen.localToWorld(new Vector3(u, v, 0)), [first] = new Raycaster(eye, to.sub(eye).normalize()).intersectObject(screen.parent!, true);
        expect(first?.object === screen, `${who}, at ${u} across and ${v} up`).toBe(true);
      }
    }
  });
});

describe("the drone's way in (§12.12.7a)", () => {
  let now = 0, due: FrameRequestCallback[] = [];
  beforeEach(() => { now = 0; due = []; vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1440); vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(900); vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => due.push(f)); vi.stubGlobal("cancelAnimationFrame", () => {}); vi.spyOn(performance, "now").mockImplementation(() => now); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += 0.05) { now += 50; for (const f of due.splice(0)) f(now); } };
  const eye = () => (card.eye as PerspectiveCamera).position.toArray();
  const over = () => eye().every((v, i) => Math.abs(v - OVERVIEW.pos[i]!) < 0.01);
  /** The mark on the column stands only while the tower goes on above our floor. */
  const signs = () => { let n = 0; (card.scene as Scene).traverse((x) => { if (x instanceof Mesh && Array.isArray(x.material) && (x.material as MeshBasicMaterial[])[0]!.color?.getHex() === 0xf37022) n++; }); return n; };

  it("stands over the whole tower until it is let go, then comes down to the office, which keeps nothing of the floors above", async () => {
    const landed = vi.fn(), { office: o } = await open({ intro: true, onFollowEnd: landed });
    await settled(); run(3);
    expect([signs(), eye()[1]! > TOWER.roof, landed.mock.calls.length]).toEqual([2, true, 0]);
    o.fly(); run(INTRO_SECONDS - 0.3);
    expect([signs(), landed.mock.calls.length]).toEqual([2, 0]);
    run(0.6);
    expect([signs(), over(), landed.mock.calls.length]).toEqual([0, true, 1]);
  });
  it("ends at once when it is skipped", async () => {
    const { office: o } = await open({ intro: true });
    await settled(); o.fly(); run(1);
    o.aim({ kind: "auto" }); run(0.1);
    expect([signs(), over()]).toEqual([0, true]);
  });
  it("without it, the floors above are never made", async () => {
    await open(); await settled(); run(0.2);
    expect([signs(), over()]).toEqual([0, true]);
  });

  it("stays where the viewer put it, whatever happens on the request, and goes back there from a desk", async () => {
    const at = (s: Shot) => eye().every((v, i) => Math.abs(v - s.pos[i]!) < 0.01), { office: o } = await open();
    const turn = officeOf(steps(atG1()), networkOfRun(atG1()));
    await settled(); o.show(turn, { run: "a" }); run(3);
    expect(over(), "down at the table by itself").toBe(false);
    o.aim({ kind: "wide" }); run(2); expect(over()).toBe(true);
    o.show({ ...turn, stage: "planning", chair: null }, { run: "a" }); run(3); expect(over()).toBe(true);
    o.aim({ kind: "area", at: "glass" }); run(2); expect(at(viewShot("glass"))).toBe(true);
    o.show(turn, { run: "b" }); run(3); expect(at(viewShot("glass"))).toBe(true);
    o.aim({ kind: "auto" }); run(2); expect(at(viewShot("glass")) || over()).toBe(false);
  });
  it("from above, a click on the floor names its area; from down in one it names nothing", async () => {
    const onPick = vi.fn(), onHover = vi.fn(), { office: o, host } = await open({ onPick, onHover });
    await settled(); run(0.2);
    const canvas = host.querySelector("canvas")!;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 900 }) as DOMRect;
    /** The pointer over a point of the floor. */
    const point = (type: string, x: number, z: number) => {
      const eyeNow = card.eye as PerspectiveCamera; eyeNow.aspect = 1.6; eyeNow.updateProjectionMatrix(); eyeNow.updateMatrixWorld();
      const p = new Vector3(x, 0.4, z).project(eyeNow);
      canvas.dispatchEvent(Object.assign(new Event(type), { clientX: ((p.x + 1) / 2) * 1440, clientY: ((1 - p.y) / 2) * 900, button: 0 }));
    };
    point("pointermove", 11, 2); expect([onHover.mock.lastCall, canvas.style.cursor]).toEqual([["area:break"], "zoom-in"]);
    point("click", 11, 2); expect(onPick.mock.lastCall).toEqual(["area:break"]);
    o.aim({ kind: "area", at: "break" }); run(2);
    point("click", 11, 3.4); expect(onPick.mock.lastCall).toEqual([null]);
  });
});
