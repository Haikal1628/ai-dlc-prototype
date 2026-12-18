import { describe, expect, it } from "vitest";
import { barMode, cardRole, nowCounts, picked, stopped, type BarProject } from "./top-bar-model";

const A = "01a28217-1011-7507-86f1-57993128176c", B = "01a28217-1011-7507-86f1-57993128176d";
const p = (id: string, o: Partial<BarProject> = {}): BarProject => ({ id, name: id === A ? "Tasks app" : "Invoice portal", roles: [], live: false, kill: null, ...o });

describe("the AI-DLC top bar (PRD 12.4 Bar atas)", () => {
  it("picker: the remembered project while the viewer still has it, else All projects", () => {
    expect(picked([p(A), p(B)], B)).toBe(B);
    expect(picked([p(A)], B)).toBeNull();
    expect(picked([p(A)], null)).toBeNull();
  });

  it("mode: one project reads its own; All projects reads Live if any project is live, else Practice (design ruling)", () => {
    expect(barMode([p(A), p(B, { live: true })], A)).toBe("practice");
    expect(barMode([p(A), p(B, { live: true })], B)).toBe("live");
    expect(barMode([p(A), p(B, { live: true })], null)).toBe("live");
    expect(barMode([p(A), p(B)], null)).toBe("practice");
    expect(barMode([], null)).toBe("practice");
  });

  it("kill switch banner: the stopped projects in the picker's scope, by name, with who and when", () => {
    const kill = { at: "2026-12-17T07:02:00.000Z", byName: "Rina Hartono" };
    const list = [p(A, { kill }), p(B)];
    expect(stopped(list, null)).toEqual([{ id: A, name: "Tasks app", ...kill }]);
    expect(stopped(list, B)).toEqual([]);
    expect(stopped(list, A)).toHaveLength(1);
    // Less text (PRD 0.57): on that project's own page its banner (with the reason) says it; the bar leaves it out.
    expect(stopped(list, null, A)).toEqual([]);
    expect(stopped(list, null, B)).toHaveLength(1);
  });

  it("name card: the viewer's highest AI-DLC role across their projects, else none (the account's own roles show then)", () => {
    expect(cardRole([p(A, { roles: ["Approver"] }), p(B, { roles: ["Requester", "Owner"] })])).toBe("Owner");
    expect(cardRole([p(A, { roles: ["Observer"] }), p(B, { roles: ["Admin"] })])).toBe("Admin");
    expect(cardRole([p(A)])).toBeNull();
  });
});

describe("New request blocked (decision 33 step 3c): the reason as a visible grey line", () => {
  it("loading: blocked with no line; no role: the short line visible and the full reason on the button; a role: open", async () => {
    const { newRequestBlock } = await import("./top-bar-model");
    expect(newRequestBlock(false, 0)).toEqual({ reason: "bar.newLoading", line: null });
    expect(newRequestBlock(true, 0)).toEqual({ reason: "bar.newNoRole", line: "bar.newNoRoleLine" });
    expect(newRequestBlock(true, 2)).toEqual({ reason: null, line: null });
  });
});

describe("Sidebar v4 NOW (PRD 0.83)", () => {
  it("running counts agents at work and runs waiting on a person (the dot chart's rule), paused the parked runs, queued from the Runs card", () => {
    const tiles = { runningByStage: { building: 2, qa: 1 }, waitingOnPeople: 3, parked: 1 };
    expect(nowCounts({ tiles, runs: { queued: 2 } })).toEqual({ running: 6, queued: 2, paused: 1 });
    expect(nowCounts(undefined)).toBeNull();
  });
});
