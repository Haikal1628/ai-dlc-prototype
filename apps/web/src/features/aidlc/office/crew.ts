import type * as THREE from "three";
import { DUR } from "@starterkit/ui/motion";
import { liftSpot, type Corner } from "../office-layout";
import { createIdle, type AwayAct, type IdleAct } from "../office-idle";
import { OFFICE_WHO, type OfficeScene, type OfficeWho } from "../office-model";
import { isDesk, playable, type Beat, type FolderAt, type Story, type Worker } from "../office-story";
import { PACE, along, facing, isAway, pathLength, reroute, route, seated, spotOf, type Pt, type Spot } from "../office-walk";
import type { Carried } from "./carried";
import { swingAt, type Play as CornerPlay } from "./corners";
import type { Kit } from "./outside";
import { BATS, makeProps, type Held, type Props } from "./props";
import { CAST, blendPose, makeRig, pose, type CastKey, type Joints, type PoseOpts, type PoseState, type Rig } from "./rig";

/**
 * The people of the 3D office and how they move (PRD §12.12.3, §12.12.4 "Pola serah terima", §12.12.6 "Detail gerak"). They
 * go where the scene puts them, and play the story's beats: the giver takes the folder, walks to the receiver, stands
 * beside them and says their line of the log while the receiver turns chair and body to them, the folder lands on the
 * desk, the giver goes on. Getting up, the chair rolls back first; the whole body turns before the first step; sitting
 * down is the reverse. Whoever has no task goes where office-idle.ts says, or where the viewer drags them, until work calls.
 * Nothing here draws: it moves the rigs, the chairs and what is carried, so a test can run it.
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
  /** An idle agent goes to a corner or for a stroll (null: back to the desk). */
  away?(w: Worker, place: Corner | "stroll" | null): void;
}
/** `from`: where the path starts, unless they were sent elsewhere on the way; `left`: they have taken the first step. */
interface Walk { path: Pt[]; from?: Spot; len: number; d: number; wait: number; to: Spot | null; left: boolean; paper: boolean }
interface Chair { g: THREE.Object3D; spot: Spot; x: number; z: number; ry: number; side: number; out: number }
/** `sit`: 0 standing, 1 seated; `swivel`: turned away from the desk or the table's middle, chair and all; `riding`: back in
 * the lift's car, seen until its doors have closed. */
export interface Body { w: OfficeWho; rig: Rig; props: Props; k: number; spot: Spot | null; walk: Walk | null; riding: boolean; sit: number; swivel: number; chairs: Chair[]; was: State;
  /** What the body looked like last, and where the change to another pose starts from and how far it is. */
  shown: Joints | null; from: Joints | null; mix: number; st: PoseState | null }
interface State extends PoseOpts { st: PoseState }
type Play = { beat: Extract<Beat, { kind: "carry" }>; b: Body; stage: "fetch" | "go" | "meet" | "tell" | "put"; t: number } | { beat: Extract<Beat, { kind: "checks" }>; b: null; stage: "tell"; t: number };

const CAST_OF: Record<OfficeWho, CastKey> = {
  owner: "owner", approver: "approver", planner: "sa", architect: "arch", designer: "design",
  builder: "se", security: "security", qa: "qa",
};
/** Who types and who reads with a hand on the mouse while working (both are "working at the desk"). */
const TYPES: ReadonlySet<OfficeWho> = new Set(["builder", "security"]);
const IDLE: ReadonlySet<PoseState> = new Set(["coffee", "eat", "game", "book", "film", "stretch"]);
/** What someone does at a corner, as a pose; the arcade's controls are held as the rack's console is. */
const AWAY: Record<AwayAct, PoseState> = {
  arcade: "console", foos: "foos", pong: "pong", brew: "brew", sip: "coffeeStand", reach: "reach", book: "book", yawn: "yawn", shrug: "shrug", pass: "stand",
};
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
    const rig = makeRig(CAST[CAST_OF[w]], k);
    rig.g.visible = false;
    k.s.add(rig.g);
    // At a desk the chair rolls back and aside, out of the way; the table's chairs stand too close together for that.
    const seat = (g: THREE.Object3D | undefined, spot: Spot, side: number): Chair[] => (g ? [{ g, spot, x: g.position.x, z: g.position.z, ry: g.rotation.y, side, out: 0 }] : []);
    people.set(w, {
      w, rig, props: makeProps(k, rig, BATS[i % 2]!), k: i * 1.37, spot: null, walk: null, riding: false, sit: 0, swivel: 0, was: { st: "read" }, shown: null, from: null, mix: 1, st: null,
      chairs: [...(isAgent(w) ? seat(chairs.desk.get(w), { kind: "desk", who: w }, 0.45) : []), ...seat(chairs.table.get(w), { kind: "table", who: w }, 0)],
    });
  });
  const bodies = [...people.values()], owner = people.get("owner")!, idle = createIdle();
  /** Held up by the viewer, who is dragging them somewhere. */
  let lifted: Worker | null = null;
  const places = new Map<Worker, Corner | "stroll" | null>();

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
    // A rider steps out once the lift's doors have slid open; whoever is on the way already stops where they are if it is too soon.
    b.walk = { path, from: w ? undefined : from, len, d: 0, wait: Math.max(b.spot || w ? 0 : DUR.tween, arrive - len / PACE), to, left: !!w, paper: paper || !!b.walk?.paper };
  };
  /** They have a part in what is being handed over: the scene's own place waits until it is done. */
  const taken = (w: OfficeWho): boolean => play?.b?.w === w || (play?.beat.kind === "checks" && w === "builder") || queue.some((b) => b.kind === "carry" && b.by === w);
  /** The folder is on its way to them, or soon will be. */
  const awaited = (w: OfficeWho) => (play?.beat.kind === "carry" && play.beat.to === w) || queue.some((b) => b.kind === "carry" && b.to === w);
  /** No task on this run, and no part in what is being handed over: theirs to spend (§12.12.7). */
  const free = (w: OfficeWho): w is Worker => isAgent(w) && scene!.who[w].place === "desk" && scene!.who[w].doing === "idle" && !taken(w) && !awaited(w);
  /** Where someone is to be now: where their free time has taken them, else the scene's place. */
  const goal = (w: OfficeWho): Spot | null => (isAgent(w) ? idle.spot(w) : null) ?? spotFor(w, scene!.who[w].place);
  /** The request's paper comes in with the Owner only while the request itself does. */
  const bringing = () => scene!.stage === "arrival" || scene!.stage === "gather" || scene!.stage === "planning";
  const place = (atOnce: boolean) => {
    // The Owner (and the Approver) first: an agent heading for the table gets there once the Owner sits.
    let first = 0, nth = 0;
    for (const w of ["owner", "approver", ...OFFICE_WHO.filter(isAgent)] as OfficeWho[]) {
      const b = people.get(w)!, to = goal(w);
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
  const settled = (b: Body): boolean => !b.walk && !!b.spot && Math.abs(wrap(facing(b.spot) + b.swivel - b.rig.g.rotation.y)) < 0.15 && (!seated(b.spot) || b.sit === 1);
  const put = (at: FolderAt, by: Worker | null) => { folder.at = at; folder.held = null; if (by) folder.by = by; };
  const done = () => {
    // Whoever has just handed their work over may go and play straight from there (§12.12.7).
    if (play?.beat.kind === "carry" && play.beat.to !== play.beat.by) idle.passed(play.beat.by);
    play = null; on.say?.(null);
    if (scene) place(false);
  };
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
      if (!(settled(r) && !isAway(r.spot)) && play.t < MEET && (r.walk ? sameSpot(r.walk.to, desk) : scene!.who[r.w].place === "desk")) return;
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
      if (b.w === lifted) continue;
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
        if (!b.spot && !wk.left && wk.wait <= DUR.tween) { g.visible = true; g.position.set(CAR.x, 0, CAR.z); g.rotation.y = Math.PI; }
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

  /** Free time (§12.12.7): off to a corner and back, and home at once when the folder is on its way to them. */
  const spend = (cleaning: boolean) => {
    idle.tick(clock, (w) => { const b = people.get(w)!; return { free: free(w), here: settled(b) && sameSpot(b.spot, goal(w)), kept: watched === w }; }, cleaning);
    for (const b of bodies) {
      if (!isAgent(b.w)) continue;
      const at = b.walk ? b.walk.to : b.spot, to = goal(b.w), place = idle.place(b.w);
      if (places.get(b.w) !== place) { places.set(b.w, place); on.away?.(b.w, place); }
      if (b.w === lifted || taken(b.w) || sameSpot(at, to) || !(isAway(at) || isAway(to))) continue;
      // Called to work: they stop at once, and set off with the others (place).
      if (due === null || isAway(to)) send(b, to);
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
    if (wk && (wk.left || wk.wait <= 0) && b.sit === 0) return { st: wk.d > 0 ? "walk" : holds ? "give" : "stand" };
    if (b.riding || !sp) return { st: "stand" };
    if (sp.kind === "stroll") return { st: "stand" };
    if (sp.kind === "corner") {
      const a = isAgent(w) ? idle.away(w) : null;
      // Called away, not gone yet.
      if (!a || a.act === "pass") return { st: seated(sp) ? "book" : "stand" };
      return { st: AWAY[a.act], since: clock - a.since, typing: true, swing: a.game === null ? 0 : a.act === "pong" ? swingAt(clock - a.game, a.seat) : 1 };
    }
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
    const act = isAgent(w) ? idle.desk(w) : "stretch";
    return { st: act === "stretch" && watched === w ? "coffee" : act };
  };
  /** What an idle one has in their hands: at the desk or in the reading chair, at a corner, or on the way. */
  const heldBy = (b: Body, st: PoseState): Held | null => {
    if (!isAgent(b.w) || folder.held === b) return null;
    if (b.walk?.left) { const h = idle.holds(b.w); return h === "book" ? "carryBook" : h ? "sip" : null; }
    if (b.sit === 1) return IDLE.has(st) ? (st as IdleAct) : null;
    return st === "coffeeStand" ? "sip" : st === "pong" ? "pong" : null;
  };
  const draw = (dt: number) => {
    for (const b of bodies) {
      if (!b.rig.g.visible) { b.props.show(null); b.shown = null; b.st = null; continue; }
      const { swivel = 0, ...s } = stateOf(b);
      if (seated(b.spot) && !b.walk) { b.was = s; b.swivel += (b.sit === 1 ? swivel - b.swivel : -b.swivel) * Math.min(1, dt * 5); }
      const held = heldBy(b, s.st);
      const J = pose(s.st, clock, b.k, { ...s, carry: folder.held === b || !!b.walk?.paper || (!!b.walk?.left && !!held), mug: held === "sip" });
      // The one who gets the folder nods as it lands on their desk: the log holds no answer of theirs to say (§12.12.8).
      if (play?.b && play.stage === "tell" && play.beat.to === b.w) { const u = (play.t - TELL * GIVEN) / DUR.flash; if (u > 0 && u < 1) J.pitch = (J.pitch ?? 0) + 0.2 * Math.sin(u * Math.PI * 2) ** 2; }
      const now = b.sit > 0 && b.sit < 1 ? blendPose(pose(folder.held === b ? "give" : "stand", clock, b.k), J, smooth(b.sit)) : J;
      // From one thing to the next the body moves over, it does not jump.
      if (b.st !== s.st) { b.from = b.st && b.shown; b.mix = b.from ? 0 : 1; b.st = s.st; }
      b.mix = Math.min(1, b.mix + dt / DUR.slow);
      b.shown = b.from && b.mix < 1 ? blendPose(b.from, now, smooth(b.mix)) : now;
      b.rig.apply(b.shown);
      // Held up by the viewer: off the floor, dangling a little (the mockup's).
      const up = b.w === lifted;
      b.rig.g.position.y = up ? 0.32 + 0.03 * Math.sin(clock * 6) : 0; b.rig.g.rotation.z = up ? 0.06 * Math.sin(clock * 3.1) : 0;
      b.props.show(held);
      if (isAgent(b.w)) on.film?.(b.w, b.sit === 1 && b.spot?.kind === "desk" && s.st === "film");
    }
    carried.folder(folder.at, folder.held, folder.by, dt);
    const { stage } = scene!, paper = !!owner.walk?.paper;
    carried.paper(paper ? owner : stage !== "rest" && stage !== "done" && stage !== "ended" ? "table" : null, dt);
  };

  return {
    people,
    /** Draw this scene. `atOnce`: the first one, or another run's: everyone is at their place and the folder lies where it
     * is, nothing is played (§12.12.8). The story comes with the log; without it nobody hands anything over. */
    show(next: OfficeScene, said: OfficeWho | null, story: Story | null, atOnce: boolean, seed: string | null = null) {
      const before = scene;
      scene = next; speaker = said;
      // `seed`: the run whose free time this is; without one nobody leaves their desk by themselves.
      if (atOnce) { idle.reset(seed, clock); lifted = null; for (const b of bodies) b.st = null; }
      if (atOnce) { place(true); queue = []; told = null; due = null; folder.at = folder.held = folder.by = null; if (play) { play = null; on.say?.(null); } }
      // Told again what is known already (another line, how long ago the worker looked): nobody is about to set off.
      else if (JSON.stringify([next.who, story?.folder?.at]) !== JSON.stringify([before?.who, (told ?? story)?.folder?.at])) due ??= clock + SETTLE;
      if (!story) return;
      if (!told) { since = story.last; folder.at = story.folder?.at ?? null; folder.by = story.folder?.by ?? null; }
      else {
        const more = playable(queue, story, since);
        queue = more.beats; since = Math.max(since, story.last);
        if (more.skip && !play) put(more.skip, folder.by);
      }
      told = story;
    },
    /** One frame, `dt` seconds after the last; `eyes`: whoever's desk the camera looks from; `cleaning`: the cleaner is at the pantry. */
    tick(dt: number, t: number, eyes: OfficeWho | null = null, cleaning = false) {
      clock = t; watched = eyes;
      if (!scene) return;
      act(dt);
      if (due !== null && t >= due) { due = null; place(false); }
      spend(cleaning);
      if (lifted && !free(lifted)) lifted = null;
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
    /** What there was to play is played, and whoever has a part in it is where they belong; the others' free time goes on. */
    played: () => !!scene && !play && !queue.length && due === null && (!told?.folder || folder.at === told.folder.at) && bodies.every((b) => free(b.w) || (!b.walk && (!b.spot || settled(b)))),
    /** Whether the viewer may send them somewhere: they have no task on this run. */
    free: (w: OfficeWho): w is Worker => !!scene && due === null && free(w),
    /** Held up while the viewer drags them; null: let go, back where they were. */
    lift(w: Worker | null) { lifted = w; },
    /** Whether they could be sent to a corner now, and send them there (null: back to their desk); false: not now. */
    place: idle.state,
    sendTo: (w: Worker, place: Corner | null): boolean => !!scene && due === null && free(w) && idle.send(w, place),
    /** What the corners show of who is there (corners.ts). */
    corners(): CornerPlay {
      const out: CornerPlay = { arcade: false, foos: null, pong: null, bats: false, brew: null };
      for (const b of bodies) {
        const a = isAgent(b.w) && b.spot?.kind === "corner" && !b.walk ? idle.away(b.w) : null;
        if (a?.act === "arcade") out.arcade = true;
        else if (a?.act === "foos" && a.game !== null) out.foos = clock - a.game;
        else if (a?.act === "pong") { out.bats = true; if (a.game !== null) out.pong = clock - a.game; }
        else if (a?.act === "brew" && b.spot?.kind === "corner" && b.spot.at === "coffee") out.brew = clock - a.since;
      }
      return out;
    },
    folderAt: () => folder.held?.w ?? folder.at,
  };
}
export type Crew = ReturnType<typeof createCrew>;
