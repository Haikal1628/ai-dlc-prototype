import { describe, expect, it } from "vitest";
import { barState, cardKind, chartColumns, countsOf, deltaOf, homePart, nowOf, projectRows, riskText, viewOf } from "./home-v4-model";
import { getT } from "./i18n";

const H = 3_600_000, D = 24 * H;
// Midnight in Jakarta (UTC+7) on Friday 18 December 2026, and 14:30 that day.
const MID = Date.UTC(2026, 11, 17, 17), NOW = MID + 14.5 * H;
const dot = (n: number, at: number, state: "merged" | "running" | "paused" | "rejected" | "queued" = "merged") =>
  ({ runId: `r${n}`, spaceId: "s", number: n, projectId: "p", at, state });

describe("Home v4 model", () => {
  it("today: 24 hour columns from midnight, dots in their start hour in order, the now column and the busiest hour", () => {
    const c = chartColumns({ range: "today", from: MID, now: NOW, dots: [dot(1, MID + 10 * H), dot(2, MID + 10.5 * H, "rejected"), dot(3, MID + 14 * H, "running"), dot(4, MID + 3 * H)] });
    expect(c.columns).toHaveLength(24);
    expect(c.columns[10]!.dots.map((d) => d.number)).toEqual([1, 2]);
    expect(c.columns[3]!.dots.map((d) => d.number)).toEqual([4]);
    expect(c.now).toBe(14);
    expect(c.peak).toEqual({ column: 10, count: 2 });
    expect(c.rows).toBe(7);
    expect(c.columns.map((x) => x.label).filter(Boolean)).toEqual(["00", "03", "06", "09", "12", "15", "18", "21"]);
  });

  it("bars and by project read the same dots: counts per state in the legend's order, projects with a run, most first", () => {
    const dots = [dot(1, MID, "running"), dot(2, MID), dot(3, MID), { ...dot(4, MID, "queued"), projectId: "q" }];
    expect(countsOf(dots)).toEqual([{ state: "merged", n: 2 }, { state: "running", n: 1 }, { state: "queued", n: 1 }]);
    expect(projectRows(dots, [{ id: "idle", name: "Idle" }, { id: "q", name: "Portal" }, { id: "p", name: "Tasks" }]).map((p) => [p.name, p.dots.length])).toEqual([["Tasks", 3], ["Portal", 1]]);
    expect([viewOf("bars"), viewOf("projects"), viewOf("x"), viewOf(null)]).toEqual(["bars", "projects", "dots", "dots"]);
  });

  it("today: the Now line sits at the current time's share of the day, between 0 and 1", () => {
    expect(chartColumns({ range: "today", from: MID, now: MID + 18 * H, dots: [] }).nowAt).toBeCloseTo(0.75);
    expect(chartColumns({ range: "today", from: MID, now: MID - H, dots: [] }).nowAt).toBe(0);
    expect(chartColumns({ range: "today", from: MID, now: MID + 30 * H, dots: [] }).nowAt).toBe(1);
  });

  it("7 and 30 days: one column per day, the newest day last and holding now; more rows when a column is fuller", () => {
    const dots = Array.from({ length: 9 }, (_, k) => dot(k + 1, NOW - H - k * 60_000));
    const c = chartColumns({ range: "7d", from: NOW - 7 * D, now: NOW, dots: [...dots, dot(20, NOW - 6.5 * D)] });
    expect(c.columns).toHaveLength(7);
    expect(c.columns[6]!.dots).toHaveLength(9);
    expect(c.columns[0]!.dots.map((d) => d.number)).toEqual([20]);
    expect(c.now).toBe(6);
    expect(c.rows).toBe(9);
    expect(chartColumns({ range: "30d", from: NOW - 30 * D, now: NOW, dots: [] }).columns).toHaveLength(30);
    expect(chartColumns({ range: "30d", from: NOW - 30 * D, now: NOW, dots: [] }).peak).toBeNull();
  });

  it("delta against the window compared with: a sign and the words for the window", () => {
    expect(deltaOf("today", 14, 11, NOW)).toEqual({ n: "+3", key: "home4.vsDay", day: "Friday" });
    expect(deltaOf("7d", 4, 6, NOW)).toEqual({ n: "−2", key: "home4.vs7", day: "" });
    expect(deltaOf("30d", 5, 5, NOW)).toEqual({ n: "±0", key: "home4.vs30", day: "" });
  });

  it("an hour's bar takes the state most runs of it have, ties by what matters most; empty is null", () => {
    expect(barState({ merged: 2, running: 1, paused: 0, rejected: 0, queued: 0 })).toBe("merged");
    expect(barState({ merged: 1, running: 0, paused: 0, rejected: 1, queued: 0 })).toBe("rejected");
    expect(barState({ merged: 0, running: 0, paused: 0, rejected: 0, queued: 0 })).toBeNull();
  });

  it("a project's Now: what waits on the viewer first, then running, waiting on others, stopped, then quiet since", () => {
    const p = { id: "p", running: 0, waiting: 0, killed: false, lastActivityAt: null as number | null };
    expect(nowOf({ ...p, running: 1, waiting: 2 }, 2)).toEqual({ key: "home4.now.you", n: 2, tone: "you" });
    expect(nowOf({ ...p, running: 1 }, 0)).toEqual({ key: "home4.now.running", n: 1, tone: "running" });
    expect(nowOf({ ...p, waiting: 1 }, 0)).toEqual({ key: "home4.now.others", n: 1, tone: "running" });
    expect(nowOf({ ...p, killed: true, running: 1 }, 0)).toEqual({ key: "home4.now.stopped", n: 0, tone: "stopped" });
    expect(nowOf({ ...p, lastActivityAt: MID + 11 * H + 20 * 60_000 }, 0)).toMatchObject({ key: "home4.now.quiet", tone: "quiet" });
    expect(nowOf(p, 0)).toEqual({ key: "home4.now.none", n: 0, tone: "quiet" });
  });

  it("a decision card names its kind, its tie to the viewer and the button that opens it", () => {
    expect(cardKind({ gate: "g1", yours: true, role: "Owner" }, ["Owner"])).toEqual({ kind: "home4.kind.g1", tie: "home4.tie.yours", open: "home4.open.g1", dot: "accent" });
    expect(cardKind({ gate: "g2", yours: false, role: "Approver" }, ["Admin", "Owner"])).toEqual({ kind: "home4.kind.g2", tie: "home4.tie.Admin", open: "home4.open.g2", dot: "accent" });
    expect(cardKind({ gate: "parked", yours: false, role: "Approver" }, ["Owner"])).toEqual({ kind: "home4.kind.parked", tie: "home4.tie.Owner", open: "home4.open.parked", dot: "paused" });
    // A Member never decides someone else's request but with a role lent to them (PRD 4.4).
    expect(cardKind({ gate: "g2", yours: false, role: "Approver" }, ["Member"])).toMatchObject({ tie: "home4.tie.lent" });
    expect(cardKind({ gate: "answer", yours: true, role: "Requester" }, [])).toEqual({ kind: "home4.kind.answer", tie: null, open: "home4.open.answer", dot: "accent" });
  });
});

describe("Home's part filter (PRD 0.85)", () => {
  const P = [{ id: "a", parts: [{ id: "shop", name: "Shop", active: 1 }] }, { id: "b", parts: [] }];
  it("a part in the URL counts only when it is a part of the picked project", () => {
    expect(homePart(P, "a", "shop")).toBe("shop");
    expect(homePart(P, "a", "staff")).toBeNull();
    expect(homePart(P, null, "shop")).toBeNull();
    expect(homePart(P, "b", "shop")).toBeNull();
    expect(homePart(P, "a", null)).toBeNull();
  });
});

describe("riskText: the decision card's risk in the viewer's words (id mapping)", () => {
  it("translates the three levels; an unknown value stays as sent", () => {
    expect([getT("en"), getT("id")].map((t) => riskText(t, "Medium"))).toEqual(["Medium risk", "Risiko sedang"]);
    expect(riskText(getT("id"), "Critical")).toBe("Critical");
  });
});
