import * as THREE from "three";
import { DUR, EASE } from "@starterkit/ui/motion";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DESKS, GUARD, LIFTS, LOBBY, TABLE, liftSpot } from "../office-layout";
import { GREET, greeting, guardAt, spillAt } from "../office-lobby";
import { DASH, HEAD_CLEAR, OVERVIEW, autoShot, blend, boxOver, dashShot, deskShot, easeOf, followShot, type Shot } from "../office-camera";
import type { Dash } from "../office-dash";
import { autoDraw, drawOf, type Quality } from "../office-nav";
import { buildDash } from "./dash";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "../office-model";
import { PACE, along, pathLength, route, spotOf, type Pt, type Spot } from "../office-walk";
import { buildCooler } from "./cooler";
import { buildOutside, type Kit } from "./outside";
import { CAST, makeGuard, makeRig, pose, type CastKey, type PoseState, type Rig } from "./rig";
import { buildRoom } from "./room";
import { makeProps, type Props } from "./props";
import { idleAct, type IdleAct } from "../office-idle";

/**
 * The 3D office's scene (PRD §12.12, the approved v2 mockup `.superpowers/scratch/review/kantor-3d-v2/office3d.js`). The
 * office/ folder is the only place that imports three.js (architecture.test.ts LAZY_LIBS), reached only through import()
 * from OfficeView. It draws what `show(scene)` says and nothing of its own (§12.12.8): who sits where, who works, whose
 * turn it is at the table, the checks' lamp. When a scene moves someone, they get up and walk there by the route of
 * office-walk.ts (the Owner first, the agents once the Owner sits, §12.12.3), people in and out by the lift, which
 * opens for them. The people breathe, blink and type while the canvas is in view; the loop stops while it is off screen
 * or the tab is hidden. Reduced motion never reaches here (OfficeView shows the still).
 */
export interface Office {
  /** Settled once the first picture is drawn: until then the canvas is empty and the view shows its loader. */
  ready: Promise<void>;
  /** Draw this scene; `speaker` (the bubble's) talks and the others at the table turn to them. `run`: whose scene it is.
   * Another run's people are at their places at once: only what happens on the run on screen makes anyone walk (§12.12.8). */
  show(scene: OfficeScene, speaker?: OfficeWho | null, run?: string): void;
  /** Keep this element over the speaker's head each frame (the HTML bubble), hidden while no one seated speaks. */
  follow(el: HTMLElement | null): void;
  /** Point the camera (§12.12.6): the scene's own shot, a desk's POV, or following the Owner in (the arrival cinematic). */
  aim(focus: Focus): void;
  /** "Replay arrival": the Owner walks in from the lift to their chair again, the camera behind them. */
  replay(): void;
  /** Keep this element (the hover name) over someone's head, their desk when they are out, or the wall screen. */
  tag(el: HTMLElement | null, who: Pickable | null): void;
  /** How sharp it is drawn (the menu's Quality). */
  quality(q: Quality): void;
  /** Draw today's summary on the wall screen (office-dash.ts). */
  dash(d: Dash): void;
  dispose(): void;
}
/** `auto`: the top view, or the table on a person's turn; `desk`: that desk's POV; `follow`: behind the Owner walking in;
 * `dash`: in front of the wall screen. */
export type Focus = { kind: "auto" } | { kind: "desk"; who: Agent } | { kind: "follow" } | { kind: "dash" };
/** What a pointer can rest on: someone, their desk (by whose it is), or the wall screen. */
export type Pickable = OfficeWho | "dash";
export interface OfficeEvents {
  /** The pointer is over someone or a desk (null: over nothing). */
  onHover?(who: Pickable | null): void;
  /** Someone or a desk was clicked (null: empty space). A click on the Owner walking in starts the cinematic instead (§12.12.6). */
  onPick?(who: Pickable | null): void;
  /** The arrival cinematic started (a click on the Owner walking in, or replay()): the view offers "Skip". */
  onFollowStart?(): void;
  /** The cinematic ended (the Owner sat down): the view goes back to its own shot. */
  onFollowEnd?(): void;
}

type Agent = keyof typeof DESKS;
const isAgent = (w: OfficeWho): w is Agent => w in DESKS;
const CAST_OF: Record<OfficeWho, CastKey> = {
  owner: "owner", approver: "approver", planner: "sa", architect: "arch", designer: "design",
  builder: "se", security: "security", qa: "qa",
};
/** Who types and who reads with a hand on the mouse while working (both are "working at the desk"). */
const TYPES: ReadonlySet<OfficeWho> = new Set(["builder", "security"]);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** How far apart, in seconds, the agents reach the table after the Owner sits. */
const SPACING = 0.25;
const CAR = liftSpot(0).inside;
const sameSpot = (a: Spot | null, b: Spot | null) => JSON.stringify(a) === JSON.stringify(b);
/** Where a scene puts someone: their desk, their chair at the table, the console, or (null) out of the room. */
function spotFor(w: OfficeWho, place: OfficeScene["who"][OfficeWho]["place"]): Spot | null {
  if (place === "out") return null;
  if (place === "console") return { kind: "console" };
  if (place === "table" || w === "owner" || w === "approver") return { kind: "table", who: w };
  return { kind: "desk", who: w as Agent };
}
interface Walk { path: Pt[]; len: number; d: number; wait: number; to: Spot | null; carry: boolean }
/** `riding`: back in the lift's car, seen until its doors have closed. */
interface Body { rig: Rig; k: number; spot: Spot | null; walk: Walk | null; riding: boolean }

export function createOffice(host: HTMLElement, o: { dark: boolean; quality: Quality } & OfficeEvents): Office {
  const dark = o.dark;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  let level = o.quality, drawn = drawOf(level, window.devicePixelRatio || 1);
  renderer.setPixelRatio(drawn.ratio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  // Not PCFSoft: three replaces it with this one at the first draw, which throws away every shader compiled before.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = dark ? 0.9 : 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Reading back each shader's log stalls the page; only development asks for it.
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const s = new THREE.Scene();
  s.background = new THREE.Color(dark ? 0x15161b : 0xc4def0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  s.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  s.environmentIntensity = dark ? 0.15 : 0.35;
  // The mockup's top view, slightly tilted (§12.12.7 "Pandangan atas"); aim() moves it (office-camera.ts).
  const cam = new THREE.PerspectiveCamera(OVERVIEW.fov, 36 / 21.5, 0.1, 2500);
  const put = (sh: Shot) => {
    cam.position.set(...sh.pos); cam.lookAt(...sh.look);
    // The city needs depth precision from far away, a desk a near plane at arm's length.
    const near = Math.hypot(sh.pos[0] - sh.look[0], sh.pos[1] - sh.look[1], sh.pos[2] - sh.look[2]) > 20 ? 2 : 0.1;
    if (cam.fov !== sh.fov || cam.near !== near) { cam.fov = sh.fov; cam.near = near; cam.updateProjectionMatrix(); }
  };
  put(OVERVIEW);

  s.add(new THREE.HemisphereLight(dark ? 0x6a5aa0 : 0xffe8cc, dark ? 0x1a1022 : 0x7a4a3a, dark ? 0.3 : 0.6));
  const key = new THREE.DirectionalLight(dark ? 0x9db0ff : 0xffe0b8, dark ? 0.45 : 2.4);
  key.position.set(14.75, 16, 12); key.target.position.set(4.75, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 4;
  key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -19, right: 19, top: 16, bottom: -16, near: 1, far: 60 });
  s.add(key, key.target);

  const kit: Kit = {
    s, dark,
    M: (c, x = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, ...x }),
    E: (c, i = 2) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i }),
    rb: (w, h, d, r = 0.05) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)),
    put: (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true;
      parent.add(m);
      return m;
    },
    G: (x = 0, y = 0, z = 0, ry = 0, p = s) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; },
  };
  const outside = buildOutside(kit);
  const room = buildRoom(kit);
  const wall = buildDash(kit);
  const liveMat = kit.E(0x3a3d46, 0);
  kit.put(s, kit.rb(0.34, 0.34, 0.06, 0.03), kit.M(0x2a2c34, { roughness: 0.4 }), -2.45, 3.3, -4.945);
  kit.put(s, new THREE.SphereGeometry(0.1, 16, 12), liveMat, -2.45, 3.3, -4.88);

  // Everyone, as the mockup's figures; a per-person offset keeps them out of step.
  const people = new Map<OfficeWho, Body>();
  OFFICE_WHO.forEach((w, i) => {
    const rig = makeRig(CAST[CAST_OF[w]]);
    rig.g.visible = false;
    s.add(rig.g);
    people.set(w, { rig, k: i * 1.37, spot: null, walk: null, riding: false });
  });
  // The guard by the lifts: not an agent, no card (§12.12.7a).
  const guard = makeGuard(kit);
  guard.g.rotation.y = GUARD.ry;
  const cooler = buildCooler(kit);
  // What an idle agent holds, by person; the poses that hold something (office-idle.ts).
  const props = new Map<OfficeWho, Props>([...people].map(([w, b]) => [w, makeProps(kit, b.rig)] as const));
  const IDLE = new Set<PoseState>(["coffee", "eat", "game", "book", "film", "stretch"]);

  let scene: OfficeScene | null = null, shownRun = "", speaker: OfficeWho | null = null, bubble: HTMLElement | null = null;
  /** Seat a body at its place: at the desk facing it, at the table facing its middle, at the console. */
  const seat = (b: Body) => {
    const g = b.rig.g, sp = b.spot;
    g.visible = !!sp;
    if (!sp) return;
    const p = spotOf(sp);
    g.position.set(p.x, 0, p.z);
    g.rotation.y = sp.kind === "desk" ? DESKS[sp.who].ry : sp.kind === "table" ? Math.atan2(p.x - TABLE.x, p.z - TABLE.z) : 0;
  };
  /** Send a body to its scene place: from where it sits (or the lift, or where it is mid-walk); `arrive` says when it
   * may get there at the earliest (seconds from now), so it sets off late enough not to beat the Owner to the table. */
  const send = (b: Body, to: Spot | null, arrive: number, carry: boolean) => {
    const from = b.walk ? b.walk.to : b.spot;
    b.riding = false;
    const path = route(from ?? { kind: "lift" }, to ?? { kind: "lift" });
    if (b.walk) path[0] = { x: b.rig.g.position.x, z: b.rig.g.position.z };
    const len = pathLength(path);
    // A rider steps out once the lift's doors have slid open.
    b.walk = { path, len, d: 0, wait: b.walk ? 0 : Math.max(from ? 0 : DUR.tween, arrive - len / PACE), to, carry };
  };
  const place = (atOnce: boolean) => {
    // The Owner (and the Approver) first: an agent heading for the table sets off once the Owner would be seated.
    let owner = 0, nth = 0;
    for (const w of ["owner", "approver", ...OFFICE_WHO.filter((x) => x !== "owner" && x !== "approver")] as OfficeWho[]) {
      const b = people.get(w)!, to = spotFor(w, scene!.who[w].place);
      if (atOnce) { b.spot = to; b.walk = null; b.riding = false; seat(b); continue; }
      if (sameSpot(b.walk ? b.walk.to : b.spot, to)) continue;
      const human = w === "owner" || w === "approver";
      const arrive = human ? 0 : (to?.kind === "table" ? owner + SPACING : 0) + SPACING * nth++;
      send(b, to, arrive, w === "owner" && !b.spot && !b.walk);
      if (human && to?.kind === "table") owner = Math.max(owner, b.walk!.len / PACE);
    }
  };
  /** One frame of walking: those on their way move along their route and sit down when they arrive. */
  const walk = (dt: number) => {
    for (const b of people.values()) {
      const wk = b.walk;
      if (!wk) continue;
      if (wk.wait > 0) {
        wk.wait -= dt;
        // A rider stands in the car while its doors open.
        if (!b.spot && wk.wait <= DUR.tween) { b.rig.g.visible = true; b.rig.g.position.set(CAR.x, 0, CAR.z); b.rig.g.rotation.y = Math.PI; }
        continue;
      }
      if (!b.spot && wk.d === 0) greet(b.rig.g);
      wk.d += PACE * dt;
      const at = along(wk.path, wk.d), g = b.rig.g;
      g.visible = true;
      g.position.set(at.x, 0, at.z);
      g.rotation.y += wrap(at.heading - g.rotation.y) * Math.min(1, dt * 10);
      if (!at.done) continue;
      b.spot = wk.to; b.walk = null;
      if (!b.spot) { b.riding = true; continue; }
      seat(b);
      if (focus.kind === "auto") aimAt(target()); // the person whose turn it is has sat down
    }
  };
  // What each body does this frame: walking, standing up to go, or what its place and the scene say.
  const stateOf = (w: OfficeWho): { st: PoseState; yaw?: number; typing?: boolean; carry?: boolean } => {
    const b = people.get(w)!, it = scene!.who[w], sp = b.spot;
    if (b.riding) return { st: "stand" };
    if (b.walk) return b.walk.wait > 0 ? { st: "stand" } : { st: "walk", carry: b.walk.carry };
    if (sp?.kind === "console") return { st: "console", typing: scene!.ci === "run" };
    if (sp?.kind === "table") {
      const talker = speaker && people.get(speaker)!.spot?.kind === "table" ? speaker : scene!.chair;
      if (talker === w) return { st: "talk" };
      const them = talker ? people.get(talker)! : null;
      if (!them || them.walk || them.spot?.kind !== "table") return { st: "listen" };
      const me = b.rig.g.position, there = them.rig.g.position;
      const toward = Math.atan2(me.x - there.x, me.z - there.z);
      return { st: "listen", yaw: Math.max(-0.9, Math.min(0.9, wrap(toward - b.rig.g.rotation.y))) };
    }
    if (it.doing === "work") return { st: TYPES.has(w) ? "type" : "mouse" };
    if (it.doing === "wait") return { st: "read" };
    // No task on this run: an idle activity at the desk, changing now and then (office-idle.ts).
    const act = it.place === "desk" && isAgent(w) ? idleAct(w, clock) : "stretch";
    // Watched from their own eyes, raised arms would cover the picture.
    return { st: act === "stretch" && focus.kind === "desk" && focus.who === w ? "coffee" : act };
  };
  // A lift opens while someone steps out of it or comes near it, and closes behind them (DUR.tween).
  const open = [0, 0];
  const doors = (i: 0 | 1, near: boolean, dt: number) => {
    const o = open[i] = Math.max(0, Math.min(1, open[i]! + (near ? dt : -dt) / DUR.tween));
    room.lift(i, o * o * (3 - 2 * o), near);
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
  // The bubble rides over the speaker's head while they sit or stand at their place.
  const head = new THREE.Vector3();
  const anchor = () => {
    if (!bubble) return;
    const b = speaker ? people.get(speaker) : undefined;
    if (!b || !b.rig.g.visible || b.walk) { bubble.style.visibility = "hidden"; return; }
    b.rig.head.getWorldPosition(head);
    head.y += 0.45;
    head.project(cam);
    const w = host.clientWidth, h = host.clientHeight;
    const at = boxOver({ x: ((head.x + 1) / 2) * w, y: ((1 - head.y) / 2) * h, behind: head.z > 1 }, { w: bubble.offsetWidth, h: bubble.offsetHeight }, { w, h });
    if (!at) { bubble.style.visibility = "hidden"; return; }
    bubble.style.transform = `translate(${at.x}px, ${at.y}px)`;
    bubble.style.visibility = "visible";
  };

  // The camera (§12.12.6): a move between two shots over DUR.flash on EASE.standard, or, while following the Owner in,
  // a soft chase of the shot behind them. `focus` is what the view asked for; `auto` follows the scene (table on a turn).
  const ease = easeOf(EASE.standard);
  let focus: Focus = { kind: "auto" }, shot: Shot = OVERVIEW, move: { from: Shot; to: Shot; t0: number } | null = null, clock = 0;
  // Down to the table once the person whose turn it is sits there: before that the camera would wait on an empty chair.
  const seated = () => { const who = scene?.chair ?? null; return { chair: who && people.get(who)!.spot?.kind === "table" ? who : null }; };
  const target = (): Shot => focus.kind === "desk" ? deskShot(focus.who) : focus.kind === "dash" ? dashShot() : autoShot(seated());
  const aimAt = (to: Shot) => {
    if (JSON.stringify(move ? move.to : shot) === JSON.stringify(to)) return;
    move = { from: shot, to, t0: clock };
  };
  const owner = people.get("owner")!;
  const camera = (dt: number) => {
    if (focus.kind === "follow") {
      if (!owner.walk) { focus = { kind: "auto" }; aimAt(target()); o.onFollowEnd?.(); }
      else {
        const g = owner.rig.g;
        shot = blend(shot, followShot({ x: g.position.x, z: g.position.z }, g.rotation.y), Math.min(1, dt / DUR.slow));
        put(shot);
        return;
      }
    }
    if (!move) return;
    const p = Math.min(1, (clock - move.t0) / DUR.flash);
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
  const hit = (e: PointerEvent): Pickable | null => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const roots = [...owners.keys()].filter((x) => x.visible);
    for (const h of ray.intersectObjects(roots, true)) {
      let x: THREE.Object3D | null = h.object;
      while (x && !owners.has(x)) x = x.parent;
      if (x) return owners.get(x)!;
    }
    return null;
  };
  const headAt = (w: Pickable) => {
    if (w === "dash") head.set(DASH.x, DASH.y + DASH.h / 2, DASH.z);
    else {
      const b = people.get(w)!;
      const g = b.rig.g.visible ? b.rig.head : room.deskGroup.get(w as Agent);
      if (!g) return null;
      g.getWorldPosition(head);
      head.y += 0.45;
    }
    head.project(cam);
    return { x: ((head.x + 1) / 2) * host.clientWidth, y: ((1 - head.y) / 2) * host.clientHeight, behind: head.z > 1 };
  };
  let label: HTMLElement | null = null, labelled: Pickable | null = null;
  const name = () => {
    if (!label) return;
    const p = labelled && headAt(labelled), at = p && boxOver(p, { w: label.offsetWidth, h: label.offsetHeight }, { w: host.clientWidth, h: host.clientHeight });
    label.style.visibility = at ? "visible" : "hidden";
    if (at) label.style.transform = `translate(${at.x}px, ${at.y}px)`;
  };
  let hovered: Pickable | null = null;
  const onMove = (e: PointerEvent) => {
    const w = hit(e);
    renderer.domElement.style.cursor = w ? "pointer" : "";
    if (w === hovered) return;
    hovered = w;
    o.onHover?.(w);
  };
  const onLeave = () => { if (hovered) { hovered = null; o.onHover?.(null); } renderer.domElement.style.cursor = ""; };
  const onClick = (e: PointerEvent) => {
    const w = hit(e);
    // hit() left the ray set: the dispenser, when nobody stands before it.
    if (!w && ray.intersectObject(cooler.root, true).length) { spilt ??= clock; return; }
    if (w === "owner" && owner.walk && owner.walk.wait <= 0) { focus = { kind: "follow" }; move = null; o.onFollowStart?.(); return; }
    o.onPick?.(w);
  };
  renderer.domElement.addEventListener("pointermove", onMove);
  renderer.domElement.addEventListener("pointerleave", onLeave);
  renderer.domElement.addEventListener("click", onClick);

  // Nothing is drawn until every shader is compiled (off the main thread where the browser can): the compile must not freeze the page.
  let frames = 0, last = 0, compiled = false, gone = false;
  const frame = (t: number) => {
    if (!compiled) return;
    const ms = (t - last) * 1000, dt = Math.min(0.1, Math.max(0, t - last));
    last = t;
    clock = t;
    outside(t);
    room.tick(t);
    spill(t, dt);
    guardTick(t, dt);
    if (scene) {
      walk(dt);
      lift(dt);
      for (const w of OFFICE_WHO) {
        const { rig, k } = people.get(w)!;
        if (!rig.g.visible) continue;
        const { st, ...opts } = stateOf(w);
        rig.apply(pose(st, t, k, opts));
        const act = IDLE.has(st) ? (st as IdleAct) : null;
        props.get(w)!.show(act);
        if (isAgent(w)) room.film(w, act === "film");
      }
    }
    camera(dt);
    anchor();
    name();
    for (const { rig } of people.values()) rig.head.visible = rig.neck.visible = rig.head.getWorldPosition(head).distanceTo(cam.position) > HEAD_CLEAR;
    if (level === "auto") {
      const next = autoDraw(drawn, ms);
      if (next.ratio !== drawn.ratio) renderer.setPixelRatio(next.ratio);
      drawn = next;
    }
    if (frames++ % drawn.shadowEvery === 0) renderer.shadowMap.needsUpdate = true;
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
    renderer.shadowMap.needsUpdate = true;
    frame(now());
  };
  const ro = new ResizeObserver(size);
  ro.observe(host);
  size();
  const ready = renderer.compileAsync(s, cam).then(() => { if (gone) return; compiled = true; size(); sync(); });

  return {
    ready,
    show(next, said = null, run = "") {
      const first = !scene, other = run !== shownRun;
      scene = next;
      shownRun = run;
      speaker = said;
      place(first || other);
      if (focus.kind === "auto") { if (first) put(shot = target()); else aimAt(target()); }
      room.show(next);
      liveMat.color.set(next.live ? 0x5fe08a : 0x3a3d46);
      liveMat.emissive.set(next.live ? 0x5fe08a : 0x000000);
      liveMat.emissiveIntensity = next.live ? (dark ? 1.4 : 2.2) : 0;
      renderer.shadowMap.needsUpdate = true;
      frame(now());
    },
    follow(el) { bubble = el; anchor(); },
    aim(f) {
      focus = f;
      if (f.kind === "follow") { move = null; return; }
      aimAt(target());
    },
    tag(el, who) { label = el; labelled = who; name(); },
    quality(q) {
      if (q === level) return;
      level = q; drawn = drawOf(q, window.devicePixelRatio || 1);
      renderer.setPixelRatio(drawn.ratio);
      size();
    },
    dash: (d) => wall.draw(d),
    replay() {
      if (!scene || scene.who.owner.place !== "table") return;
      owner.spot = null; owner.walk = null; seat(owner);
      send(owner, { kind: "table", who: "owner" }, 0, true);
      focus = { kind: "follow" }; move = null;
      o.onFollowStart?.();
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf); raf = 0;
      io.disconnect(); ro.disconnect();
      renderer.domElement.removeEventListener("pointermove", onMove);
      renderer.domElement.removeEventListener("pointerleave", onLeave);
      renderer.domElement.removeEventListener("click", onClick);
      document.removeEventListener("visibilitychange", sync);
      renderer.domElement.remove();
      const free = () => {
        const textures = new Set<THREE.Texture>(), materials = new Set<THREE.Material>(room.materials);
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
        pmrem.dispose();
        renderer.dispose();
      };
      // Closed while still compiling: three is polling these materials, so they go once it is done.
      if (compiled) free(); else void ready.then(free, free);
    },
  };
}
