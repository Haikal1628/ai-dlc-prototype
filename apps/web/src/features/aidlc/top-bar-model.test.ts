import { describe, expect, it } from "vitest";
import { AidlcRequestListQuery } from "@starterkit/shared/contracts/aidlc";
import { AIDLC_REQUEST_SPEC } from "@/lib/shared/queries";
import { readTable, tableRequest } from "@/lib/shared/table-state";
import { NOW_HREF, cardRole, held, killRow, nowCounts, picked, stopLines, type BarProject } from "./top-bar-model";

const A = "01a28217-1011-7507-86f1-57993128176c", B = "01a28217-1011-7507-86f1-57993128176d";
const p = (id: string, o: Partial<BarProject> = {}): BarProject => ({ id, name: id === A ? "Tasks app" : "Invoice portal", roles: [], live: false, kill: null, running: 0, ...o });

describe("the AI-DLC top bar (PRD 12.4 Bar atas)", () => {
  it("picker: the remembered project while the viewer still has it, else All projects", () => {
    expect(picked([p(A), p(B)], B)).toBe(B);
    expect(picked([p(A)], B)).toBeNull();
    expect(picked([p(A)], null)).toBeNull();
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
  const ids = (r: ReturnType<typeof killRow>) => r && { targets: r.targets.map((x) => x.id), org: r.org, held: r.held, turnOn: r.turnOn && { org: r.turnOn.org, projects: r.turnOn.projects.map((x) => x.id) } };
  const s = { at: "2026-12-18T12:52:00.000Z", byName: "Ana", reason: "x" };
  it("Q61: the projects a person may stop, whatever the picker says; a Member, Approver or Observer sees no row", () => {
    const rows = [p(A, { roles: ["Admin"] }), p(B, { roles: ["Requester"] }), p("c", { roles: ["Owner"] })];
    for (const picker of [null, A, B]) expect(ids(killRow(rows, picker))).toEqual({ targets: [A, "c"], org: false, held: false, turnOn: { org: false, projects: [A, "c"] } });
    for (const role of ["Requester", "Approver", "Observer"]) expect(killRow([p(A, { roles: [role] })], A)).toBeNull();
  });
  it("AI stopped (held): once every one is stopped, or the picked one is, whose Turn on lifts that one; else Stop AI stays", () => {
    const rows = [p(A, { roles: ["Owner"], kill: k("Ana", "x") }), p(B, { roles: ["Owner"] })];
    expect(killRow(rows, null)!.held).toBe(false);
    expect(killRow(rows, B)!.held).toBe(false);
    expect(ids(killRow(rows, A))).toMatchObject({ held: true, turnOn: { org: false, projects: [A] } });
    expect(ids(killRow(rows.map((x) => ({ ...x, kill: s })), null))).toMatchObject({ held: true, turnOn: { org: false, projects: [A, B] } });
  });
  it("Q4: an app Admin may stop every project, even ones they hold no role in, and lifts the organisation's switch with All projects", () => {
    const off = { on: false, canChange: true }, on = { on: true, canChange: true };
    expect(ids(killRow([p(A), p(B, { roles: ["Owner"] })], null, off))).toMatchObject({ targets: [A, B], org: true, held: false });
    const stopped = [p(A, { kill: s }), p(B, { kill: s })];
    expect(ids(killRow(stopped, null, on))).toMatchObject({ held: true, turnOn: { org: true, projects: [A, B] } });
    // Stopped one by one, the organisation's switch is off: each project's own is lifted.
    expect(ids(killRow(stopped, null, off))).toMatchObject({ held: true, turnOn: { org: false, projects: [A, B] } });
    expect(killRow(stopped, A, on)!.turnOn).toBeNull();
  });
  it("Q4: while the organisation's switch is on, someone who can't change it sees AI stopped and no Turn on", () => {
    const on = { on: true, canChange: false };
    for (const picker of [A, null]) expect(killRow([p(A, { roles: ["Owner"], kill: s })], picker, on)).toMatchObject({ held: true, turnOn: null, org: false });
  });
  it("NOW reads Held, for everyone, while every project in the picker's scope is stopped", () => {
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
