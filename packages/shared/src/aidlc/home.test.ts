import { describe, expect, it } from "vitest";
import { homeSummary, type HomeProject, type HomeRun } from "./home";
import type { Project } from "./members";
import { buildReady, ciResult, decideG2, intakeDone, newRun, planReady, qaResult, triaged, withBaseline, withReviewSha, type RunState } from "./run";

/** Home (FR-UI-24) from the runs and projects the viewer may read: decisions the viewer may take now, tiles, projects. */
const T = 1_800_000_000_000, H = 3_600_000, M = { cost: 0.5, ms: 1000 };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const team: Project = {
  members: [{ person: "rina", roles: ["Requester"] }, { person: "owen", roles: ["Owner"] }, { person: "dimas", roles: ["Approver"] }, { person: "eko", roles: ["Approver"] }, { person: "ana", roles: ["Admin"] }],
  delegations: [],
};
const names = new Map([["rina", "Rina"], ["owen", "Owen"], ["dimas", "Dimas"], ["eko", "Eko"], ["ana", "Ana"]]);
const p = (id: string, o: Partial<HomeProject> = {}): HomeProject => ({ id, spaceId: `s-${id}`, name: `Project ${id}`, project: team, killed: false, ...o });
const base = (n: number, t = LIGHT, at = T) => newRun({ id: n, ...t, requester: "rina", at });
const atG1 = (n: number, at: number) => withBaseline(planReady(triaged(intakeDone(base(n, FULL, at), at), at), at, M), "a".repeat(64));
const verified = (n: number, at: number) => withReviewSha(qaResult(ciResult(buildReady(triaged(intakeDone(base(n, LIGHT, at), at), at), at, M), true, at, 1), "PASS", at, M), "c".repeat(40));
const parked = (n: number, at: number) => qaResult(ciResult(buildReady(triaged(intakeDone(base(n, LIGHT, at), at), at), at, M), true, at, 1), "INCONCLUSIVE", at, M);
const row = (projectId: string, run: RunState, o: Partial<HomeRun> = {}): HomeRun => ({ id: `r-${projectId}-${run.id}`, projectId, source: "simulation", updatedAt: run.at, run, ...o });

describe("homeSummary", () => {
  it("needs action: only what this person may decide now, blockers first then the longest wait; the others in the pool by name", () => {
    const runs = [row("a", atG1(1, T - 5 * H)), row("a", verified(2, T - 3 * H)), row("a", verified(3, T - 9 * H)), row("a", parked(4, T - H))];
    // PRD 0.78: the requester (rina) decides her own G1 and G2; the Product Owner (owen) and the Admin (ana) decide anyone's;
    // an Approver (dimas, a Member now) decides no one else's request. An inconclusive QA verdict still parks the run for an
    // Approver: a blocker, so it comes first.
    const dimas = homeSummary({ viewer: "dimas", projects: [p("a")], runs, names, now: T });
    expect(dimas.needsAction.items.map((c) => [c.number, c.gate, c.blocker])).toEqual([[4, "parked", true]]);
    const rina = homeSummary({ viewer: "rina", projects: [p("a")], runs, names, now: T });
    expect(rina.needsAction.items.map((c) => [c.number, c.gate])).toEqual([[3, "g2"], [1, "g1"], [2, "g2"]]);
    expect(rina.needsAction.items[0]).toMatchObject({ projectName: "Project a", role: "Approver", waitingMs: 9 * H, pool: ["Owen"] }); // Ana, the app Admin, is named only when no one else may (Q17)
    const owen = homeSummary({ viewer: "owen", projects: [p("a")], runs, names, now: T });
    // Q17: the Product Owner also holds the Approver seat a parked run waits on (a blocker, first).
    expect(owen.needsAction.items.map((c) => [c.number, c.gate])).toEqual([[4, "parked"], [3, "g2"], [1, "g1"], [2, "g2"]]);
    expect(owen.needsAction.items[1]).toMatchObject({ pool: ["Rina"] });
  });

  it("a Product Owner role lent for an away period (PRD 4.4) brings its decisions while the period runs; the project still names the person's own role", () => {
    const lent = (start: number, end: number) => p("a", { project: { members: [...team.members, { person: "lia", roles: ["Member"] }], delegations: [{ from: "owen", to: "lia", role: "Owner", start, end }] } });
    const seen = (start: number, end: number) => homeSummary({ viewer: "lia", projects: [lent(start, end)], runs: [row("a", atG1(1, T - H))], names, now: T });
    const now = seen(T - H, T + H);
    expect(now.needsAction.items.map((c) => [c.number, c.pool])).toEqual([[1, ["Rina", "Owen"]]]);
    expect([now.projects[0]!.roles, now.runs.spentUsd]).toEqual([["Member"], null]);
    expect([seen(T + 1, T + H), seen(T - H, T)].map((s) => s.needsAction.total)).toEqual([0, 0]);
  });

  it("tiles: active projects N of M, running by stage, waiting on people, parked, merged in 7 days, cost for everyone", () => {
    const merged = { ...decideG2(verified(5, T - 2 * H), { person: "dimas", role: "Approver" }, "approve", "", T - 2 * H)!, stage: "merged" as const };
    const runs = [row("a", base(1)), row("a", verified(2, T)), row("a", parked(3, T)), row("a", merged), row("b", { ...merged, id: 6, stage: "merged" as const }, { updatedAt: T - 8 * 24 * H })];
    const s = homeSummary({ viewer: "owen", projects: [p("a"), p("b"), p("c", { killed: true })], runs, names, now: T });
    expect(s.tiles).toMatchObject({ projects: { active: 1, total: 3 }, runningByStage: { intake: 1 }, waitingOnPeople: 1, parked: 1, mergedThisWeek: 1 });
    // Four steps at $0.50 in the last 7 days; the run finished 8 days ago is outside.
    expect(s.tiles.cost).toEqual({ usd: 3, lowerBound: false });
  });

  it("a run waiting for its turn counts once, as queued: not as running, not as waiting on a person", () => {
    const waiting = { ...base(9), log: [...base(9).log, { actor: "Orchestrator" as const, title: "Queued", text: "Waiting.", at: T }] };
    const s = homeSummary({ viewer: "owen", projects: [p("a")], runs: [row("a", waiting), row("a", base(1))], names, now: T });
    expect(s.tiles).toMatchObject({ runningByStage: { intake: 1 }, waitingOnPeople: 0, openRequests: 2 });
    expect(s.runs.queued).toBe(1);
  });

  it("spent today: what the projects the viewer owns or runs spent today, no cap (PRD 1.27); none for others", () => {
    // T is 15:00 in Jakarta: today began 15 hours ago. Run 1's steps were yesterday; run 2's ($1 in two steps) are today.
    const runs = [row("a", atG1(1, T - 30 * H)), row("a", verified(2, T)), row("b", verified(3, T))];
    const mine = [p("a"), p("b")];
    const owen = homeSummary({ viewer: "owen", projects: mine, runs, names, now: T });
    expect(owen.runs.spentUsd).toBe(2);
    expect(owen.tiles).not.toHaveProperty("budget");
    expect(owen.projects.every((x) => !("overDayCap" in x))).toBe(true);
    expect(homeSummary({ viewer: "ana", projects: [p("b")], runs, names, now: T }).runs.spentUsd).toBe(1);
    expect(homeSummary({ viewer: "dimas", projects: mine, runs, names, now: T }).runs.spentUsd).toBeNull();
    // Drawings in Figma are in no run's log: they add to their own project only, as Insights / Spending counts them.
    const figmaToday = [{ projectId: "a", usd: 1.136 }, { projectId: "b", usd: 0.2 }];
    expect(homeSummary({ viewer: "owen", projects: mine, runs, names, now: T, figmaToday }).runs.spentUsd).toBe(3.34);
    expect(homeSummary({ viewer: "ana", projects: [p("b")], runs, names, now: T, figmaToday }).runs.spentUsd).toBe(1.2);
    expect(homeSummary({ viewer: "dimas", projects: mine, runs, names, now: T, figmaToday }).runs.spentUsd).toBeNull();
  });

  it("projects: your roles, running, waiting decisions, the last finished run; idle ones last; recorded runs count nowhere", () => {
    const merged = { ...base(7), stage: "merged" as const, at: T - H };
    const runs = [row("b", verified(1, T)), row("a", merged), row("b", verified(2, T), { source: "recorded" })];
    const s = homeSummary({ viewer: "dimas", projects: [p("a"), p("b")], runs, names, now: T });
    expect(s.projects.map((x) => x.id)).toEqual(["b", "a"]);
    expect(s.projects[0]).toMatchObject({ roles: ["Approver"], running: 0, waiting: 1, idle: false });
    expect(s.projects[1]).toMatchObject({ idle: true, lastFinished: { number: 7, stage: "merged", at: T - H } });
    // PRD 0.78: the waiting G2 is rina's request, so dimas (a Member) may not take it.
    expect(s.needsAction.total).toBe(0);
  });
});

describe("homeSummary: the top bar's mode and kill switch banner (PRD 12.4 Bar atas)", () => {
  it("each project says whether it is live and, when stopped, who turned the kill switch on and when (the name from the lookup)", () => {
    const at = "2026-12-17T07:02:00.000Z";
    const s = homeSummary({ viewer: "owen", projects: [p("a", { live: true }), p("b", { killed: true, kill: { at, by: "ana", reason: "Wrong database." } }), p("c", { killed: true, kill: { at, by: null } })], runs: [], names, now: T });
    const by = new Map(s.projects.map((x) => [x.id, x]));
    expect(by.get("a")).toMatchObject({ live: true, kill: null });
    expect(by.get("b")).toMatchObject({ live: false, kill: { at, byName: "Ana", reason: "Wrong database." } });
    // A switch turned on by the system (no person) names nobody.
    expect(by.get("c")!.kill).toEqual({ at, byName: null, reason: "" });
  });
});
