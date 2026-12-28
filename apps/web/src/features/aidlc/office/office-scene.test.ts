// @vitest-environment happy-dom
import { Mesh, PlaneGeometry, Raycaster, Vector3, type Object3D, type Scene } from "three";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deskShot } from "../office-camera";
import { DESKS, DESK_SCREENS } from "../office-layout";
import type { Quality } from "../office-nav";
import { createOffice, type Office, type OfficeEvents } from "./office-scene";

/** What the scene asks of the graphics card, in order: the card itself is a stand-in, everything else is the real scene. */
const card = vi.hoisted(() => ({ calls: [] as string[], ratio: 0, compiled: [] as (() => void)[], scene: null as unknown }));
vi.mock("three", async (real) => {
  const three = await real<typeof import("three")>();
  class WebGLRenderer {
    domElement = document.createElement("canvas"); shadowMap = {}; debug = {};
    constructor() { card.calls.push("made"); }
    setPixelRatio(n: number) { card.ratio = n; }
    setSize() {}
    render(s: unknown) { card.scene = s; }
    compileAsync() { return new Promise<void>((done) => card.compiled.push(done)); }
    dispose() { card.calls.push("disposed"); }
    forceContextLoss() { card.calls.push("given back"); }
  }
  class PMREMGenerator { fromScene() { return { texture: new three.Texture() }; } dispose() {} }
  return { ...three, WebGLRenderer, PMREMGenerator };
});

const pen: unknown = new Proxy(() => {}, { get: (_, k) => (k === "measureText" ? (s: string) => ({ width: s.length * 7 }) : k === Symbol.toPrimitive ? () => 0 : pen), apply: () => pen, set: () => true });
let had: typeof HTMLCanvasElement.prototype.getContext, office: Office | null = null;
beforeAll(() => {
  had = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = (() => pen) as never;
  Object.defineProperty(document, "fonts", { configurable: true, value: { load: async () => [], ready: Promise.resolve() } });
});
afterAll(() => { HTMLCanvasElement.prototype.getContext = had; });
beforeEach(() => { Object.assign(card, { calls: [], ratio: 0, compiled: [] }); });
afterEach(() => { office?.dispose(); office = null; document.body.innerHTML = ""; });
const open = (o: { quality?: Quality } & OfficeEvents = {}) => { const host = document.createElement("div"); document.body.append(host); office = createOffice(host, { dark: false, quality: "auto", ...o }); return { office, host }; };
const settled = async () => { for (const done of card.compiled.splice(0)) done(); await office!.ready; await Promise.resolve(); };

describe("the office gives its graphics context back when it closes", () => {
  it("at once, after everything on it is let go, and takes its canvas along", async () => {
    const { office: o, host } = open();
    await settled();
    expect(host.querySelectorAll("canvas")).toHaveLength(1);
    o.dispose(); office = null;
    await new Promise((done) => setTimeout(done));
    expect(card.calls).toEqual(["made", "disposed", "given back"]);
    expect(host.querySelectorAll("canvas")).toHaveLength(0);
  });
  it("closed while still compiling: only once that is done", async () => {
    const { office: o } = open();
    o.dispose(); office = null;
    expect(card.calls).toEqual(["made"]);
    for (const done of card.compiled.splice(0)) done();
    await o.ready; await new Promise((done) => setTimeout(done));
    expect(card.calls).toEqual(["made", "disposed", "given back"]);
  });
});

describe("words to read are drawn sharp (§12.12.7a)", () => {
  it("at a desk and at the wall screen, never fewer pixels than the page has, whatever the quality; back in the room, as chosen", async () => {
    const { office: o } = open({ quality: "low" });
    await settled();
    const room = card.ratio;
    expect(room).toBeLessThan(1);
    for (const f of [{ kind: "desk", who: "builder" }, { kind: "dash" }] as const) {
      o.aim(f); expect(card.ratio, f.kind).toBeGreaterThanOrEqual(1);
      o.aim({ kind: "auto" }); expect(card.ratio).toBe(room);
    }
  });
});

describe("what a desk's screens say can be read from its chair", () => {
  it("nothing on the desk stands in front of them", async () => {
    open(); await settled();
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
