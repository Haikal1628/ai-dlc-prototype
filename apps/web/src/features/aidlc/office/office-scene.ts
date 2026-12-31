import * as THREE from "three";
import { DUR, EASE } from "@starterkit/ui/motion";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { PLACES, type PlaceState } from "../office-idle";
import { DESKS, GUARD, LIFTS, LOBBY, PILE, deskSeat, type Corner } from "../office-layout";
import { GREET, greeting, guardAt, spillAt } from "../office-lobby";
import { areaAt, areaMiddle, viewShot, type Area } from "../office-area";
import { DASH, HEAD_CLEAR, OVERVIEW, autoShot, blend, boxOver, clearOf, dashShot, deskShot, easeOf, followShot, paperShot, type Label, type Shot } from "../office-camera";
import type { Dash } from "../office-dash";
import { autoDraw, drawOf, type Quality } from "../office-nav";
import { buildDash } from "./dash";
import { buildPile } from "./pile";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "../office-model";
import { INTRO_SECONDS, cutAt, introAt, introShot, introStart } from "../office-intro";
import type { Screens } from "../office-monitor";
import type { Mood } from "../office-mood";
import type { FolderTag, Story } from "../office-story";
import type { Pt } from "../office-walk";
import { buildCarried } from "./carried";
import { buildCooler } from "./cooler";
import { createCrew, type Say } from "./crew";
import { isNight, makeLight } from "./light";
import { buildOutside, type Kit } from "./outside";
import { makeGuard, pose, prepareRigs } from "./rig";
import { buildRings, type Drop } from "./rings";
import { TABLET, buildRoom } from "./room";
import { makeShapes } from "./shapes";
import { STILL, buildSky, type Sky } from "./sky";
import { buildTowerTop, type TowerTop } from "./tower-top";

/**
 * The 3D office's scene (PRD §12.12, the approved v2 mockup `.superpowers/scratch/review/kantor-3d-v2/office3d.js`). The
 * office/ folder is the only place that imports three.js (architecture.test.ts LAZY_LIBS), reached only through import()
 * from OfficeView. It draws what `show(scene)` says and nothing of its own (§12.12.8): who sits where, who works, whose
 * turn it is at the table, the checks' lamp. When a scene moves someone, they get up and walk there, and the log's
 * hand-overs are carried from one to the other (crew.ts, carried.ts); people come in and out by the lift, which opens for
 * them. The people breathe, blink and type while the canvas is in view; the loop stops while it is off screen or the tab is
 * hidden. Reduced motion never reaches here (OfficeView shows the still).
 */
export interface Shown {
  /** Whoever says the bubble's line: they talk, the others at the table turn to them. */
  speaker?: OfficeWho | null;
  /** Whose scene it is. Another run's people are at their places at once: only what happens on the run on screen makes anyone
   * walk (§12.12.8). */
  run?: string;
  /** What moved, from the run's log (office-story.ts); null while there is no log: then nobody hands anything over. */
  story?: Story | null;
  /** The label at the folder, as its stamp or the orange band. */
  tag?: FolderTag | null;
}
export interface Office {
  /** Settled once the first picture is drawn: until then the canvas is empty and the view shows its loader. */
  ready: Promise<void>;
  show(scene: OfficeScene, o?: Shown): void;
  /** Keep this element (the HTML bubble) over the head, the checks' rack or the release lamp its `data-who` names. */
  follow(el: HTMLElement | null): void;
  /** Keep this element over the folder (its label), or over the tablet on the round table (what lies open there). */
  pin(el: HTMLElement | null, to: "folder" | "tablet"): void;
  /** Point the camera (§12.12.6): the scene's own shot, a desk's POV, or following the Owner in (the arrival cinematic). */
  aim(focus: Focus): void;
  /** Let the drone go (made with `intro`): until then the picture stands at its start, the whole tower. */
  fly(): void;
  /** "Replay arrival": the Owner walks in from the lift to their chair again, the camera behind them. */
  replay(): void;
  /** The whole request is replayed (§12.12.9): the camera stays with its paper, and `onRest` says when a scene is over. */
  tour(on: boolean): void;
  /** How fast the office's own time goes: 0 stands still, 1 as it happens. The camera's does not change. */
  pace(n: number): void;
  /** What is still being played is over at once: everyone at their place, the folder where it goes. */
  settle(): void;
  /** Keep this element (the hover name) over someone's head, their desk when they are out, or the wall screen. */
  tag(el: HTMLElement | null, who: Pickable | null): void;
  /** How sharp it is drawn (the menu's Quality). */
  quality(q: Quality): void;
  /** The light goes over to another time of day; night is built, so to or from it takes a new office. */
  mood(m: Mood): void;
  /** The picture on screen now, to leave standing while a new office is made; null before the first. */
  still(): HTMLCanvasElement | null;
  /** Which corners an idle agent could be sent to now (§12.12.7a "Send to"); null: they have work. */
  places(who: Agent): Record<Corner, PlaceState> | null;
  /** Send them there, or back to their desk (null). False: not now. */
  send(who: Agent, to: Corner | null): boolean;
  /** Put whoever is being dragged back where they were; false: nobody is. */
  letGo(): boolean;
  /** Draw today's summary on the wall screen (office-dash.ts). */
  dash(d: Dash): void;
  /** How many other requests there are: their papers on the round table. */
  pile(n: number): void;
  /** Put this on the desks' screens and the checks' console (office-monitor.ts). */
  screens(m: Screens): void;
  dispose(): void;
}
/** `auto`: the top view, or the table while people gather there; `desk`: that desk's POV; `follow`: behind the Owner walking in;
 * `dash`: in front of the wall screen; `wide` and `area`: where the viewer put it, whatever happens on the request. */
export type Focus = { kind: "auto" } | { kind: "wide" } | { kind: "area"; at: Area } | { kind: "desk"; who: Agent } | { kind: "follow" } | { kind: "dash" };
/** Where the camera rests, and goes back to from a desk, the wall screen or the Owner's way in. */
type Rest = Extract<Focus, { kind: "auto" | "wide" | "area" }>;
const rests = (f: { kind: string }): f is Rest => f.kind === "auto" || f.kind === "wide" || f.kind === "area";
/** What a pointer can rest on: someone, their desk (by whose it is), the wall screen, or from the top view an area of the floor. */
export type Pickable = OfficeWho | "dash" | "pile" | `area:${Area}`;
/** Someone, not a thing in the room. */
export const isWho = (w: Pickable | null): w is OfficeWho => w !== null && w !== "dash" && w !== "pile" && !w.startsWith("area:");
export interface OfficeEvents {
  /** The pointer is over someone or a desk (null: over nothing). */
  onHover?(who: Pickable | null): void;
  /** Someone or a desk was clicked (null: empty space). A click on the Owner walking in starts the cinematic instead (§12.12.6). */
  onPick?(who: Pickable | null): void;
  /** The arrival cinematic started (a click on the Owner walking in, or replay()): the view offers "Skip". */
  onFollowStart?(): void;
  /** Someone says a line of the log while handing over the folder, or the checks say how they ended; null once it is done. */
  onSay?(s: Say | null): void;
  /** An idle agent goes to a corner or for a stroll (null: back to their desk). */
  onAway?(who: Agent, place: Corner | "stroll" | null): void;
  /** Someone with work was dragged: they stay where they are. */
  onBusy?(who: Agent): void;
  /** Whether agents can be dragged now (not in the full view). */
  mayDrag?(): boolean;
  /** On a tour: everything new in the scene shown last has been played, and has stood for a moment. */
  onRest?(): void;
  /** The cinematic ended (the Owner sat down, or the drone landed): the view goes back to its own shot. */
  onFollowEnd?(): void;
}

type Agent = keyof typeof DESKS;
/** How far a press moves before it is a drag and no longer a click (§12.12.7a). */
const DRAG_PX = 6;
/** On a tour, in seconds of the office's time: how long a scene stands once it is played, and the longest one may take. */
const STANDS = 3, LONGEST = 60;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** The release lamp beside the wall dashboard, and the checks' lamp on the rack: a line of theirs sits over it. */
const LAMPS: Record<"release" | "rack", [number, number, number]> = { release: [-2.45, 3.5, -4.88], rack: [-0.4, 2.3, -3.95] };

/**
 * Makes the office in `host`, a part at a time with the page's turn in between, so what stands over it meanwhile keeps moving.
 * `closed` is asked at each turn: once it says so, what was made goes back and there is no office.
 */
export async function createOffice(host: HTMLElement, o: { mood: Mood; quality: Quality; /** Start with the drone over the tower (§12.12.7a). */ intro?: boolean; closed?: () => boolean } & OfficeEvents): Promise<Office | null> {
  const dark = isNight(o.mood);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  let level = o.quality, drawn = drawOf(level, window.devicePixelRatio || 1);
  renderer.setPixelRatio(drawn.ratio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  // Not PCFSoft: three replaces it with this one at the first draw, which throws away every shader compiled before.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Reading back each shader's log stalls the page; only development asks for it.
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const s = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  // The mockup's top view, slightly tilted (§12.12.7 "Pandangan atas"); aim() moves it (office-camera.ts).
  const cam = new THREE.PerspectiveCamera(OVERVIEW.fov, 36 / 21.5, 0.1, 2500);
  const put = (sh: Shot) => {
    cam.position.set(...sh.pos); cam.lookAt(...sh.look);
    // The city needs depth precision from far away, a desk a near plane at arm's length.
    const near = Math.hypot(sh.pos[0] - sh.look[0], sh.pos[1] - sh.look[1], sh.pos[2] - sh.look[2]) > 20 ? 2 : 0.1;
    if (cam.fov !== sh.fov || cam.near !== near) { cam.fov = sh.fov; cam.near = near; cam.updateProjectionMatrix(); }
  };
  put(OVERVIEW);
  cam.layers.enable(STILL);

  // Their colours, how bright they are and where the sun stands: light.ts, by the time of day.
  const soft = new THREE.HemisphereLight(), key = new THREE.DirectionalLight();
  key.target.position.set(4.75, 0, 0);
  key.castShadow = drawn.shadowEvery > 0;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 4;
  key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -19, right: 19, top: 16, bottom: -16, near: 1, far: 60 });
  // Its own mask, so it leaves out what the still shadow holds.
  key.shadow.camera.layers.enable(5);
  s.add(soft, key, key.target);

  const shapes = makeShapes();
  const kit: Kit = {
    ...shapes, s, dark,
    M: (c, x = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, ...x }),
    E: (c, i = 2) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i }),
    rb: (w, h, d, r = 0.05) => shapes.box(w, h, d, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)),
    put: (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    },
    G: (x = 0, y = 0, z = 0, ry = 0, p = s) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; },
  };
  let sky: Sky | null = null;
  /** Gives back everything in the scene and the graphics card's context; `kept` are materials that may be on nothing just now. */
  const free = (kept: Iterable<THREE.Material> = []) => {
    const textures = new Set<THREE.Texture>(), materials = new Set<THREE.Material>(kept);
    s.traverse((x) => {
      if (!(x instanceof THREE.Mesh)) return;
      x.geometry.dispose();
      if (x instanceof THREE.InstancedMesh) x.dispose();
      for (const m of Array.isArray(x.material) ? x.material : [x.material]) materials.add(m);
    });
    for (const m of materials) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v);
      m.dispose();
    }
    for (const t of textures) t.dispose();
    s.environment?.dispose();
    for (const l of [key, sky?.shade]) l?.shadow.dispose();
    pmrem.dispose();
    renderer.dispose();
    // Given back at once, not when the browser gets to it: it keeps only so many of them.
    renderer.forceContextLoss();
  };
  /** The page's turn; true when nobody waits for the office any more, and then nothing of it is left. */
  const left = async (kept?: Iterable<THREE.Material>) => {
    await new Promise((turn) => setTimeout(turn));
    if (!o.closed?.()) return false;
    renderer.domElement.remove();
    free(kept);
    return true;
  };

  // The room's reflections. An empty room first: preparing its shaders is the longest single wait of the first opening (about
  // 350 ms, 29 Dec 2026), so it is taken in two turns and the loader draws in between.
  pmrem.fromScene(new THREE.Scene(), 0).dispose();
  if (await left()) return null;
  s.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  if (await left()) return null;
  sky = buildSky(kit);
  const { shade } = sky;
  shade.castShadow = key.castShadow;
  if (await left()) return null;
  const outside = buildOutside(kit, o.intro);
  if (await left()) return null;
  let top: TowerTop | null = null;
  if (o.intro) { renderer.localClippingEnabled = true; top = buildTowerTop(kit, outside.skins); }
  if (await left()) return null;
  const room = buildRoom(kit);
  if (await left(room.materials)) return null;
  const lamps: THREE.PointLight[] = [];
  s.traverse((x) => { if (x instanceof THREE.PointLight && x.userData.lamp) lamps.push(x); });
  const light = makeLight({ s, renderer, soft, key, sky, lamps }, o.mood);
  const wall = buildDash(kit), pile = buildPile(kit);
  const liveMat = kit.E(0x3a3d46, 0);
  kit.put(s, kit.rb(0.34, 0.34, 0.06, 0.03), kit.M(0x2a2c34, { roughness: 0.4 }), -2.45, 3.3, -4.945);
  kit.put(s, kit.sphere(0.1, 16, 12), liveMat, -2.45, 3.3, -4.88);

  // Everybody ahead, one to a turn: together they take most of a second.
  if (await prepareRigs(shapes, () => left(room.materials))) return null;

  // The guard by the lifts: not an agent, no card (§12.12.7a).
  const guard = makeGuard(kit);
  guard.g.rotation.y = GUARD.ry;
  const cooler = buildCooler(kit);
  const carried = buildCarried(kit);
  const crew = createCrew(kit, { desk: room.deskChair, table: room.tableChair }, carried, {
    // The one everybody waits for has sat down: the camera goes there.
    arrive: () => { if (focus.kind === "auto") aimAt(target()); },
    enter: (g) => greet(g),
    say: (x) => o.onSay?.(x),
    film: (w, on) => room.film(w, on),
    away: (w, place) => o.onAway?.(w, place),
  });
  const people = crew.people;
  if (await left(room.materials)) return null;

  let scene: OfficeScene | null = null, shownRun = "", bubble: HTMLElement | null = null, folderEl: HTMLElement | null = null, tabletEl: HTMLElement | null = null;
  // A lift opens while someone steps out of it or comes near it, and closes behind them (DUR.tween).
  const open = [0, 0];
  const doors = (i: 0 | 1, near: boolean, dt: number) => {
    const u = open[i] = Math.max(0, Math.min(1, open[i]! + (near ? dt : -dt) / DUR.tween));
    room.lift(i, u * u * (3 - 2 * u), near);
  };
  const atLift = (i: 0 | 1, p: Pt) => Math.hypot(p.x - LIFTS[i], p.z - LOBBY.doors) < 1.2;
  const lift = (dt: number) => {
    let near = false;
    for (const b of people.values()) {
      const wk = b.walk;
      if (wk && !(wk.wait > 0 && (b.spot || wk.wait > DUR.tween)) && atLift(0, b.rig.g.position)) near = true;
    }
    doors(0, near, dt);
    for (const b of people.values()) if (b.riding) {
      b.rig.g.rotation.y += wrap(Math.PI - b.rig.g.rotation.y) * Math.min(1, dt * 10);
      if (open[0] === 0) { b.riding = false; b.rig.g.visible = false; }
    }
  };
  // Someone tipped the dispenser over: the water, the cleaner by the east lift, the floor dry again.
  let spilt: number | null = null, came = false;
  const spill = (t: number, dt: number) => {
    const since = spilt === null ? -1 : t - spilt, f = spillAt(since), c = f?.cleaner ?? null;
    if (spilt !== null && !f) { spilt = null; came = false; }
    cooler.show(f, since, t);
    if (c?.act === "walk" && !came) { came = true; greet(cooler.cleaner); }
    doors(1, !!c && c.act !== "ride" && atLift(1, c), dt);
  };
  // The guard: a few steps now and then, and a nod to whoever steps out of a lift.
  let guest: { g: THREE.Object3D; t0: number } | null = null, round = 0;
  const greet = (g: THREE.Object3D) => { guest = { g, t0: clock }; };
  const guardTick = (t: number, dt: number) => {
    if (guest && t - guest.t0 >= GREET) guest = null;
    // The round stops while they greet, wherever they are on it.
    if (!guest) round += dt;
    const at = guardAt(round), hello = greeting(guest ? t - guest.t0 : -1), walking = at.walking && !guest;
    let ry = at.ry;
    if (guest) ry += wrap(Math.atan2(at.x - guest.g.position.x, at.z - guest.g.position.z) - ry) * hello.turn;
    guard.g.position.set(at.x, 0, at.z);
    guard.g.rotation.y += wrap(ry - guard.g.rotation.y) * Math.min(1, dt * 10);
    const J = pose(walking ? "walk" : "stand", walking ? t * 0.75 : t, 3.3);
    if (!walking) {
      J.pitch = hello.nod; J.roll = 0.025 * Math.sin(t * 0.8);
      if (hello.talk) J.mouth = 0.3 * Math.abs(Math.sin(t * 9));
      // Hands behind the back.
      for (const sd of [-1, 1] as const) { J.el[sd] = [sd * 0.33, 1.26, 0.1]; J.wr[sd] = [sd * 0.12, 1.02, 0.2]; }
    }
    guard.apply(J);
  };
  // The bubble rides over whoever says it, the folder's label over the folder.
  const head = new THREE.Vector3(), placed = new Map<HTMLElement, Label>();
  /** Put `el` over the point `head` holds (its lower edge there), clear of the ones placed before it, or hide it. */
  const over = (el: HTMLElement, seen: boolean) => {
    placed.delete(el);
    if (seen) head.project(cam);
    // Down in one area the rest of the room is out of the picture: nothing of it is pushed back in at the edge.
    const out = focus.kind === "area" && (Math.abs(head.x) > 1 || Math.abs(head.y) > 1);
    const w = host.clientWidth, h = host.clientHeight, box = { w: el.offsetWidth, h: el.offsetHeight };
    const at = seen && !out && boxOver({ x: ((head.x + 1) / 2) * w, y: ((1 - head.y) / 2) * h, behind: head.z > 1 }, box, { w, h });
    el.style.visibility = at ? "visible" : "hidden";
    if (!at) return;
    const to = clearOf({ ...at, ...box }, [...placed.values()], h);
    if (el.childElementCount) placed.set(el, to);
    el.style.transform = `translate(${to.x}px, ${to.y}px)`;
  };
  const anchor = () => {
    placed.clear();
    if (bubble) {
      const who = bubble.dataset.who ?? "", lampAt = LAMPS[who as keyof typeof LAMPS], b = people.get(who as OfficeWho);
      if (lampAt) head.set(...lampAt);
      else if (b) { b.rig.head.getWorldPosition(head); head.y += 0.45; }
      over(bubble, !!lampAt || (!!b && b.rig.g.visible && !b.walk));
    }
    if (folderEl) over(folderEl, !!carried.above(head));
    if (tabletEl) { head.set(TABLET.x, 1.02, TABLET.z); over(tabletEl, true); }
  };

  // The camera (§12.12.6): a move between two shots over DUR.flash on EASE.standard, or, while following the Owner in,
  // a soft chase of the shot behind them. `focus` is what the view asked for; `auto` follows the scene (table on a turn).
  const ease = easeOf(EASE.standard);
  let focus: Focus | { kind: "intro" } = { kind: o.intro ? "intro" : "auto" }, home: Rest = { kind: "auto" }, shot: Shot = OVERVIEW, move: { from: Shot; to: Shot; t0: number } | null = null, clock = 0;
  /** The camera's own time goes on while the office stands still. */
  let real = 0, pace = 1;
  /** On a tour: when the scene was shown and since when nothing is left to play; null once that was said. */
  let touring = false, shownAt = 0, restAt: number | null = null, said: OfficeWho | null = null, told: Story | null = null;
  // Down to the table once someone sits there, to the lit chair once its person does: never to wait on an empty one.
  const seated = () => ({
    chair: scene?.chair && crew.seated(scene.chair) ? scene.chair : null, shelved: scene?.shelved,
    gathered: !!scene && scene.table !== "dim" && OFFICE_WHO.some((w) => crew.seated(w)),
  });
  /** From a desk or at the wall screen the picture is words to read: Auto takes no pixels away there. */
  const reading = () => focus.kind === "desk" || focus.kind === "dash";
  const target = (): Shot => focus.kind === "desk" ? deskShot(focus.who) : focus.kind === "dash" ? dashShot()
    : focus.kind === "wide" ? viewShot("wide") : focus.kind === "area" ? viewShot(focus.at) : autoShot(seated());
  const aimAt = (to: Shot) => {
    if (JSON.stringify(move ? move.to : shot) === JSON.stringify(to)) return;
    move = { from: shot, to, t0: real };
  };
  // The drone's way in: by the time of the frames drawn, so a slow start or a hidden tab never skips a part of it.
  let start: Shot = OVERVIEW, flown: number | null = null, shadeAt: number = cutAt(0);
  const drone = (dt: number) => {
    if (flown !== null) flown += dt;
    const p = introAt(flown ?? 0);
    top?.show(p);
    // The tower's shadow over the streets gets shorter with it, a few floors at a time: drawing it costs a frame.
    const high = cutAt(p);
    if (shadeAt - high > 12) { shadeAt = high; shade.shadow.needsUpdate = true; }
    put(shot = introShot(start, p));
    if ((flown ?? 0) >= INTRO_SECONDS) { turnTo(home); aimAt(target()); o.onFollowEnd?.(); }
  };
  /** Point somewhere else; the drone's way in ends where it would have, over the office. */
  const turnTo = (f: Focus) => {
    if (focus.kind === "intro") { top?.dispose(); top = null; put(shot = OVERVIEW); move = null; renderer.shadowMap.needsUpdate = shade.shadow.needsUpdate = true; }
    focus = f;
    if (rests(f)) home = f;
  };
  const owner = people.get("owner")!;
  const camera = (dt: number) => {
    if (focus.kind === "intro") { drone(dt); return; }
    if (focus.kind === "follow") {
      if (!owner.walk && (!owner.spot || owner.sit === 1)) { turnTo(home); aimAt(target()); o.onFollowEnd?.(); }
      else {
        const g = owner.rig.g;
        shot = blend(shot, followShot({ x: g.position.x, z: g.position.z }, g.rotation.y), Math.min(1, dt / DUR.slow));
        put(shot);
        return;
      }
    }
    if (touring && focus.kind === "auto") {
      const at = seated(), paper = !at.chair && !at.shelved && !at.gathered && carried.above(head);
      shot = blend(shot, paper ? paperShot(paper) : autoShot(at), Math.min(1, dt / DUR.flash));
      move = null;
      put(shot);
      return;
    }
    if (!move) return;
    const p = Math.min(1, (real - move.t0) / DUR.flash);
    shot = blend(move.from, move.to, ease(p));
    if (p >= 1) move = null;
    put(shot);
  };

  // Pointing at someone or a desk: the hover card's who and where, and a click to inspect (or to follow the Owner in).
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const owners = new Map<THREE.Object3D, Pickable>();
  for (const [w, b] of people) owners.set(b.rig.g, w);
  for (const [w, g] of room.deskGroup) owners.set(g, w);
  owners.set(wall.mesh, "dash");
  owners.set(pile.g, "pile");
  /** Whether the last hit was on the person, not on their desk. */
  let onBody = false;
  const hit = (e: PointerEvent): Pickable | null => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const roots = [...owners.keys()].filter((x) => x.visible);
    for (const h of ray.intersectObjects(roots, true)) {
      let x: THREE.Object3D | null = h.object;
      while (x && !owners.has(x)) x = x.parent;
      if (x) { const w = owners.get(x)!; onBody = isWho(w) && x === people.get(w)!.rig.g; return w; }
    }
    return null;
  };
  /** From the top view: the area of the floor under the pointer, where hit() left the ray. A little over the floor, about where things are looked at. */
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.4), spot = new THREE.Vector3();
  const areaHit = (): Pickable | null => {
    if (move || !rests(focus) || (touring && focus.kind === "auto") || target() !== OVERVIEW) return null;
    const a = ray.ray.intersectPlane(ground, spot) && areaAt(spot);
    return a ? `area:${a}` : null;
  };
  let label: HTMLElement | null = null, labelled: Pickable | null = null;
  const name = () => {
    if (!label) return;
    const area = labelled?.startsWith("area:") ? areaMiddle(labelled.slice(5) as Area) : null;
    const b = isWho(labelled) ? people.get(labelled)! : null, thing = !!area || labelled === "dash" || (labelled === "pile" && pile.g.visible);
    const g = b && (b.rig.g.visible ? b.rig.head : room.deskGroup.get(labelled as Agent));
    if (area) head.set(area.x, 1.9, area.z);
    else if (labelled === "dash") head.set(DASH.x, DASH.y + DASH.h / 2, DASH.z);
    else if (labelled === "pile") head.set(PILE.x, 1.05, PILE.z);
    else if (g) { g.getWorldPosition(head); head.y += 0.45; }
    over(label, thing || !!g);
  };
  let hovered: Pickable | null = null;
  const point = (w: Pickable | null, cursor: string) => {
    renderer.domElement.style.cursor = cursor;
    if (w === hovered) return;
    hovered = w;
    o.onHover?.(w);
  };
  // Dragging an idle agent to a corner (§12.12.7a): a press on them, or on the desk they sit at, that moves past DRAG_PX lifts
  // them and lights up where they can go. Less than that stays a click.
  const rings = buildRings(kit);
  let press: { who: Agent; x: number; y: number; drag: boolean; over: Drop | null } | null = null, swallow = false;
  const letGo = (): boolean => {
    const held = !!press?.drag;
    press = null;
    if (held) { crew.lift(null); rings.close(); renderer.domElement.style.cursor = ""; }
    return held;
  };
  const onDown = (e: PointerEvent) => {
    swallow = false;
    letGo();
    if (e.button !== 0 || !rests(focus) || o.mayDrag?.() === false) return;
    const w = hit(e);
    if (!isWho(w) || w === "owner" || w === "approver") return;
    if (onBody || people.get(w)!.spot?.kind === "desk") press = { who: w, x: e.clientX, y: e.clientY, drag: false, over: null };
  };
  const onMove = (e: PointerEvent) => {
    if (focus.kind === "intro") return;
    if (press && !press.drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_PX) {
      swallow = true;
      if (!crew.free(press.who)) { o.onBusy?.(press.who); press = null; }
      else {
        press.drag = true;
        crew.lift(press.who);
        rings.open(deskSeat(press.who), (at) => crew.place(press!.who, at));
        renderer.domElement.setPointerCapture(e.pointerId);
      }
    }
    const w = hit(e);
    if (press?.drag) { press.over = rings.over(ray.ray); point(null, "grabbing"); return; }
    const grab = isWho(w) && rests(focus) && crew.free(w) && (onBody || people.get(w)!.spot?.kind === "desk") && o.mayDrag?.() !== false;
    const area = w ? null : areaHit();
    point(w ?? area, grab ? "grab" : w ? "pointer" : area ? "zoom-in" : "");
  };
  const onUp = () => {
    const { who, over = null, drag } = press ?? {};
    letGo();
    if (drag && who && over) crew.sendTo(who, over === "desk" ? null : over);
  };
  const onCancel = () => { letGo(); };
  const onLeave = () => { if (!press?.drag) point(null, ""); };
  const onClick = (e: PointerEvent) => {
    if (focus.kind === "intro") return;
    if (swallow) { swallow = false; return; }
    const w = hit(e);
    // hit() left the ray set: the dispenser, when nobody stands before it.
    if (!w && ray.intersectObject(cooler.root, true).length) { spilt ??= clock; return; }
    if (w === "owner" && owner.walk && owner.walk.wait <= 0 && owner.walk.to) { turnTo({ kind: "follow" }); move = null; o.onFollowStart?.(); return; }
    o.onPick?.(w ?? areaHit());
  };
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointerup", onUp);
  renderer.domElement.addEventListener("pointercancel", onCancel);
  renderer.domElement.addEventListener("pointermove", onMove);
  renderer.domElement.addEventListener("pointerleave", onLeave);
  renderer.domElement.addEventListener("click", onClick);

  // Nothing is drawn until every shader is compiled (off the main thread where the browser can): the compile must not freeze the page.
  let frames = 0, last = 0, compiled = false, gone = false;
  const frame = (t: number) => {
    if (!compiled) return;
    const since = Math.max(0, t - last), ms = since * 1000, step = Math.min(0.1, since), dt = step * pace;
    last = real = t;
    clock += since * pace;
    const turning = light.tick(step);
    outside.tick(clock);
    room.tick(clock, crew.corners());
    spill(clock, dt);
    guardTick(clock, dt);
    if (scene) { crew.tick(dt, clock, focus.kind === "desk" ? focus.who : null, spilt !== null); lift(dt); }
    // Work came for whoever was held up, or the camera moved off.
    if (press?.drag && (!crew.free(press.who) || !rests(focus))) letGo();
    carried.tick(dt);
    camera(step);
    if (touring && restAt !== null) {
      if (focus.kind === "follow" || !crew.played()) restAt = clock;
      if (clock - restAt > STANDS || clock - shownAt > LONGEST) { restAt = null; o.onRest?.(); }
    }
    anchor();
    name();
    for (const { rig } of people.values()) rig.head.visible = rig.neck.visible = rig.head.getWorldPosition(head).distanceTo(cam.position) > HEAD_CLEAR;
    if (level === "auto" && !turning && !reading() && focus.kind !== "intro") {
      const next = autoDraw(drawn, ms), fewer = next.ratio !== drawn.ratio;
      drawn = next;
      if (fewer) renderer.setPixelRatio(drawn.ratio);
    }
    if (drawn.shadowEvery && (turning || frames++ % drawn.shadowEvery === 0)) renderer.shadowMap.needsUpdate = true;
    renderer.render(s, cam);
  };

  // The loop runs only while the canvas is on screen and the tab is visible.
  let raf = 0, inView = true;
  const t0 = performance.now(), now = () => (performance.now() - t0) / 1000;
  const loop = () => { raf = requestAnimationFrame(loop); frame(now()); };
  const sync = () => {
    const run = compiled && !gone && inView && !document.hidden;
    if (run && !raf) raf = requestAnimationFrame(loop);
    if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  const io = new IntersectionObserver((e) => { inView = e.some((x) => x.isIntersecting); sync(); });
  io.observe(host);
  document.addEventListener("visibilitychange", sync);

  const size = () => {
    const w = host.clientWidth, h = host.clientHeight || w * 21.5 / 36;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    cam.aspect = w / h; cam.updateProjectionMatrix();
    if (focus.kind === "intro" && w) start = introStart(w, h);
    renderer.shadowMap.needsUpdate = true;
    frame(now());
  };
  const ro = new ResizeObserver(size);
  ro.observe(host);
  size();
  const ready = renderer.compileAsync(s, cam).then(() => { if (gone) return; compiled = true; size(); sync(); });

  return {
    ready,
    show(next, { speaker = null, run = "", story = null, tag = null } = {}) {
      const first = !scene, other = run !== shownRun;
      if (other) letGo();
      scene = next;
      shownRun = run;
      said = speaker; told = story; shownAt = restAt = clock;
      crew.show(next, speaker, story, first || other, run);
      if (rests(focus)) { if (first) { move = null; put(shot = target()); } else aimAt(target()); }
      room.show(next);
      carried.mark({ stamp: tag?.tone ?? null, paused: next.stage === "parked" });
      const lit = next.release === "live" ? 0x5fe08a : next.release === "back" || next.release === "down" ? 0xff5a4a : null;
      liveMat.color.set(lit ?? 0x3a3d46);
      liveMat.emissive.set(lit ?? 0x000000);
      liveMat.emissiveIntensity = lit ? 0.7 : 0; // Brighter washes green and red out to white.
      renderer.shadowMap.needsUpdate = true;
      frame(now());
    },
    follow(el) { bubble = el; anchor(); },
    pin(el, to) { if (to === "folder") folderEl = el; else tabletEl = el; anchor(); },
    aim(f) {
      turnTo(f);
      if (f.kind === "follow") { move = null; return; }
      aimAt(target());
    },
    tag(el, who) { label = el; labelled = who; name(); },
    mood: (m) => light.to(m),
    still() {
      if (!compiled) return null;
      const c = document.createElement("canvas"), from = renderer.domElement;
      c.width = from.width; c.height = from.height;
      // In the same turn as the drawing: the browser clears the picture after it.
      renderer.render(s, cam); c.getContext("2d")?.drawImage(from, 0, 0);
      return c;
    },
    quality(q) {
      if (q === level) return;
      level = q; drawn = drawOf(q, window.devicePixelRatio || 1);
      renderer.setPixelRatio(drawn.ratio);
      // The light alone: three compiles the materials it falls on anew by itself.
      key.castShadow = shade.castShadow = drawn.shadowEvery > 0;
      shade.shadow.needsUpdate = true;
      size();
    },
    places: (w) => (scene && crew.free(w) ? (Object.fromEntries(PLACES.map((at) => [at, crew.place(w, at)])) as Record<Corner, PlaceState>) : null),
    send: (w, to) => { letGo(); return crew.sendTo(w, to); },
    letGo,
    dash: (d) => wall.draw(d),
    pile: (n) => pile.show(n),
    screens: (m) => room.screens(m),
    fly() { if (focus.kind === "intro") flown ??= 0; },
    replay() {
      if (!scene || scene.who.owner.place !== "table") return;
      crew.enter();
      turnTo({ kind: "follow" }); move = null;
      o.onFollowStart?.();
    },
    tour(on) {
      if (on === touring) return;
      touring = on; shownAt = restAt = clock;
      if (!on && focus.kind === "auto") aimAt(target());
    },
    pace(n) { pace = n; },
    settle() { if (scene) crew.show(scene, said, told, true, shownRun); },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf); raf = 0;
      io.disconnect(); ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("pointercancel", onCancel);
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerleave", onLeave);
      renderer.domElement.removeEventListener("click", onClick);
      document.removeEventListener("visibilitychange", sync);
      renderer.domElement.remove();
      // Closed while still compiling: three is polling these materials, so they go once it is done.
      const all = () => free(room.materials);
      if (compiled) all(); else void ready.then(all, all);
    },
  };
}
