import { describe, expect, it } from "vitest";
import { AidlcRequestListQuery } from "@starterkit/shared/contracts/aidlc";
import { AIDLC_REQUEST_SPEC, AIDLC_REQUESTS } from "@/lib/shared/queries";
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
    // A Member (PRD 4.3, Q17) is named, never "No role"; Product Owner in another project stands above it.
    expect(cardRole([p(A, { roles: ["Member"] })])).toBe("Member");
    expect(cardRole([p(A, { roles: ["Member"] }), p(B, { roles: ["Owner"] })])).toBe("Owner");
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
  it("a project still being set up, or whose setup failed (F-A5): blocked with why, and left out of the modal's choice", async () => {
    const { newRequestBlock, requestable, setupHere } = await import("./top-bar-model");
    expect(newRequestBlock(true, 2, false, "pending")).toEqual({ reason: "bar.newSetupPending", line: "bar.newSetupLine" });
    expect(newRequestBlock(true, 2, false, "failed")).toEqual({ reason: "bar.newSetupFailed", line: "bar.newSetupLine" });
    const rows = [
      { id: "a", canRequest: true, archived: false, setup: "pending" as const, live: true },
      { id: "b", canRequest: true, archived: false, setup: "ready" as const, live: true },
      { id: "c", canRequest: true, archived: false, setup: "failed" as const, live: true },
    ];
    expect(requestable(rows).map((p) => p.id)).toEqual(["b"]);
    expect(setupHere(rows, "a")).toBe("pending");
    expect(setupHere(rows, "b")).toBeNull();
    expect(setupHere(rows, null)).toBeNull();
  });

  it("off a project page, with every project the viewer may send to still being set up: the setup reason, not 'no role' (review)", async () => {
    const { setupWaiting } = await import("./top-bar-model");
    const p = (setup: "ready" | "pending" | "failed", canRequest = true, archived = false, live = true) => ({ id: setup, canRequest, archived, setup, live });
    expect(setupWaiting([p("pending")])).toBe("pending");
    expect(setupWaiting([p("failed"), p("pending")])).toBe("pending");
    expect(setupWaiting([p("failed")])).toBe("failed");
    expect(setupWaiting([p("pending", false)])).toBeNull();
    expect(setupWaiting([p("pending", true, true)])).toBeNull();
    expect(setupWaiting([])).toBeNull();
    // A sample project is ready from the start and takes no request: it never hides that the viewer's own is being set up.
    expect(setupWaiting([p("pending"), p("ready", true, false, false)])).toBe("pending");
  });

  it("a sample project is never offered: blocked with why on its page, and when the viewer has nothing but samples", async () => {
    const { newRequestBlock, requestable, sampleBlock } = await import("./top-bar-model");
    const row = (id: string, live: boolean, o: { canRequest?: boolean; archived?: boolean } = {}) => ({ id, canRequest: true, archived: false, setup: "ready" as const, live, ...o });
    const both = [row("sample", false), row("mine", true)];
    expect(requestable(both).map((x) => x.id)).toEqual(["mine"]);
    expect([sampleBlock(both, "sample"), sampleBlock(both, "mine"), sampleBlock(both, null), sampleBlock(both, "gone")]).toEqual(["here", null, null, null]);
    expect(sampleBlock([row("sample", false)], null)).toBe("only");
    // Someone who may not send anywhere reads their own reason, not the sample's; an archived project is put away.
    expect(sampleBlock([row("sample", false, { canRequest: false })], null)).toBeNull();
    expect(sampleBlock([row("sample", false, { archived: true })], null)).toBeNull();
    expect(sampleBlock([], null)).toBeNull();
    expect(newRequestBlock(true, 1, false, null, "here")).toEqual({ reason: "bar.newSample", line: "bar.newSampleLine" });
    expect(newRequestBlock(true, 0, true, null, "here")).toEqual({ reason: "bar.newSample", line: "bar.newSampleLine" });
    expect(newRequestBlock(true, 0, false, null, "only")).toEqual({ reason: "bar.newSampleOnly", line: "bar.newSampleLine" });
    expect(newRequestBlock(true, 0, false, "pending", "only")).toEqual({ reason: "bar.newSetupPending", line: "bar.newSetupLine" });
    expect(newRequestBlock(false, 0, false, null, "here")).toEqual({ reason: "bar.newLoading", line: null });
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

describe("the mode under the picker (PRD 12.4)", () => {
  it("the picked project's own; All projects is Live once one is; a sample is never called Live (TR-09)", async () => {
    const { barMode } = await import("./top-bar-model");
    const live = { live: true }, sample = { live: false };
    expect([barMode([live, sample], sample), barMode([live, sample], live)]).toEqual(["sample", "live"]);
    expect([barMode([live, sample]), barMode([sample, sample]), barMode([])]).toEqual(["live", "sample", "live"]);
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
  const ids = (r: ReturnType<typeof killRow>) => r && { targets: r.targets.map((x) => x.id), org: r.org, held: r.held, canTurnOn: r.canTurnOn };
  const s = { at: "2026-12-18T12:52:00.000Z", byName: "Ana", reason: "x" };
  it("Q61: the projects a person may stop; a Member, Approver or Observer sees no row", () => {
    const rows = [p(A, { roles: ["Admin"] }), p(B, { roles: ["Requester"] }), p("c", { roles: ["Owner"] })];
    expect(ids(killRow(rows))).toEqual({ targets: [A, "c"], org: false, held: false, canTurnOn: true });
    for (const role of ["Requester", "Approver", "Observer"]) expect(killRow([p(A, { roles: [role] })])).toBeNull();
  });
  it("a project of an archived space is never offered, and doesn't keep the row or NOW from reading stopped", () => {
    const old = p(B, { roles: ["Owner"], archived: true });
    expect(killRow([old])).toBeNull();
    expect(ids(killRow([p(A), old], { on: false, canChange: true }))).toMatchObject({ targets: [A] });
    const rows = [p(A, { roles: ["Owner"], kill: s }), old];
    expect(killRow(rows)!.held).toBe(true);
    expect(held(rows, null)).toBe(true);
  });
  it("a Product Owner's row reads AI stopped only once every project they may stop is stopped", () => {
    const rows = [p(A, { roles: ["Owner"], kill: k("Ana", "x") }), p(B, { roles: ["Owner"] }), p("c", { roles: ["Requester"] })];
    expect(killRow(rows)!.held).toBe(false);
    expect(ids(killRow(rows.map((x) => (x.id === B ? { ...x, kill: s } : x))))).toMatchObject({ held: true, canTurnOn: true });
  });
  it("Q4: an app Admin's row reads AI stopped only while the organisation's switch is on, never for projects stopped one by one", () => {
    const off = { on: false, canChange: true }, on = { on: true, canChange: true };
    expect(ids(killRow([p(A), p(B, { roles: ["Owner"] })], off))).toMatchObject({ targets: [A, B], org: true, held: false });
    const stopped = [p(A, { kill: s }), p(B, { kill: s })];
    expect(killRow(stopped, off)!.held).toBe(false);
    expect(ids(killRow(stopped, on))).toMatchObject({ org: true, held: true, canTurnOn: true });
  });
  it("Q4: while the organisation's switch is on, someone who can't change it sees AI stopped and no Turn on", () => {
    expect(ids(killRow([p(A, { roles: ["Owner"], kill: s })], { on: true, canChange: false }))).toMatchObject({ held: true, canTurnOn: false, org: false });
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
      const sent = new URL(tableRequest("/api/aidlc/requests", state, AIDLC_REQUEST_SPEC, AIDLC_REQUESTS(null).params).url, "http://x").searchParams;
      const query = Object.fromEntries([...new Set(sent.keys())].map((key) => [key, sent.getAll(key).length > 1 ? sent.getAll(key) : sent.get(key)]));
      const parsed = AidlcRequestListQuery.safeParse(query);
      expect(parsed.success, `${k}: ${href}`).toBe(true);
      expect(parsed.data?.status).toEqual(want[k]);
      expect(parsed.data?.tab).toBe("all");
      // The counts hold the plans too, so the list they open does (PRD 1.53).
      expect(parsed.data?.kind).toBeUndefined();
    }
  });
});
