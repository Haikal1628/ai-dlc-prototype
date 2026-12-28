import type * as THREE from "three";
import { DUR } from "@starterkit/ui/motion";
import { liftSpot } from "../office-layout";
import { idleAct, type IdleAct } from "../office-idle";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "../office-model";
import { isDesk, playable, type Beat, type FolderAt, type Story, type Worker } from "../office-story";
import { PACE, along, facing, pathLength, reroute, route, seated, spotOf, type Pt, type Spot } from "../office-walk";
import type { Carried } from "./carried";
import type { Kit } from "./outside";
import { makeProps, type Props } from "./props";
import { CAST, blendPose, makeRig, pose, type CastKey, type PoseState, type Rig } from "./rig";

/**
 * The people of the 3D office and how they move (PRD §12.12.3, §12.12.4 "Pola serah terima", §12.12.6 "Detail gerak"). They
 * go where the scene puts them, and play the story's beats: the giver takes the folder, walks to the receiver, stands
 * beside them and says their line of the log while the receiver turns chair and body to them, the folder lands on the
 * desk, the giver goes on. Getting up, the chair rolls back first; the whole body turns before the first step; sitting
 * down is the reverse. Nothing here draws: it moves the rigs, the chairs and what is carried, so a test can run it.
 */
export interface Chairs { desk: ReadonlyMap<Worker, THREE.Object3D>; table: ReadonlyMap<OfficeWho, THREE.Object3D> }
/** Who a line belongs to while something is handed over: the giver, or the checks at the rack. */
export interface Say { who: Worker | "rack"; seq: number }
export interface CrewEvents {
  /** Someone sat down, or stands, where they were going. */
  arrive?(w: OfficeWho): void;
  /** Someone steps out of a lift. */
  enter?(g: THREE.Object3D): void;
  say?(s: Say | null): void;
  /** An idle agent's monitors play a film. */
  film?(w: Worker, on: boolean): void;
}
/** `from`: where the path starts, unless they were sent elsewhere on the way; `left`: they have taken the first step. */
interface Walk { path: Pt[]; from?: Spot; len: number; d: number; wait: number; to: Spot | null; left: boolean; paper: boolean }
interface Chair { g: THREE.Object3D; spot: Spot; x: number; z: number; ry: number; side: number; out: number }
/** `sit`: 0 standing, 1 seated; `swivel`: turned away from the desk or the table's middle, chair and all; `riding`: back in
 * the lift's car, seen until its doors have closed. */
export interface Body { w: OfficeWho; rig: Rig; props: Props; k: number; spot: Spot | null; walk: Walk | null; riding: boolean; sit: number; swivel: number; chairs: Chair[]; was: State }
interface State { st: PoseState; yaw?: number; typing?: boolean; speak?: boolean }
type Play = { beat: Extract<Beat, { kind: "carry" }>; b: Body; stage: "fetch" | "go" | "meet" | "tell" | "put"; t: number } | { beat: Extract<Beat, { kind: "checks" }>; b: null; stage: "tell"; t: number };

const CAST_OF: Record<OfficeWho, CastKey> = {
  owner: "owner", approver: "approver", planner: "sa", architect: "arch", designer: "design",
  builder: "se", security: "security", qa: "qa",
};
/** Who types and who reads with a hand on the mouse while working (both are "working at the desk"). */
const TYPES: ReadonlySet<OfficeWho> = new Set(["builder", "security"]);
const IDLE: ReadonlySet<PoseState> = new Set(["coffee", "eat", "game", "book", "film", "stretch"]);
/** How far apart, in seconds, the agents reach the table after the Owner sits. */
const SPACING = 0.25;
/** How long the news of a moment may take to come in (the run and its log are two answers) before anyone sets off. */
const SETTLE = DUR.flash;
/** How long a hand-over's line stands, in seconds, and when in it the folder changes hands. */
export const TELL = 3.6;
const GIVEN = 0.6;
/** The longest a giver waits for someone on the way back to their desk. */
const MEET = 20;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (u: number) => u * u * (3 - 2 * u);
const sameSpot = (a: Spot | null, b: Spot | null) => JSON.stringify(a) === JSON.stringify(b);
const isAgent = (w: OfficeWho): w is Worker => w !== "owner" && w !== "approver";
const CAR = liftSpot(0).inside, LIFT: Spot = { kind: "lift" };
/** Where a scene puts someone: their desk, their chair at the table, the console, or (null) out of the room. */
function spotFor(w: OfficeWho, place: OfficeScene["who"][OfficeWho]["place"]): Spot | null {
  if (place === "out") return null;
  if (place === "console") return { kind: "console" };
  return place === "table" || !isAgent(w) ? { kind: "table", who: w } : { kind: "desk", who: w };
}
/** Where someone goes to put the folder down, or to pick it up. */
function standAt(w: Worker, at: FolderAt): Spot {
  if (at === "table") return { kind: "table", who: w };
  if (at === "rack") return { kind: "console" };
  if (at === "shelf") return { kind: "shelf" };
  if (at === "archive") return { kind: "cabinet" };
  return { kind: at === w ? "desk" : "beside", who: at };
}

export function createCrew(k: Kit, chairs: Chairs, carried: Carried, on: CrewEvents = {}) {
  const people = new Map<OfficeWho, Body>();
  OFFICE_WHO.forEach((w, i) => {
    const rig = makeRig(CAST[CAST_OF[w]]);
    rig.g.visible = false;
    k.s.add(rig.g);
    // At a desk the chair rolls back and aside, out of the way; the table's chairs stand too close together for that.
    const seat = (g: THREE.Object3D | undefined, spot: Spot, side: number): Chair[] => (g ? [{ g, spot, x: g.position.x, z: g.position.z, ry: g.rotation.y, side, out: 0 }] : []);
    people.set(w, {
      w, rig, props: makeProps(k, rig), k: i * 1.37, spot: null, walk: null, riding: false, sit: 0, swivel: 0, was: { st: "read" },
      chairs: [...(isAgent(w) ? seat(chairs.desk.get(w), { kind: "desk", who: w }, 0.45) : []), ...seat(chairs.table.get(w), { kind: "table", who: w }, 0)],
    });
  });
  const bodies = [...people.values()], owner = people.get("owner")!;

  let scene: OfficeScene | null = null, speaker: OfficeWho | null = null, clock = 0, watched: OfficeWho | null = null;
  let told: Story | null = null, since = 0, queue: Beat[] = [], play: Play | null = null, due: number | null = null;
  /** The folder: where it lies, or in whose hands it is; the colour of whoever brought it last. */
  const folder: { at: FolderAt | null; held: Body | null; by: Worker | null } = { at: null, held: null, by: null };

  /** Put a body at its place at once. */
  const seat = (b: Body) => {
    const g = b.rig.g;
    b.swivel = 0; b.sit = seated(b.spot) ? 1 : 0;
    g.visible = !!b.spot;
    if (!b.spot) return;
    const p = spotOf(b.spot);
    g.position.set(p.x, 0, p.z);
    g.rotation.y = facing(b.spot);
  };
  /** Send a body on its way: from where it is (or the lift, or mid-walk); `arrive` says when it may get there at the
   * earliest (seconds from now), so it sets off late enough not to beat the Owner to the table. */
  const send = (b: Body, to: Spot | null, arrive = 0, paper = false) => {
    const w = b.walk?.left ? b.walk : null, from = b.spot ?? LIFT, goal = to ?? LIFT;
    b.riding = false;
    const path = w ? reroute({ from: w.from, to: w.to ?? LIFT, path: w.path, d: w.d }, goal) : route(from, goal), len = pathLength(path);
    // A rider steps out once the lift's doors have slid open.
    b.walk = { path, from: w ? undefined : from, len, d: 0, wait: w ? 0 : Math.max(b.spot ? 0 : DUR.tween, arrive - len / PACE), to, left: !!w, paper: paper || !!b.walk?.paper };
  };
  /** They have a part in what is being handed over: the scene's own place waits until it is done. */
  const taken = (w: OfficeWho) => play?.b?.w === w || (play?.beat.kind === "checks" && w === "builder") || queue.some((b) => b.kind === "carry" && b.by === w);
  /** The request's paper comes in with the Owner only while the request itself does. */
  const bringing = () => scene!.stage === "arrival" || scene!.stage === "gather" || scene!.stage === "planning";
  const place = (atOnce: boolean) => {
    // The Owner (and the Approver) first: an agent heading for the table gets there once the Owner sits.
    let first = 0, nth = 0;
    for (const w of ["owner", "approver", ...OFFICE_WHO.filter(isAgent)] as OfficeWho[]) {
      const b = people.get(w)!, to = spotFor(w, scene!.who[w].place);
      if (atOnce) { b.spot = to; b.walk = null; b.riding = false; seat(b); for (const c of b.chairs) c.out = 0; continue; }
      const human = !isAgent(w);
      if (!taken(w) && !sameSpot(b.walk ? b.walk.to : b.spot, to)) {
        send(b, to, human ? 0 : (to?.kind === "table" ? first + SPACING : 0) + SPACING * nth++, w === "owner" && !b.spot && !b.walk && bringing());
      }
      // On their way already or only now: turning to the chair and sitting down come on top of the walk.
      if (human && to?.kind === "table" && b.walk) first = Math.max(first, Math.max(0, b.walk.wait) + (b.walk.len - b.walk.d) / PACE + DUR.flash);
    }
  };

  // The story (§12.12.4): one beat at a time, each to its end.
  const isAt = (b: Body, s: Spot) => !b.walk && sameSpot(b.spot, s);
  /** Standing there turned to it, or seated. */
  const settled = (b: Body) => !b.walk && !!b.spot && Math.abs(wrap(facing(b.spot) + b.swivel - b.rig.g.rotation.y)) < 0.15 && (!seated(b.spot) || b.sit === 1);
  const put = (at: FolderAt, by: Worker | null) => { folder.at = at; folder.held = null; if (by) folder.by = by; };
  const done = () => { play = null; on.say?.(null); if (scene) place(false); };
  const start = (beat: Beat) => {
    if (beat.kind === "assign") { carried.assign(beat.to); return; }
    if (beat.kind === "checks") { play = { beat, b: null, stage: "tell", t: 0 }; on.say?.({ who: "rack", seq: beat.seq }); return; }
    const b = people.get(beat.by)!;
    // Made just now, where its maker works.
    if (!folder.at && !folder.held) put(b.spot?.kind === "table" ? "table" : beat.by, beat.by);
    if (folder.at === beat.to) { folder.by = beat.by; return; }
    play = { beat, b, stage: "fetch", t: 0 };
  };
  const act = (dt: number) => {
    if (!play) {
      const next = queue.shift();
      if (next) start(next);
      // What the scene settled without an event of its own (the waiting shelf, work picked up again).
      else if (due === null && told?.folder && folder.at !== told.folder.at) {
        if (told.folder.by) start({ kind: "carry", seq: since, by: told.folder.by, to: told.folder.at, line: null });
        else put(told.folder.at, null);
      }
      return;
    }
    play.t += dt;
    if (!play.b) { if (play.t > TELL) done(); return; }
    const { beat, b } = play, to = standAt(beat.by, beat.to);
    if (play.stage === "fetch") {
      const from = standAt(beat.by, folder.at!);
      if (!isAt(b, from)) { if (!b.walk || !sameSpot(b.walk.to, from)) send(b, from); return; }
      folder.held = b; folder.at = null; folder.by = beat.by;
      if (!isAt(b, to)) send(b, to);
      play.stage = "go";
    } else if (play.stage === "go") {
      if (!settled(b)) return;
      play.t = 0;
      play.stage = isDesk(beat.to) && beat.to !== beat.by ? "meet" : "put";
      if (play.stage === "put") put(beat.to, beat.by);
    } else if (play.stage === "meet") {
      const r = people.get(beat.to as Worker)!, desk: Spot = { kind: "desk", who: beat.to as Worker };
      // Someone on their way back to the desk is waited for; whoever has to be elsewhere finds the folder there later.
      if (!settled(r) && play.t < MEET && (r.walk ? sameSpot(r.walk.to, desk) : scene!.who[r.w].place === "desk")) return;
      play.t = 0;
      play.stage = "tell";
      if (beat.line !== null) on.say?.({ who: beat.by, seq: beat.line });
    } else if (play.stage === "tell") {
      if (folder.held && play.t > TELL * GIVEN) put(beat.to, beat.by);
      if (play.t > TELL) done();
    } else if (play.t > DUR.tween) done();
  };

  /** Turn the whole body; true once it faces that way. */
  const turn = (g: THREE.Object3D, ry: number, dt: number) => {
    const left = wrap(ry - g.rotation.y);
    g.rotation.y += left * Math.min(1, dt * 10);
    return Math.abs(left) < 0.15;
  };
  /** One frame of getting up, turning, walking, turning to the place and sitting down. */
  const move = (dt: number) => {
    for (const b of bodies) {
      const wk = b.walk, g = b.rig.g;
      if (!wk) {
        if (b.spot && turn(g, facing(b.spot) + b.swivel, dt) && seated(b.spot) && b.sit < 1) {
          b.sit = Math.min(1, b.sit + dt / DUR.tween);
          if (b.sit === 1) on.arrive?.(b.w);
        }
        continue;
      }
      if (wk.wait > 0) {
        wk.wait -= dt;
        // A rider stands in the car while its doors open.
        if (!b.spot && wk.wait <= DUR.tween) { g.visible = true; g.position.set(CAR.x, 0, CAR.z); g.rotation.y = Math.PI; }
        continue;
      }
      if (b.sit > 0) { b.sit = Math.max(0, b.sit - dt / DUR.tween); continue; }
      if (wk.d === 0 && wk.len > 0) {
        // The whole body turns before the first step; a rider walks straight out of the car.
        if (!turn(g, along(wk.path, 0).heading, dt) && b.spot) continue;
        if (!b.spot && !wk.left) on.enter?.(g);
      }
      wk.left = true;
      wk.d += PACE * dt;
      const at = along(wk.path, wk.d);
      g.visible = true;
      g.position.set(at.x, 0, at.z);
      if (wk.len > 0) turn(g, at.heading, dt);
      if (!at.done) continue;
      b.spot = wk.to; b.walk = null; b.swivel = 0;
      if (!b.spot) { b.riding = true; continue; }
      if (!seated(b.spot)) on.arrive?.(b.w);
    }
  };
  /** The chairs follow: out while their sitter is not in them but near, back under the desk or the table once they left. */
  const roll = (dt: number) => {
    for (const b of bodies) for (const c of b.chairs) {
      const wk = b.walk, here = sameSpot(b.spot, c.spot);
      const p = spotOf(c.spot), close = Math.hypot(b.rig.g.position.x - p.x, b.rig.g.position.z - p.z) < 0.9;
      const want = here && !wk?.left ? 1 - b.sit : wk && close && (here || sameSpot(wk.to, c.spot)) ? 1 : 0;
      c.out = want > c.out ? Math.min(want, c.out + dt / DUR.tween) : Math.max(want, c.out - dt / DUR.tween);
      const u = smooth(c.out), side = u * c.side, back = u * 0.32, s = Math.sin(c.ry), n = Math.cos(c.ry);
      c.g.position.x = c.x + side * n + back * s;
      c.g.position.z = c.z - side * s + back * n;
      c.g.rotation.y = c.ry + (here && !wk ? b.swivel : 0);
    }
  };

  const yawTo = (b: Body, x: Body) => Math.atan2(b.rig.g.position.x - x.rig.g.position.x, b.rig.g.position.z - x.rig.g.position.z);
  /** Turn a sitter part of the way to someone, chair and body, and the head the rest. */
  const towards = (b: Body, x: Body, part: number): { swivel: number; yaw: number } => {
    const to = yawTo(b, x);
    return { swivel: part * wrap(to - facing(b.spot!)), yaw: Math.max(-0.9, Math.min(0.9, wrap(to - b.rig.g.rotation.y))) };
  };
  // What each body does this frame: walking, handing over, or what its place and the scene say.
  const stateOf = (b: Body): State & { swivel?: number } => {
    const { w, spot: sp, walk: wk } = b, it = scene!.who[w], mine = play?.b === b, holds = folder.held === b;
    if (wk && wk.wait <= 0 && b.sit === 0) return { st: wk.d > 0 ? "walk" : holds ? "give" : "stand" };
    if (b.riding || !sp) return { st: "stand" };
    if (!seated(sp)) {
      if (holds || (mine && play!.stage === "tell")) return { st: holds ? "give" : "stand", speak: play?.stage === "tell" };
      return sp.kind === "console" ? { st: "console", typing: scene!.ci === "run" } : { st: "stand" };
    }
    // Someone hands them the folder: chair and body turn to the giver.
    if (play?.b && sp.kind === "desk" && play.beat.to === w && (play.stage === "meet" || play.stage === "tell")) return { st: "listen", ...towards(b, play.b, 0.75) };
    if (sp.kind === "table") {
      const talker = speaker && people.get(speaker)!.spot?.kind === "table" ? speaker : scene!.chair;
      if (talker === w) return { st: "talk" };
      const them = talker ? people.get(talker)! : null;
      return !them || them.walk || them.spot?.kind !== "table" ? { st: "listen" } : { st: "listen", ...towards(b, them, 0.3) };
    }
    // About to leave: they go on with what they did until they get up.
    if (it.place !== "desk") return b.was;
    if (it.doing === "work") return { st: TYPES.has(w) ? "type" : "mouse" };
    if (it.doing === "wait") return { st: "read" };
    // No task on this run: an idle activity at the desk, changing now and then (office-idle.ts). Watched from their own
    // eyes, raised arms would cover the picture.
    const idle = isAgent(w) ? idleAct(w, clock) : "stretch";
    return { st: idle === "stretch" && watched === w ? "coffee" : idle };
  };
  const draw = (dt: number) => {
    for (const b of bodies) {
      if (!b.rig.g.visible) { b.props.show(null); continue; }
      const { swivel = 0, ...s } = stateOf(b);
      if (seated(b.spot) && !b.walk) { b.was = s; b.swivel += (b.sit === 1 ? swivel - b.swivel : -b.swivel) * Math.min(1, dt * 5); }
      const J = pose(s.st, clock, b.k, { ...s, carry: folder.held === b || !!b.walk?.paper });
      // The one who gets the folder nods as it lands on their desk: the log holds no answer of theirs to say (§12.12.8).
      if (play?.b && play.stage === "tell" && play.beat.to === b.w) { const u = (play.t - TELL * GIVEN) / DUR.flash; if (u > 0 && u < 1) J.pitch = (J.pitch ?? 0) + 0.2 * Math.sin(u * Math.PI * 2) ** 2; }
      b.rig.apply(b.sit > 0 && b.sit < 1 ? blendPose(pose(folder.held === b ? "give" : "stand", clock, b.k), J, smooth(b.sit)) : J);
      const idle = b.sit === 1 && IDLE.has(s.st) ? (s.st as IdleAct) : null;
      b.props.show(idle);
      if (isAgent(b.w)) on.film?.(b.w, idle === "film");
    }
    carried.folder(folder.at, folder.held, folder.by, dt);
    const { stage } = scene!, paper = !!owner.walk?.paper;
    carried.paper(paper ? owner : stage !== "rest" && stage !== "done" && stage !== "ended" ? "table" : null, dt);
  };

  return {
    people,
    /** Draw this scene. `atOnce`: the first one, or another run's: everyone is at their place and the folder lies where it
     * is, nothing is played (§12.12.8). The story comes with the log; without it nobody hands anything over. */
    show(next: OfficeScene, said: OfficeWho | null, story: Story | null, atOnce: boolean) {
      scene = next; speaker = said;
      if (atOnce) { place(true); queue = []; told = null; due = null; folder.at = folder.held = folder.by = null; if (play) { play = null; on.say?.(null); } }
      else due ??= clock + SETTLE;
      if (!story) return;
      if (!told) { since = story.last; folder.at = story.folder?.at ?? null; folder.by = story.folder?.by ?? null; }
      else {
        const more = playable(queue, story, since);
        queue = more.beats; since = Math.max(since, story.last);
        if (more.skip && !play) put(more.skip, folder.by);
      }
      told = story;
    },
    /** One frame, `dt` seconds after the last; `eyes`: whoever's desk the camera looks from. */
    tick(dt: number, t: number, eyes: OfficeWho | null = null) {
      clock = t; watched = eyes;
      if (!scene) return;
      act(dt);
      if (due !== null && t >= due) { due = null; place(false); }
      move(dt);
      roll(dt);
      draw(dt);
    },
    /** "Replay arrival": the Owner steps out of the lift with the request again. */
    enter() {
      owner.spot = null; owner.walk = null; seat(owner);
      send(owner, { kind: "table", who: "owner" }, 0, true);
    },
    /** Whoever sits at the round table now. */
    seated: (w: OfficeWho) => { const b = people.get(w)!; return b.spot?.kind === "table" && !b.walk && b.sit === 1; },
    /** Nothing is being played or waits to be. */
    calm: () => !play && !queue.length && due === null && bodies.every((b) => !b.walk && (!b.spot || settled(b))),
    folderAt: () => folder.held?.w ?? folder.at,
  };
}
export type Crew = ReturnType<typeof createCrew>;
