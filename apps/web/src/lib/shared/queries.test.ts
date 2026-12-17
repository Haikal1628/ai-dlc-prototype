import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as q from "./queries";

/**
 * Query keys start with the module that owns the data, so one invalidation by module refreshes all of it. The modules
 * are the API's (`apps/api/src/modules/<m>/`), so a new module's keys pass without editing this test.
 */
const MODULES = readdirSync(path.resolve(import.meta.dirname, "../../../../api/src/modules"), { withFileTypes: true })
  .filter((d) => d.isDirectory()).map((d) => d.name);

describe("query keys: one scheme", () => {
  it("every key and table key exported by queries.ts starts with a module name", () => {
    const firsts = Object.entries(q).flatMap(([name, v]): [string, unknown][] => {
      if (Array.isArray(v)) return name.endsWith("_KEY") ? [[name, v[0]]] : [];
      if (v && typeof v === "object" && "key" in v) return [[name, Array.isArray(v.key) ? v.key[0] : v.key]];
      if (typeof v === "function" && v.length === 1) {
        const r = name === "dashboardRead" ? q.dashboardRead(new URLSearchParams("range=7d")) : (v as (x: string) => unknown)("x");
        if (Array.isArray(r)) return [[name, r[0]]];
        if (r && typeof r === "object" && "key" in r) return [[name, Array.isArray(r.key) ? r.key[0] : r.key]];
      }
      return [];
    });
    expect(firsts.length).toBeGreaterThan(10);
    expect(firsts.filter(([, k]) => !MODULES.includes(k as string))).toEqual([]);
  });
});

it("dashboard range uses the same dated request as its cache key, without refresh in the key", () => {
  const a = q.dashboardRead(new URLSearchParams("from=2026-11-01&to=2026-11-03&refresh=30"));
  expect(a).toEqual({ key: ["dashboard", "/api/dashboard?from=2026-11-01&to=2026-11-03"], path: "/api/dashboard?from=2026-11-01&to=2026-11-03" });
  expect(q.dashboardRead(new URLSearchParams("refresh=30"))).toEqual({ key: ["dashboard"], path: "/api/dashboard" });
});


it("relative timestamp filters stay in stable API paths and keys for refresh and SSR", () => {
  const params = new URLSearchParams({ start: "now-15m", end: "now", refresh: "30" });
  const read = q.dashboardRead(params);
  expect(read.path).toBe("/api/dashboard?start=now-15m&end=now");
  expect(read.key).toEqual(["dashboard", read.path]);
  const filters = { range: "7d" as const, from: "", to: "", start: "now-15m", end: "now", user: "Alex", event: "" as const, method: "" as const };
  expect(q.AUTH_LOG.params!(filters)).toMatchObject({ start: "now-15m", end: "now", user: "Alex" });
});

describe("AI-DLC reads (DEC-066)", () => {
  const S = "0190a0b0-0000-7000-8000-000000000001", R = "0190a0b0-0000-7000-8000-000000000002";
  it("each read's key starts with the aidlc module and names what it reads; the URL is the API's", () => {
    expect(q.aidlcHome()).toEqual({ key: ["aidlc", "home", ""], url: "/api/aidlc/home" });
    expect(q.aidlcHome(R)).toEqual({ key: ["aidlc", "home", R], url: `/api/aidlc/home?projectId=${R}` });
    expect(q.aidlcProject(S)).toEqual({ key: ["aidlc", "project", S], url: `/api/spaces/${S}/aidlc/project` });
    expect(q.aidlcRun(S, R)).toEqual({ key: ["aidlc", "run", S, R], url: `/api/spaces/${S}/aidlc/runs/${R}` });
    expect(q.aidlcEvents(S, R, 2)).toEqual({ key: ["aidlc", "events", S, R, 2], url: `/api/spaces/${S}/aidlc/runs/${R}/events?page=2&pageSize=100&sort=seq` });
  });
  it("the runs table pages on the server with the sorts the API whitelists, newest change first", () => {
    const t = q.AIDLC_RUNS(S);
    expect(t).toMatchObject({ key: "aidlc", path: `/api/spaces/${S}/aidlc/runs` });
    expect(t.spec.sorts).toEqual(["number", "updatedAt"]);
    expect(t.spec.defaultSort).toBe("-updatedAt");
    expect(t.spec.filters.stage("parked")).toBe("parked");
    expect(t.spec.filters.stage("nonsense")).toBe("");
    expect(t.spec.search).toEqual(["q"]);
    expect(t.spec.filters.q("login")).toBe("login");
    expect(t.transient).toEqual(["tab", "view"]);
  });
  it("a project's Requests tab is the Requests read narrowed to the project, every request, its tab and view kept", () => {
    const t = q.AIDLC_PROJECT_REQUESTS(R);
    expect(t).toMatchObject({ key: "aidlc", path: "/api/aidlc/requests", transient: ["tab", "view"] });
    expect(t.spec.sorts).toEqual(["number", "updatedAt"]);
    expect(t.spec.filters.status("waiting,parked")).toBe(q.AIDLC_REQUESTS(null).spec.filters.status("waiting,parked"));
    expect(t.params!({ status: "waiting", q: "csv" })).toEqual({ status: "waiting", q: "csv", tab: "all", projectId: R });
  });
  it("the Members tab is the space's members table that keeps the tab; away periods page by 15; a delegate is found by name", () => {
    const m = q.AIDLC_MEMBERS(S);
    expect(m).toMatchObject({ key: "spaces", path: `/api/spaces/${S}/members`, transient: ["tab"] });
    expect(m.spec).toBe(q.SPACE_MEMBERS(S).spec);
    expect(q.aidlcAway(S, 2)).toEqual({ key: ["aidlc", "away", S, 2], url: `/api/spaces/${S}/aidlc/away?page=2&pageSize=15&sort=start` });
    expect(q.spaceMemberSearch(S, "an")).toEqual({ key: ["spaces", "memberSearch", S, "an"], url: `/api/spaces/${S}/members?pageSize=15&sort=name&q=an` });
  });
  it("the project page finds its space by the project's id; a board column is one paged read of its stages", () => {
    expect(q.aidlcProjectPlace(R)).toEqual({ key: ["aidlc", "projectPlace", R], url: `/api/aidlc/projects/${R}` });
    // Its cards are request rows (the plain sentence, who it waits on): the Requests read narrowed to the project and stages.
    expect(q.aidlcBoardColumn(R, ["building", "ci"], 2)).toEqual({
      key: ["aidlc", "board", R, "building,ci", 2],
      url: `/api/aidlc/requests?page=2&pageSize=15&sort=-updatedAt&tab=all&projectId=${R}&stage=building&stage=ci`,
    });
  });
  it("See the work's Working now strip is the Requests read of every running request the caller may see", () => {
    expect(q.aidlcWorkingNow()).toEqual({ key: ["aidlc", "workingNow"], url: "/api/aidlc/requests?page=1&pageSize=25&sort=-updatedAt&tab=all&status=running" });
  });
});
