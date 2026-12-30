import { CORNERS, type Corner } from "./office-layout";
import type { OfficeWho } from "./office-model";
import type { Spot } from "./office-walk";

/**
 * What agents without a task do (PRD §12.12.7 "Agent santai" and "Kegiatan agent yang menganggur", §12.12.7a "Drag agent ke
 * kegiatan"): mostly something at their own desk for 30 to 60 seconds, now and then a while at the arcade, a game for two,
 * the pantry or the reading nook, and the System Analyst a stroll between the desks. Random, but seeded by the run, so the
 * same run plays the same way. Someone may also be sent somewhere by whoever watches. Pure: it says who is to be where and
 * what they do there; office/crew.ts walks them and says who is free and who has got there. Work always wins: whoever is
 * not free any more has no place here at once.
 */
export type IdleAct = "coffee" | "eat" | "game" | "book" | "film" | "stretch";
/** What someone does standing at a corner (`book` in the reading chair is the desk's own). */
export type AwayAct = "arcade" | "foos" | "pong" | "brew" | "sip" | "reach" | "book" | "yawn" | "shrug" | "pass";
export type Agent = Exclude<OfficeWho, "owner" | "approver">;
/** Where an idle agent may be sent. */
export const PLACES = Object.keys(CORNERS) as Corner[];
/** `closed`: the cleaner is at work there. */
export type PlaceState = "open" | "taken" | "closed";

/** Each agent's own mix, so the room never moves in step (the v2 mockup: the Solution Architect watches films). */
export const IDLE_ACTS: Record<Agent, readonly IdleAct[]> = {
  planner: ["book", "coffee", "stretch"],
  architect: ["film", "coffee", "game"],
  designer: ["game", "coffee", "book"],
  builder: ["coffee", "stretch", "eat"],
  security: ["book", "film", "coffee"],
  qa: ["coffee", "eat", "book"],
};
const AGENTS = Object.keys(IDLE_ACTS) as Agent[];

/** Seconds: one activity; between two times away from the desk; before the first one after the office opens. */
export const STAY = [30, 60] as const, REST = [150, 300] as const, FIRST = [15, 90] as const;
/** How long the first of two players waits for the second. */
export const ALONE = 10;
const SHRUG = 1.4, YAWN = 3, READY = 0.5;
/** Two play here or nobody does. */
const DUO: ReadonlySet<Corner> = new Set(["foosball", "pingpong"]);
const PANTRY: ReadonlySet<Corner> = new Set(["coffee", "water"]);
/** Straight after handing work over (§12.12.7: "langsung ke sana, tidak kembali duduk dulu"), and how often. */
const PLAY: ReadonlySet<Corner> = new Set(["arcade", "foosball", "pingpong"]), PLAYS = 0.6;
/** How often the System Analyst's time away is a stroll. */
const STROLLS = 0.5;

/** `hold`: in their hand on the way there. `duo`: lasts as long as the game. */
interface Step { spot: Spot; act: AwayAct; for: number; hold?: "mug" | "book"; duo?: boolean }
interface Out { place: Corner | "stroll"; seat: number; steps: Step[]; i: number; at: number | null; seen: number; game: { from: number; until: number } | null }
interface Plan { rnd: () => number; free: boolean; act: IdleAct; until: number; rest: number; last: Out["place"] | null; out: Out | null; mug: boolean; eager: boolean }
/** `here`: they have got to where they are to be, turned to it or seated. `kept`: their desk is being looked at from close by. */
export interface Seen { free: boolean; here: boolean; kept?: boolean }

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** A small seeded generator (mulberry32): 0 to 1. */
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function createIdle() {
  const plans = new Map<Agent, Plan>();
  let now = 0, wet = false, roams = false;
  const between = (p: Plan, [a, b]: readonly [number, number]) => a + p.rnd() * (b - a);
  const pick = <X,>(p: Plan, l: readonly X[]): X => l[Math.floor(p.rnd() * l.length)]!;
  const settle = (w: Agent, p: Plan, act?: IdleAct) => { const all = IDLE_ACTS[w], next = all.filter((a) => a !== p.act); p.act = act ?? pick(p, next.length ? next : all); p.until = now + between(p, STAY); };
  const stepOf = (p: Plan | undefined): Step | null => p?.out?.steps[p.out.i] ?? null;
  const at = (place: Corner) => AGENTS.filter((w) => plans.get(w)?.out?.place === place);
  const mate = (w: Agent): Plan | null => { const o = plans.get(w)?.out, m = o && o.place !== "stroll" ? at(o.place).find((x) => x !== w) : undefined; const p = m && plans.get(m)!; return p && stepOf(p)?.duo ? p : null; };

  const stepsTo = (p: Plan, place: Out["place"], seat: number): Step[] => {
    if (place === "stroll") return [0, 1].map((n) => ({ spot: { kind: "stroll", n }, act: "pass", for: 0 }));
    const spot = (n: number): Spot => ({ kind: "corner", at: place, n });
    switch (place) {
      case "arcade": return [{ spot: spot(0), act: "arcade", for: between(p, STAY) }, { spot: spot(0), act: "yawn", for: YAWN }];
      case "foosball": case "pingpong": return [{ spot: spot(seat), act: place === "foosball" ? "foos" : "pong", for: between(p, STAY), duo: true }, { spot: spot(seat), act: "yawn", for: YAWN }];
      case "coffee": return [{ spot: spot(0), act: "brew", for: 3.2 }, { spot: spot(1), act: "sip", for: between(p, [12, 20]), hold: "mug" }];
      case "water": return [{ spot: spot(0), act: "brew", for: 2.4 }, { spot: spot(0), act: "sip", for: between(p, [7, 12]), hold: "mug" }];
      case "reading": return [{ spot: spot(1), act: "reach", for: 1.6 }, { spot: spot(0), act: "book", for: between(p, STAY), hold: "book" }, { spot: spot(1), act: "reach", for: 1.2, hold: "book" }];
    }
  };
  const go = (p: Plan, place: Out["place"], seat = 0) => { p.out = { place, seat, steps: stepsTo(p, place, seat), i: 0, at: null, seen: now, game: null }; p.last = place; p.eager = false; };
  /** Back to the desk: with the drink if they fetched one. */
  const home = (w: Agent, p: Plan) => {
    const drank = p.out && PANTRY.has(p.out.place as Corner) && p.out.i > 0;
    p.mug = !!drank; p.out = null; p.rest = now + between(p, REST);
    settle(w, p, drank ? "coffee" : undefined);
  };
  const next = (w: Agent, p: Plan) => { const o = p.out!; if (o.i + 1 >= o.steps.length) return home(w, p); o.i++; o.at = null; o.game = null; };

  const stateOf = (w: Agent, place: Corner): PlaceState => {
    if (wet && PANTRY.has(place)) return "closed";
    return at(place).filter((x) => x !== w).length < (DUO.has(place) ? 2 : 1) ? "open" : "taken";
  };
  /** A place of their own choosing: nobody there or on the way; for two, only with someone else who has the time. */
  const choose = (w: Agent, p: Plan, ready: (x: Agent) => boolean) => {
    const only = p.eager;
    p.eager = false;
    if (w === "planner" && !only && p.last !== "stroll" && p.rnd() < STROLLS) return go(p, "stroll");
    const mates = AGENTS.filter((x) => x !== w && ready(x));
    const open = PLACES.filter((x) => (!only || PLAY.has(x)) && x !== p.last && !at(x).length && stateOf(w, x) === "open" && (!DUO.has(x) || mates.length > 0));
    if (!open.length) return;
    const place = pick(p, open);
    go(p, place, 0);
    if (DUO.has(place)) go(plans.get(pick(p, mates))!, place, 1);
  };

  return {
    /** Another run, or the office just opened: everyone at their desk. `seed`: the run; null: nobody leaves their desk. */
    reset(seed: string | null, t: number) {
      now = t; roams = seed !== null; plans.clear();
      for (const w of AGENTS) {
        const p: Plan = { rnd: rng(hash(`${seed}:${w}`)), free: false, act: IDLE_ACTS[w][0]!, until: 0, rest: 0, last: null, out: null, mug: false, eager: false };
        plans.set(w, p);
        p.act = pick(p, IDLE_ACTS[w]);
        // The first change comes at another moment for each of them.
        p.until = t + p.rnd() * STAY[1];
        p.rest = t + between(p, FIRST);
      }
    },
    /** `cleaning`: the cleaner is on the way to the dispenser or at work there: nobody goes to the pantry, whoever is on the
     * way or at the dispenser leaves, whoever stands at the bar stays until the floor is dry. */
    tick(t: number, see: (w: Agent) => Seen, cleaning = false) {
      now = t; wet = cleaning;
      // Asked one by one: someone picked as a partner a moment ago has not got there yet.
      for (const [w, p] of plans) {
        const s = see(w);
        if (!s.free) { if (p.out) p.rest = now + between(p, REST); p.out = null; p.mug = false; p.free = false; continue; }
        if (!p.free) { p.free = true; settle(w, p); }
        const o = p.out, step = stepOf(p);
        if (!o || !step) {
          if (s.here) p.mug = false;
          if (now < p.until && !p.eager) continue;
          const ready = (x: Agent) => { const q = plans.get(x)!, y = see(x); return y.free && !y.kept && y.here && !q.out && now >= q.rest; };
          if (roams && !s.kept && now >= p.rest) choose(w, p, ready);
          p.eager = false;
          if (!p.out && now >= p.until) settle(w, p);
          continue;
        }
        if (s.kept) { home(w, p); continue; }
        if (wet && PANTRY.has(o.place as Corner)) { if (o.place === "water" || o.i === 0) { home(w, p); continue; } o.at = s.here ? now : null; continue; }
        if (!s.here) continue;
        o.at ??= now;
        if (!step.duo) { if (now - o.at >= step.for) next(w, p); continue; }
        const m = mate(w);
        if (o.game) { if (now >= o.game.until || !m?.out?.game) next(w, p); continue; }
        if (m?.out && m.out.at !== null) { m.out.game = o.game = { from: now + READY, until: now + READY + step.for }; continue; }
        // Their partner is on the way; without one they wait a little, shrug and go.
        if (m) o.seen = now;
        else if (now - Math.max(o.at, o.seen) >= ALONE) { o.steps = [{ spot: step.spot, act: "shrug", for: SHRUG }]; o.i = 0; o.at = now; }
      }
    },
    /** They have just handed work over: they may go and play straight from there. */
    passed(w: Agent) { const p = plans.get(w); if (p && roams && now >= p.rest && p.rnd() < PLAYS) p.eager = true; },
    /** Where they are to be; null: at their desk. */
    spot: (w: Agent): Spot | null => stepOf(plans.get(w))?.spot ?? null,
    /** The corner they are at or on the way to (`stroll` too), for words and rings; null: their desk. */
    place: (w: Agent): Out["place"] | null => plans.get(w)?.out?.place ?? null,
    /** At their desk. */
    desk: (w: Agent): IdleAct => plans.get(w)?.act ?? "stretch",
    /** At the corner, since when, and since when the game for two is on (null: waiting). */
    away(w: Agent): { act: AwayAct; since: number; game: number | null; seat: number } | null {
      const o = plans.get(w)?.out, s = stepOf(plans.get(w));
      return o && s ? { act: s.act, since: o.at ?? now, game: o.game && now >= o.game.from ? o.game.from : null, seat: o.seat } : null;
    },
    /** In their hand while they walk. */
    holds: (w: Agent): "mug" | "book" | null => { const p = plans.get(w); return stepOf(p)?.hold ?? (p?.mug ? "mug" : null); },
    /** Whether `w` could be sent there now. */
    state: stateOf,
    /** Sent by whoever watches (dragged there, or the card's menu); null: back to the desk. False: not now. */
    send(w: Agent, place: Corner | null): boolean {
      const p = plans.get(w);
      if (!p?.free) return false;
      if (!place) { if (p.out) home(w, p); return true; }
      if (p.out?.place === place) return true;
      if (stateOf(w, place) !== "open") return false;
      const other = at(place).find((x) => x !== w), seat = other && plans.get(other)!.out!.seat === 0 ? 1 : 0;
      go(p, place, seat);
      return true;
    },
  };
}
export type Idle = ReturnType<typeof createIdle>;
