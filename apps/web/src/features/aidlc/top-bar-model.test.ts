import { describe, expect, it } from "vitest";
import { AidlcRequestListQuery } from "@starterkit/shared/contracts/aidlc";
import { AIDLC_REQUEST_SPEC } from "@/lib/shared/queries";
import { readTable, tableRequest } from "@/lib/shared/table-state";
import { NOW_HREF, barMode, cardRole, held, killRow, nowCounts, picked, stopLines, type BarProject } from "./top-bar-model";

const A = "01a28217-1011-7507-86f1-57993128176c", B = "01a28217-1011-7507-86f1-57993128176d";
const p = (id: string, o: Partial<BarProject> = {}): BarProject => ({ id, name: id === A ? "Tasks app" : "Invoice portal", roles: [], live: false, kill: null, running: 0, ...o });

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
  it("a Member whose Can send requests is off (PRD 4.3, 1.18): the PRD's reason, where the page's project or every project refuses", async () => {
    const { newRequestBlock } = await import("./top-bar-model");
    expect(newRequestBlock(true, 0, true)).toEqual({ reason: "bar.newNotAllowed", line: "bar.newNotAllowedLine" });
    expect(newRequestBlock(true, 2, true)).toEqual({ reason: "bar.newNotAllowed", line: "bar.newNotAllowedLine" });
    expect(newRequestBlock(false, 0, true)).toEqual({ reason: "bar.newLoading", line: null });
  });
  it("refused: the project the page shows (or the fix's) when the viewer has it, else every project of theirs refuses", async () => {
    const { requestRefused } = await import("./top-bar-model");
    const rows = [{ id: "a", canRequest: false }, { id: "b", canRequest: true }];
    expect(requestRefused(rows, "a")).toBe(true);
    expect(requestRefused(rows, "b")).toBe(false);
    expect(requestRefused(rows, null)).toBe(false);
    expect(requestRefused(rows, "gone")).toBe(false);
    expect(requestRefused([{ id: "a", canRequest: false }], null)).toBe(true);
    expect(requestRefused([], null)).toBe(false);
  });
});

describe("Sidebar v4 NOW (PRD 0.83)", () => {
  it("running counts agents at work and runs waiting on a person (the dot chart's rule), paused the parked runs, queued from the Runs card", () => {
    const tiles = { runningByStage: { building: 2, qa: 1 }, waitingOnPeople: 3, parked: 1 };
    expect(nowCounts({ tiles, runs: { queued: 2 } })).toEqual({ running: 6, queued: 2, paused: 1 });
    expect(nowCounts(undefined)).toBeNull();
  });
});

describe("the kill switch row in the sidebar (PRD 0.84)", () => {
  const k = (by: string, reason: string, at = "2026-12-18T12:52:00.000Z") => ({ at, byName: by, reason });
  it("an Admin with All projects stops every project they administer; the impact counts their running runs", () => {
    const r = killRow([p(A, { roles: ["Admin"], running: 2 }), p(B, { roles: ["Admin"], running: 1 }), p("c", { roles: ["Owner"], running: 4 })], null);
    expect(r).toEqual({ scope: "all", name: null, targets: [A, B], stopped: [], running: 3, held: false, every: false, org: false, canTurnOn: true });
    expect(killRow([p(A, { roles: ["Admin"] }), p(B, { roles: ["Admin", "Owner"] })], null)!.every).toBe(true);
  });
  it("a Product Owner sees it only when the picker names a project they own; a Member, Approver or Observer never", () => {
    expect(killRow([p(A, { roles: ["Owner"] })], null)).toBeNull();
    expect(killRow([p(A, { roles: ["Owner"], running: 1 })], A)).toEqual({ scope: "project", name: "Tasks app", targets: [A], stopped: [], running: 1, held: false, every: false, org: false, canTurnOn: true });
    for (const role of ["Requester", "Approver", "Observer"]) expect(killRow([p(A, { roles: [role] })], A)).toBeNull();
  });
  it("once every target is stopped the row turns into AI stopped (held); a partial stop still offers Stop AI", () => {
    const one = killRow([p(A, { roles: ["Admin"], kill: k("Ana", "x") }), p(B, { roles: ["Admin"] })], null)!;
    expect([one.held, one.stopped]).toEqual([false, [A]]);
    const all = killRow([p(A, { roles: ["Admin"], kill: k("Ana", "x") }), p(B, { roles: ["Admin"], kill: k("Ana", "x") })], null)!;
    expect([all.held, all.stopped]).toEqual([true, [A, B]]);
  });
  it("Q4: an app Admin with All projects uses the organisation's switch, over every project, even ones they hold no role in", () => {
    const off = { on: false, at: null, byName: null, reason: null, canChange: true };
    expect(killRow([p(A, { running: 2 }), p(B, { roles: ["Owner"], running: 1 })], null, off))
      .toEqual({ scope: "all", name: null, targets: [A, B], stopped: [], running: 3, held: false, every: true, org: true, canTurnOn: true });
    const s = { at: "2026-12-18T12:52:00.000Z", byName: "Ana", reason: "x" };
    const on = { ...off, on: true, at: s.at, byName: "Ana", reason: "x" };
    expect(killRow([p(A, { kill: s }), p(B, { kill: s })], null, on)).toMatchObject({ org: true, held: true, stopped: [A, B], canTurnOn: true });
    // With one project picked, the project's own switch, as before.
    expect(killRow([p(A, { roles: ["Owner"] })], A, off)).toMatchObject({ scope: "project", org: false });
  });
  it("Q4: while the organisation's switch is on, someone who can't change it sees AI stopped and no Turn on", () => {
    const s = { at: "2026-12-18T12:52:00.000Z", byName: "Ana", reason: "x" };
    const on = { on: true, at: s.at, byName: "Ana", reason: "x", canChange: false };
    expect(killRow([p(A, { roles: ["Owner"], kill: s })], A, on)).toMatchObject({ held: true, canTurnOn: false, org: false });
    expect(killRow([p(A, { roles: ["Admin"], kill: s })], null, on)).toMatchObject({ held: true, canTurnOn: false });
  });
  it("NOW reads Held, for everyone, while every project in the picker's scope is stopped", () => {
    const s = { at: "2026-12-18T12:52:00.000Z", byName: "Ana", reason: "x" };
    expect(held([p(A, { kill: s }), p(B)], null)).toBe(false);
    expect(held([p(A, { kill: s }), p(B, { kill: s })], null)).toBe(true);
    expect(held([p(A, { kill: s }), p(B)], A)).toBe(true);
    expect(held([], null)).toBe(false);
  });
  it("the thin line: one per stop (same person, reason and minute fold together), in the picker's scope, for everyone", () => {
    const lines = stopLines([p(A, { kill: k("Ana", "Wrong database") }), p(B, { kill: k("Ana", "Wrong database", "2026-12-18T12:52:30.000Z") }), p("c", { kill: k("Eko", "Cost") })], null);
    expect(lines).toEqual([{ byName: "Ana", at: "2026-12-18T12:52:00.000Z", reason: "Wrong database", projects: [A, B] }, { byName: "Eko", at: "2026-12-18T12:52:00.000Z", reason: "Cost", projects: ["c"] }]);
    expect(stopLines([p(A, { kill: k("Ana", "x") }), p(B)], B)).toEqual([]);
  });
});

describe("the sidebar's Now links (Sidebar v4)", () => {
  it("each opens a Requests URL the API's query contract accepts, read as the Requests page reads it", () => {
    const want = { running: ["running", "waiting"], queued: ["running"], paused: ["parked"] } as const;
    for (const [k, href] of Object.entries(NOW_HREF) as [keyof typeof NOW_HREF, string][]) {
      const url = new URL(href, "http://x");
      expect(url.pathname).toBe("/aidlc/requests");
      const state = readTable(url.searchParams, AIDLC_REQUEST_SPEC);
      const sent = new URL(tableRequest("/api/aidlc/requests", state, AIDLC_REQUEST_SPEC).url, "http://x").searchParams;
      const query = Object.fromEntries([...new Set(sent.keys())].map((key) => [key, sent.getAll(key).length > 1 ? sent.getAll(key) : sent.get(key)]));
      const parsed = AidlcRequestListQuery.safeParse(query);
      expect(parsed.success, `${k}: ${href}`).toBe(true);
      expect(parsed.data?.status).toEqual(want[k]);
      expect(parsed.data?.tab).toBe("all");
    }
  });
});
