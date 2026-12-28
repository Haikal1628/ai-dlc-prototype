import { describe, expect, it } from "vitest";
import { homeSummary, type HomeProject, type HomeRun } from "./home";
import { jakartaDayStart } from "./caps";
import type { Project } from "./members";
import { buildReady, ciResult, decideG1, decideG2, intakeDone, newRun, planReady, qaResult, triaged, withBaseline, withReviewSha, type RunState } from "./run";

/**
 * Home v4 (PRD 0.83): the Runs card (started in the window, against the window a week or one window before, how many
 * ended and made it into the app, the typical request-to-app time, the dot chart and one attention sentence), the
 * per-project hourly bars and "Quiet since", and on the decision cards whether it is the viewer's own request and how long
 * a decision usually waits. Everything from the logged events; no new column.
 */
const H = 3_600_000, D = 24 * H, M = { cost: 0.5, ms: 1000 };
// A Thursday 14:00 in Jakarta.
const T = jakartaDayStart(1_800_000_000_000) + 14 * H;
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const team: Project = { members: [{ person: "rina", roles: ["Requester"] }, { person: "owen", roles: ["Owner"] }, { person: "ana", roles: ["Admin"] }], delegations: [] };
const names = new Map([["rina", "Rina"], ["owen", "Owen"], ["ana", "Ana"]]);
const p = (id: string): HomeProject => ({ id, spaceId: `s-${id}`, name: `Project ${id}`, project: team, killed: false });
const base = (n: number, at: number, t = LIGHT, requester = "rina") => newRun({ id: n, ...t, requester, at });
const building = (n: number, at: number) => buildReady(triaged(intakeDone(base(n, at), at), at), at, M);
const verified = (n: number, at: number, requester = "rina") => withReviewSha(qaResult(ciResult(buildReady(triaged(intakeDone(base(n, at, LIGHT, requester), at), at), at, M), true, at, 1), "PASS", at, M), "c".repeat(40));
const atG1 = (n: number, at: number) => withBaseline(planReady(triaged(intakeDone(base(n, at, FULL), at), at), at, M), "a".repeat(64));
const parked = (n: number, at: number) => qaResult(ciResult(buildReady(triaged(intakeDone(base(n, at), at), at), at, M), true, at, 1), "INCONCLUSIVE", at, M);
/** Merged `took` after it started: the G2 decision, then the "Merged" event the apply step writes. */
const merged = (n: number, at: number, took: number): RunState => {
  const g2 = decideG2(verified(n, at), { person: "owen", role: "Approver" }, "approve", "", at + took - 1000)!;
  return { ...g2, stage: "merged", applying: null, at: at + took, log: [...g2.log, { actor: "Orchestrator", title: "Merged", text: "Merged into main as abc1234.", at: at + took }] };
};
const rejected = (n: number, at: number) => decideG1(atG1(n, at), { person: "owen", role: "Owner" }, "reject", "Out of scope.", at + H)!;
const queued = (n: number, at: number): RunState => { const r = base(n, at); return { ...r, log: [...r.log, { actor: "Orchestrator", title: "Queued", text: "Waiting for a run slot.", at }] }; };
const row = (projectId: string, run: RunState): HomeRun => ({ id: `r-${projectId}-${run.id}`, projectId, source: "simulation", updatedAt: run.at, run });
const home = (runs: HomeRun[], o: { viewer?: string; range?: "today" | "7d" | "30d" } = {}) =>
  homeSummary({ viewer: o.viewer ?? "owen", projects: [p("a"), p("b")], runs, names, now: T, range: o.range });

describe("Home v4: the Runs card", () => {
  it("today counts the runs started since midnight Jakarta against the same window a week before", () => {
    const today = jakartaDayStart(T);
    const s = home([row("a", building(1, today + H)), row("a", building(2, T - H)), row("b", building(3, today - H)), row("a", building(4, today - 7 * D + 2 * H)), row("a", building(5, T - 7 * D + H))]);
    expect(s.runs).toMatchObject({ range: "today", from: today, started: 2, previous: 1 });
  });

  it("7 days and 30 days compare with the window before", () => {
    const runs = [row("a", building(1, T - 2 * D)), row("a", building(2, T - 6 * D)), row("a", building(3, T - 9 * D)), row("a", building(4, T - 20 * D)), row("a", building(5, T - 40 * D))];
    expect(home(runs, { range: "7d" }).runs).toMatchObject({ from: T - 7 * D, started: 2, previous: 1 });
    expect(home(runs, { range: "30d" }).runs).toMatchObject({ from: T - 30 * D, started: 4, previous: 1 });
  });

  it("ended and made it into the app: of the runs started in the window, ended ones and merged ones", () => {
    const s = home([row("a", merged(1, T - 3 * H, H)), row("a", rejected(2, T - 4 * H)), row("a", building(3, T - H)), row("a", merged(4, T - 9 * D, H))]);
    expect(s.runs).toMatchObject({ ended: 2, merged: 1 });
  });

  it("a released run is in the app and over: not running, not open, not asking for attention; a rolled back one is over, not in the app", () => {
    const over = (stage: "live" | "rolledBack", o: Partial<RunState> = {}): RunState => ({ ...merged(1, T - 3 * H, H), stage, reworks: 1, ...o });
    const state = (r: RunState) => { const s = home([row("a", r)]); return { dot: s.runs.dots[0]!.state, ended: s.runs.ended, merged: s.runs.merged, typical: s.runs.typicalMs, attention: s.runs.attention, open: s.tiles.openRequests, week: s.tiles.mergedThisWeek, bar: s.projects.find((x) => x.id === "a")!.hourly[20] }; };
    expect(state(over("live"))).toEqual({ dot: "merged", ended: 1, merged: 1, typical: H, attention: null, open: 0, week: 1, bar: { merged: 1, running: 0, paused: 0, rejected: 0, queued: 0 } });
    expect(state(over("rolledBack"))).toEqual({ dot: "rejected", ended: 1, merged: 0, typical: null, attention: null, open: 0, week: 0, bar: { merged: 0, running: 0, paused: 0, rejected: 1, queued: 0 } });
    // While the rollback itself runs, the run is at work again, in the chart and in the count alike.
    const back = home([row("a", over("live", { applying: { kind: "rollback" } as RunState["applying"] }))]);
    expect([back.runs.dots[0]!.state, back.tiles.runningByStage]).toEqual(["running", { live: 1 }]);
  });

  it("typical run: the median request-to-merge time of the runs merged in the last 30 days, null without one", () => {
    const s = home([row("a", merged(1, T - 5 * H, H)), row("a", merged(2, T - 10 * D, 3 * H)), row("b", merged(3, T - 20 * D, 2 * H)), row("b", merged(4, T - 50 * D, 9 * H))]);
    expect(s.runs.typicalMs).toBe(2 * H);
    expect(home([row("a", building(1, T - H))]).runs.typicalMs).toBeNull();
  });

  it("dots: one per run started in the window, by its state; waiting on a person counts as running; a queued run is queued", () => {
    const s = home([
      row("a", merged(1, T - 6 * H, H)), row("a", rejected(2, T - 5 * H)), row("a", parked(3, T - 4 * H)), row("a", verified(4, T - 3 * H)),
      row("b", building(5, T - 2 * H)), row("b", queued(6, T - H)), row("b", building(7, T - 9 * D)),
    ]);
    expect(s.runs.dots.map((d) => [d.number, d.state])).toEqual([[1, "merged"], [2, "rejected"], [3, "paused"], [4, "running"], [5, "running"], [6, "queued"]]);
    expect(s.runs.dots[0]).toMatchObject({ runId: "r-a-1", spaceId: "s-a", projectId: "a", at: T - 6 * H });
    expect(s.runs.queued).toBe(1);
  });

  it("dots keep the newest 200; the big number still counts every run in the window", () => {
    const runs = Array.from({ length: 230 }, (_, k) => row("a", building(k + 1, T - 20 * D + k * H)));
    const s = home(runs, { range: "30d" });
    expect(s.runs.started).toBe(230);
    expect(s.runs.dots).toHaveLength(200);
    expect(s.runs.dots[0]!.number).toBe(31);
    expect(s.runs.dots.at(-1)!.number).toBe(230);
  });

  it("attention: the newest run on its last QA or CI try; null when none", () => {
    // One rework used of 2: one QA try left.
    const qaOnce = (n: number, at: number) => ciResult(buildReady(qaResult(ciResult(building(n, at), true, at, 1), "FAIL", at, M), at, M), true, at, 1);
    const s = home([row("a", qaOnce(1, T - 3 * H)), row("b", qaOnce(2, T - 2 * H)), row("a", building(3, T - H))]);
    expect(s.runs.attention).toEqual({ runId: "r-b-2", spaceId: "s-b", number: 2, kind: "qaLastTry", left: 1 });
    expect(home([row("a", building(3, T - H))]).runs.attention).toBeNull();
  });

  it("spent today for the projects the viewer owns or runs, with no cap beside it (PRD 1.27)", () => {
    expect(home([row("a", building(1, T - H))]).runs).not.toHaveProperty("capUsd");
    expect(home([row("a", building(1, T - H))], { viewer: "rina" }).runs.spentUsd).toBeNull();
  });
});

describe("Home v4: projects and decisions", () => {
  it("open requests: every run not ended yet, whenever it started (the sidebar's Requests count)", () => {
    const s = home([row("a", building(1, T - 40 * D)), row("a", parked(2, T - H)), row("b", merged(3, T - 2 * H, H)), row("b", rejected(4, T - 3 * H)), row("b", verified(5, T - H))]);
    expect(s.tiles.openRequests).toBe(3);
  });

  it("hourly: 24 buckets for the last 24 hours by start hour, the last one the current hour; lastActivityAt the newest update", () => {
    // T is on the hour: the current hour's bucket (23) starts at T, so a run 30 minutes before falls in bucket 22.
    const s = home([row("a", merged(1, T - 30 * 60_000, 10 * 60_000)), row("a", building(2, T - 23 * H + 60_000)), row("a", building(3, T - 30 * H))]);
    const a = s.projects.find((x) => x.id === "a")!;
    expect(a.hourly).toHaveLength(24);
    expect(a.hourly[22]).toEqual({ merged: 1, running: 0, paused: 0, rejected: 0, queued: 0 });
    expect(a.hourly[0]).toEqual({ merged: 0, running: 1, paused: 0, rejected: 0, queued: 0 });
    expect([...a.hourly.slice(1, 22), a.hourly[23]!].every((b) => Object.values(b).every((n) => n === 0))).toBe(true);
    expect(a.lastActivityAt).toBe(T - 20 * 60_000);
    expect(s.projects.find((x) => x.id === "b")!.lastActivityAt).toBeNull();
  });

  it("a decision card says whether it is the viewer's own request; typicalWaitMs is the median G1/G2 wait of the last 30 days", () => {
    const s = home([row("a", verified(1, T - H, "owen")), row("a", verified(2, T - 2 * H)), row("b", merged(3, T - 2 * D, 4 * H)), row("b", rejected(4, T - 3 * D))]);
    expect(s.needsAction.items.map((c) => [c.number, c.yours])).toEqual([[2, false], [1, true]]);
    // Run 3 waited 4 h less 1 s at G2 (verified at its start, decided 1 s before the merge); run 4 waited 1 h at G1.
    expect(s.needsAction.typicalWaitMs).toBe((4 * H - 1000 + H) / 2);
    expect(home([]).needsAction.typicalWaitMs).toBeNull();
  });
});
