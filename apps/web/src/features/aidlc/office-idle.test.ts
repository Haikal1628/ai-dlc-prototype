import { describe, expect, it } from "vitest";
import { ALONE, IDLE_ACTS, PLACES, STAY, createIdle, type Agent, type Seen } from "./office-idle";
import { CORNERS, DESKS } from "./office-layout";

/** What idle agents do (PRD §12.12.7, §12.12.7a). A walk takes `WALK` seconds here; the real one is the crew's. */
const agents = Object.keys(DESKS) as Agent[], DT = 0.25, WALK = 8;
function room(seed: string | null = "#3 Add a due date", start = 0) {
  const idle = createIdle(), busy = new Set<Agent>(), kept = new Set<Agent>();
  const goal = new Map<Agent, string>(), left = new Map<Agent, number>();
  let t = start, wet = false;
  idle.reset(seed, t);
  const see = (w: Agent): Seen => ({ free: !busy.has(w), here: JSON.stringify(idle.spot(w)) === (goal.get(w) ?? "null") && (left.get(w) ?? 0) <= 0, kept: kept.has(w) });
  const step = () => {
    t += DT;
    idle.tick(t, see, wet);
    for (const w of agents) {
      const to = JSON.stringify(idle.spot(w));
      if (to !== (goal.get(w) ?? "null")) { goal.set(w, to); left.set(w, WALK); } else left.set(w, Math.max(0, (left.get(w) ?? 0) - DT));
    }
  };
  return { idle, busy, kept, step, now: () => t, wet: (on: boolean) => { wet = on; }, run(secs: number, each?: () => void) { for (let i = 0; i < secs / DT; i++) { step(); each?.(); } } };
}
/** Each time away from the desk in `secs` seconds: who, where, from when to when. */
function watch(o: ReturnType<typeof room>, secs: number) {
  const trips: { w: Agent; place: string; from: number; to: number }[] = [], open = new Map<Agent, { place: string; from: number }>();
  o.run(secs, () => {
    for (const w of agents) {
      const place = o.idle.place(w), on = open.get(w);
      if (on && on.place !== place) { trips.push({ w, place: on.place, from: on.from, to: o.now() }); open.delete(w); }
      if (place && !open.has(w)) open.set(w, { place, from: o.now() });
    }
  });
  return trips;
}

describe("idle agents: random, but by the rules (PRD 12.12.7)", () => {
  it("every agent has more than one activity from the approved list, and stays with one for 30 to 60 seconds", () => {
    const approved = new Set(["coffee", "eat", "game", "book", "film", "stretch"]);
    for (const a of agents) { expect(new Set(IDLE_ACTS[a]).size).toBeGreaterThan(1); for (const x of IDLE_ACTS[a]) expect(approved.has(x)).toBe(true); }
    const o = room(null), last = new Map<Agent, { act: string; at: number }>(), stays: number[] = [];
    o.run(600, () => { for (const w of agents) { const act = o.idle.desk(w), l = last.get(w); if (l?.act === act) continue; if (l && l.at > STAY[1]) stays.push(o.now() - l.at); last.set(w, { act, at: o.now() }); } });
    expect(stays.length).toBeGreaterThan(20);
    for (const s of stays) { expect(s).toBeGreaterThanOrEqual(STAY[0] - DT); expect(s).toBeLessThanOrEqual(STAY[1] + DT); }
  });

  it("the room never does one thing in step", () => {
    const o = room(null);
    o.run(300, () => expect(new Set(agents.map((w) => o.idle.desk(w))).size).toBeGreaterThan(1));
  });

  it("the same run plays the same way again; another run another way", () => {
    const seen = (seed: string) => watch(room(seed), 1200).map((x) => `${x.w}>${x.place}@${x.from}`);
    expect(seen("#3")).toEqual(seen("#3"));
    expect(seen("#3")).not.toEqual(seen("#4"));
  });

  it("someone leaves the desk soon after the office opens, and nobody more than once in a few minutes", () => {
    for (const seed of ["a", "b", "c", "d"]) {
      const trips = watch(room(seed), 1800);
      expect(Math.min(...trips.map((x) => x.from))).toBeLessThan(150);
      for (const w of agents) {
        const mine = trips.filter((x) => x.w === w);
        for (let i = 1; i < mine.length; i++) expect(mine[i]!.from - mine[i - 1]!.to, `${w} ${seed}`).toBeGreaterThanOrEqual(150 - DT);
      }
      // The desk stays the main thing to do.
      const away = trips.reduce((n, x) => n + x.to - x.from, 0);
      expect(away / (1800 * agents.length)).toBeLessThan(0.4);
    }
  });

  it("every corner gets its visitors in time, the System Analyst strolls, and only they do", () => {
    const trips = ["a", "b", "c", "d", "e"].flatMap((s) => watch(room(s), 1800));
    expect(new Set(trips.map((x) => x.place))).toEqual(new Set([...PLACES, "stroll"]));
    expect(new Set(trips.filter((x) => x.place === "stroll").map((x) => x.w))).toEqual(new Set(["planner"]));
  });

  it("one at a time at the arcade, the machine, the dispenser and the armchair; two at the foosball and table tennis, opposite each other", () => {
    // One expect over what went wrong: one for each place at each step was some hundred thousand, over the time limit on a busy machine.
    const wrong: string[] = [];
    for (const seed of ["a", "b", "c"]) {
      const o = room(seed);
      o.run(1800, () => {
        for (const p of PLACES) {
          const there = agents.filter((w) => o.idle.place(w) === p), most = p === "foosball" || p === "pingpong" ? 2 : 1;
          if (there.length > most) wrong.push(`${seed} ${o.now()}: ${there.join(", ")} at the ${p}`);
          if (there.length > 1 && new Set(there.map((w) => JSON.stringify(o.idle.spot(w)))).size < there.length) wrong.push(`${seed} ${o.now()}: ${there.join(", ")} on one spot of the ${p}`);
        }
        for (const w of agents) if (o.idle.away(w)?.game && !agents.some((x) => x !== w && o.idle.place(x) === o.idle.place(w) && o.idle.away(x)?.game === o.idle.away(w)!.game)) wrong.push(`${seed} ${o.now()}: ${w} plays alone`);
      });
    }
    expect(wrong).toEqual([]);
  });

  it("a game for two needs two with the time: with one idle agent the tables stay empty", () => {
    const o = room("a");
    for (const w of agents) if (w !== "qa") o.busy.add(w);
    expect(watch(o, 3600).filter((x) => x.place === "foosball" || x.place === "pingpong")).toEqual([]);
  });

  it("after a game or the arcade: a stretch there, then the desk; from the pantry with the mug, which they drink at the desk", () => {
    const o = room(null);
    o.step();
    expect(o.idle.send("builder", "arcade")).toBe(true);
    const acts: string[] = [];
    o.run(120, () => { const a = o.idle.away("builder")?.act; if (a && acts.at(-1) !== a) acts.push(a); });
    expect(acts).toEqual(["arcade", "yawn"]);
    expect(o.idle.spot("builder")).toBeNull();
    expect(o.idle.send("builder", "coffee")).toBe(true);
    while (o.idle.spot("builder")) o.step();
    expect(o.idle.holds("builder")).toBe("mug");
    expect(o.idle.desk("builder")).toBe("coffee");
    o.run(WALK + 1);
    expect(o.idle.holds("builder")).toBeNull();
  });
});

describe("work always wins", () => {
  it("given a task they have no place away from the desk at once; the one they played with stretches and goes back", () => {
    const o = room(null);
    o.step();
    o.idle.send("builder", "pingpong"); o.idle.send("qa", "pingpong");
    o.run(WALK + 3);
    expect(o.idle.away("qa")!.game).not.toBeNull();
    o.busy.add("builder"); o.step(); o.step();
    expect(o.idle.spot("builder")).toBeNull();
    expect(o.idle.send("builder", "arcade")).toBe(false);
    expect(o.idle.away("qa")!.act).toBe("yawn");
    o.run(WALK);
    expect(o.idle.spot("qa")).toBeNull();
  });

  it("straight from handing work over to a game, now and then, and only to play", () => {
    let went = 0;
    for (let i = 0; i < 40; i++) {
      const o = room(`run ${i}`);
      for (const w of agents) if (w !== "architect" && w !== "qa") o.busy.add(w);
      o.busy.add("architect"); o.run(100);
      o.busy.delete("architect"); o.idle.passed("architect"); o.step();
      const place = o.idle.place("architect");
      if (!place) continue;
      went++;
      expect(["arcade", "foosball", "pingpong"]).toContain(place);
    }
    expect(went).toBeGreaterThan(10);
    expect(went).toBeLessThan(35);
  });

  it("whoever's desk is being looked at stays at it, or comes back", () => {
    const o = room(null);
    o.step();
    o.idle.send("qa", "reading");
    o.run(4);
    o.kept.add("qa"); o.step();
    expect(o.idle.spot("qa")).toBeNull();
  });

  it("without a run to seed it nobody leaves the desk by themselves", () => expect(watch(room(null), 1200)).toEqual([]));
});

describe("sent by whoever watches (PRD 12.12.7a)", () => {
  it("any corner that is free, and back to the desk; one taken by someone else is refused", () => {
    for (const p of PLACES) {
      const o = room(null);
      o.step();
      expect(o.idle.state("qa", p)).toBe("open");
      expect(o.idle.send("qa", p)).toBe(true);
      expect(o.idle.spot("qa")).toMatchObject({ kind: "corner", at: p });
      const duo = CORNERS[p].spots.length === 2 && (p === "foosball" || p === "pingpong");
      expect(o.idle.state("builder", p)).toBe(duo ? "open" : "taken");
      expect(o.idle.send("builder", p)).toBe(duo);
      if (duo) { expect(o.idle.spot("builder")).not.toEqual(o.idle.spot("qa")); expect(o.idle.send("security", p)).toBe(false); }
      expect(o.idle.send("qa", null)).toBe(true);
      expect(o.idle.spot("qa")).toBeNull();
    }
  });

  it("alone at a table for two they wait ten seconds for the second player, shrug, and go back", () => {
    const o = room(null);
    o.step();
    o.idle.send("qa", "foosball");
    o.run(WALK + 1);
    const from = o.now();
    while (o.idle.away("qa")?.act === "foos") { expect(o.idle.away("qa")!.game).toBeNull(); o.step(); }
    expect(o.now() - from).toBeGreaterThan(ALONE - 2);
    expect(o.now() - from).toBeLessThanOrEqual(ALONE + 1);
    expect(o.idle.away("qa")!.act).toBe("shrug");
    o.run(3);
    expect(o.idle.spot("qa")).toBeNull();
  });

  it("a second player on the way is waited for, however long the walk; then they play and stop together", () => {
    const o = room(null);
    o.step();
    o.idle.send("qa", "pingpong");
    o.run(WALK + ALONE - 1);
    o.idle.send("builder", "pingpong");
    o.run(WALK + 2);
    expect(o.idle.away("qa")!.game).not.toBeNull();
    expect(o.idle.away("qa")!.game).toBe(o.idle.away("builder")!.game);
    while (o.idle.away("qa")?.act === "pong") o.step();
    o.step();
    expect(o.idle.away("builder")?.act).toBe("yawn");
  });

  it("while the cleaner mops: nobody goes to the pantry, whoever is on the way or at the dispenser leaves, whoever drinks at the bar stays until it is dry", () => {
    const o = room(null);
    o.step();
    o.idle.send("qa", "coffee"); o.idle.send("builder", "water");
    o.run(WALK + 4 + WALK);
    expect(o.idle.away("qa")!.act).toBe("sip");
    o.wet(true); o.step();
    expect(o.idle.spot("builder")).toBeNull();
    expect(o.idle.state("security", "coffee")).toBe("closed");
    expect(o.idle.send("security", "water")).toBe(false);
    o.run(40);
    expect(o.idle.away("qa")!.act).toBe("sip");
    o.wet(false); o.run(25);
    expect(o.idle.spot("qa")).toBeNull();
    o.idle.send("security", "coffee"); o.step();
    o.wet(true); o.step();
    expect(o.idle.spot("security")).toBeNull();
  });
});
