import { describe, expect, it } from "vitest";
import { officeFocus, pickAuto, pickNext, pickOf, pickRun, pickTop, urgentOf, PICK_START } from "./office-focus";
import { officeRowShown } from "./office-screen";
import { restScene, OFFICE_WHO } from "./office-model";

const card = (runId: string, gate: "g1" | "g2" | "answer" | "parked", waitingMs: number, o: { blocker?: boolean; projectId?: string } = {}) =>
  ({ runId, spaceId: "s", projectId: o.projectId ?? "p", gate, waitingMs, blocker: o.blocker ?? true });
const row = (id: string, updatedAt: number, risk: string | null, projectId = "p") => ({ id, spaceId: "s", projectId, updatedAt: new Date(updatedAt).toISOString(), risk });

describe("the run the sidebar's View in 3D opens (PRD 0.93, §12.12.5)", () => {
  it("decisions first (parked, then final approval, plan approval, a blocking question; the longest wait first), then high risk running, then the newest", () => {
    const order = officeFocus({
      cards: [card("g1-old", "g1", 9_000), card("g2", "g2", 10), card("ask", "answer", 99_000), card("parked", "parked", 5), card("g1-new", "g1", 100), card("ask-soft", "answer", 50_000, { blocker: false })],
      running: [row("old", 1_000, "Low"), row("risky", 500, "High"), row("new", 3_000, null), row("g2", 4_000, "High")],
      project: null,
    }).map((x) => x.runId);
    expect(order).toEqual(["parked", "g2", "g1-old", "g1-new", "ask", "risky", "new", "old", "ask-soft"]);
  });
  it("stays inside the project picker's scope", () => {
    const order = officeFocus({ cards: [card("a", "g1", 1, { projectId: "other" }), card("b", "g2", 1)], running: [row("c", 1, null, "other"), row("d", 1, null)], project: "p" });
    expect(order.map((x) => x.runId)).toEqual(["b", "d"]);
  });
  it("is empty when no run is active, and the office then rests", () => {
    expect(officeFocus({ cards: [], running: [], project: null })).toEqual([]);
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
  it("a run chosen by name in the menu holds until the viewer goes back to automatic; one that has ended changes nothing", () => {
    const ids = ["a", "b", "c"], picked = pickRun(pickOf(PICK_START, ids), ids, "c");
    expect(picked).toEqual({ shown: "c", manual: true, seenTop: "a" });
    expect(pickOf(picked, ids).shown).toBe("c");
    expect(pickAuto(picked, ids)).toMatchObject({ shown: "a", manual: false });
    expect(pickRun(pickOf(PICK_START, ids), ids, "gone").shown).toBe("a");
  });
  it("starts on the most urgent run, automatic", () => {
    expect(pickOf(PICK_START, ["a", "b", "c"])).toEqual({ shown: "a", manual: false, seenTop: "a" });
    expect(pickOf(PICK_START, [])).toEqual(PICK_START);
  });
  it("Next run is a manual pick that holds until Back to automatic", () => {
    let p = pickOf(PICK_START, ["a", "b", "c"]);
    p = pickNext(p, ["a", "b", "c"]);
    expect(p).toMatchObject({ shown: "b", manual: true });
    expect(pickOf(p, ["a", "b", "c"]).shown).toBe("b");
    expect(pickNext(pickNext(p, ["a", "b", "c"]), ["a", "b", "c"]).shown).toBe("a");
    expect(pickAuto(p, ["a", "b", "c"])).toEqual({ shown: "a", manual: false, seenTop: "a" });
  });
  it("a run that becomes more urgent shows a notice, never a jump", () => {
    const p = pickOf(PICK_START, ["a", "b"]);
    const later = ["c", "a", "b"]; // c just reached final approval
    expect(pickOf(p, later).shown).toBe("a");
    expect(urgentOf(pickOf(p, later), later)).toBe("c");
    expect(urgentOf(p, ["a", "b"])).toBeNull();
    // Show it: the office moves to it, automatic again, the notice goes
    const shown = pickTop(pickOf(p, later), later);
    expect(shown).toEqual({ shown: "c", manual: false, seenTop: "c" });
    expect(urgentOf(shown, later)).toBeNull();
  });
  it("a manual pick of a calmer run gets no notice for the order it was picked in, only for a new top", () => {
    const p = pickNext(pickOf(PICK_START, ["a", "b"]), ["a", "b"]);
    expect(urgentOf(p, ["a", "b"])).toBeNull();
    expect(urgentOf(p, ["z", "a", "b"])).toBe("z");
  });
  it("when the run on screen ends, the office goes back to the most urgent one", () => {
    const p = pickNext(pickOf(PICK_START, ["a", "b"]), ["a", "b"]);
    expect(pickOf(p, ["a"])).toEqual({ shown: "a", manual: false, seenTop: "a" });
    expect(pickOf(p, [])).toEqual(PICK_START);
  });
});
