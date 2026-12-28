import { describe, expect, it } from "vitest";
import { officeFocus, pickAuto, pickNext, pickOf, pickRun, urgentOf, walkOf, PICK_START, type FocusRun } from "./office-focus";
import { officeRowShown } from "./office-screen";
import { restScene, OFFICE_WHO } from "./office-model";

const card = (runId: string, gate: "g1" | "g2" | "answer" | "parked", waitingMs: number, o: { blocker?: boolean; projectId?: string } = {}) =>
  ({ runId, spaceId: "s", projectId: o.projectId ?? "p", gate, waitingMs, blocker: o.blocker ?? true });
const row = (id: string, updatedAt: number, risk: string | null, projectId = "p", waitingOn: string | null = null) => ({ id, spaceId: "s", projectId, updatedAt: new Date(updatedAt).toISOString(), risk, waitingOn });

describe("the run the sidebar's View in 3D opens (PRD 0.93, §12.12.5)", () => {
  it("decisions first (parked, then final approval, plan approval, a blocking question; the longest wait first), then high risk running, then the newest", () => {
    const order = officeFocus({
      cards: [card("g1-old", "g1", 9_000), card("g2", "g2", 10), card("ask", "answer", 99_000), card("parked", "parked", 5), card("g1-new", "g1", 100), card("ask-soft", "answer", 50_000, { blocker: false })],
      active: [row("old", 1_000, "Low"), row("risky", 500, "High"), row("new", 3_000, null), row("g2", 4_000, "High")],
      project: null,
    }).map((x) => x.runId);
    expect(order).toEqual(["parked", "g2", "g1-old", "g1-new", "ask", "risky", "new", "old", "ask-soft"]);
  });
  it("a run that waits for somebody else is active too, with the others and not before them, whatever its risk", () => {
    const order = officeFocus({ cards: [], active: [row("theirs", 9_000, "High", "p", "Owner"), row("risky", 1_000, "High"), row("new", 10_000, null)], project: null });
    expect(order.map((x) => x.runId)).toEqual(["risky", "new", "theirs"]);
  });
  it("stays inside the project picker's scope", () => {
    const order = officeFocus({ cards: [card("a", "g1", 1, { projectId: "other" }), card("b", "g2", 1)], active: [row("c", 1, null, "other"), row("d", 1, null)], project: "p" });
    expect(order.map((x) => x.runId)).toEqual(["b", "d"]);
  });
  it("is empty when no run is active, and the office then rests", () => {
    expect(officeFocus({ cards: [], active: [], project: null })).toEqual([]);
    const s = restScene();
    expect(s.stage).toBe("rest");
    expect(s.chair).toBeNull();
    for (const w of OFFICE_WHO) expect(s.who[w].doing, w).toBe(w === "owner" || w === "approver" ? "idle" : "idle");
    expect(s.who.owner.place).toBe("out");
    expect(s.who.builder.place).toBe("desk");
  });
  it("the row shows for everyone who may view runs: anyone with a project", () => {
    expect(officeRowShown([])).toBe(false);
    expect(officeRowShown([{ id: "p" }])).toBe(true);
  });
});

describe("which run the office shows, and when it changes (§12.12.5)", () => {
  const run = (runId: string, tier = 5): FocusRun => ({ runId, spaceId: "s", name: runId, title: runId, tier });
  const a = run("a"), b = run("b"), c = run("c"), abc = [a, b, c];
  const start = (runs: readonly FocusRun[]) => pickOf(PICK_START, runs);
  it("a run chosen by name in the menu holds until the viewer goes back to automatic; one that has ended changes nothing", () => {
    const picked = pickRun(start(abc), abc, "c");
    expect(picked).toEqual({ shown: c, manual: true, seenTop: a });
    expect(pickOf(picked, abc)).toBe(picked);
    expect(pickAuto(abc)).toMatchObject({ shown: a, manual: false });
    expect(pickRun(start(abc), abc, "gone").shown).toBe(a);
  });
  it("starts on the most urgent run, automatic; with none active it stays at the start, however often it is asked", () => {
    expect(start(abc)).toEqual({ shown: a, manual: false, seenTop: a });
    expect(start([])).toBe(PICK_START);
  });
  it("Next run is a manual pick that holds until Back to automatic, round all of them", () => {
    let p = pickNext(start(abc), abc);
    expect(p).toMatchObject({ shown: b, manual: true });
    expect(pickOf(p, abc)).toBe(p);
    p = pickNext(pickNext(p, abc), abc);
    expect(p.shown).toBe(a);
  });
  it("an event on another run puts that one first; the office stays where it is and says nothing: it is newer, not more urgent", () => {
    const p = start([a, b]), later = [b, a];
    expect(pickOf(p, later).shown).toBe(a);
    expect(urgentOf(p, later)).toBeNull();
  });
  it("a run that becomes more urgent shows a notice, never a jump", () => {
    const p = start([a, b]), g2 = run("b", 1), later = [g2, a];
    expect(pickOf(p, later).shown).toBe(a);
    expect(urgentOf(p, later)).toBe(g2);
    // Show it: the office moves to it, automatic again, the notice goes
    const shown = pickAuto(later);
    expect(shown).toEqual({ shown: g2, manual: false, seenTop: g2 });
    expect(urgentOf(shown, later)).toBeNull();
  });
  it("no notice for one as urgent as the run on screen, even ahead of it", () => {
    const mine = run("a", 1);
    expect(urgentOf(start([mine, b]), [run("c", 1), mine, b])).toBeNull();
  });
  it("a manual pick of a calmer run gets no notice for the order it was picked in, only for a new or a more pressing top", () => {
    const g1 = run("a", 2), p = pickNext(start([g1, b]), [g1, b]);
    expect(urgentOf(p, [g1, b])).toBeNull();
    expect(urgentOf(p, [run("z", 2), g1, b])?.runId).toBe("z");
    expect(urgentOf(p, [run("a", 0), b])?.runId).toBe("a");
  });
  it("a run that ends stays on screen until the viewer moves on, and Next run then goes to the active ones only", () => {
    const p = start([a, b]);
    expect(pickOf(p, [b]).shown).toBe(a);
    expect(walkOf(p, [b])).toEqual([a, b]);
    expect(urgentOf(p, [b])).toBeNull();
    const next = pickNext(p, [b]);
    expect(next.shown).toBe(b);
    expect(walkOf(next, [b])).toEqual([b]);
    // The last one: nothing to go on to, and it still doesn't say that no run is active.
    expect(pickOf(p, []).shown).toBe(a);
  });
});
