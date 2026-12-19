import { describe, expect, it } from "vitest";
import { officeFocus } from "./office-focus";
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
