import { describe, expect, it } from "vitest";
import { decisionDue } from "./due";
import type { HomeProject, HomeRun } from "./home";
import { decisionWaits, listRun, requestStatus, STATUS_STAGES, type ListProject } from "./lists";
import type { Project } from "./members";
import { buildReady, ciResult, intakeDone, newRun, planReady, qaResult, triaged, withBaseline, withReviewSha, type RunState } from "./run";

/** The Decisions and Requests pages (PRD 12.4): what a row says, read from the run, the same way Home and the run page do. */
const T = 1_800_000_000_000, H = 3_600_000, M = { cost: 0.5, ms: 1000 };
const LIGHT = { title: "Fix typo in the greeting label", text: "The greeting label has a typo that users notice." };
const FULL = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
const team: Project = {
  members: [{ person: "rina", roles: ["Requester"] }, { person: "owen", roles: ["Owner"] }, { person: "dimas", roles: ["Approver"] }, { person: "eko", roles: ["Approver"] }, { person: "ana", roles: ["Admin"] }],
  delegations: [],
};
const names = new Map([["rina", "Rina"], ["owen", "Owen"], ["dimas", "Dimas"], ["eko", "Eko"], ["ana", "Ana"]]);
const p = (id: string, o: Partial<HomeProject> = {}): ListProject => ({ id, spaceId: `s-${id}`, name: `Project ${id}`, project: team, killed: false, slaHours: 24, ...o });
const base = (n: number, t = LIGHT, at = T) => newRun({ id: n, ...t, requester: "rina", at });
const atG1 = (n: number, at: number) => withBaseline(planReady(triaged(intakeDone(base(n, FULL, at), at), at), at, M), "a".repeat(64));
const verified = (n: number, at: number) => withReviewSha(qaResult(ciResult(buildReady(triaged(intakeDone(base(n, LIGHT, at), at), at), at, M), true, at, 1), "PASS", at, M), "c".repeat(40));
const parked = (n: number, at: number) => qaResult(ciResult(buildReady(triaged(intakeDone(base(n, LIGHT, at), at), at), at, M), true, at, 1), "INCONCLUSIVE", at, M);
const row = (projectId: string, run: RunState, o: Partial<HomeRun> = {}): HomeRun => ({ id: `r-${projectId}-${run.id}`, projectId, source: "simulation", updatedAt: run.at, run, ...o });

describe("requestStatus (the Requests page's status filter)", () => {
  it("running, waiting for a decision, paused, done: a recorded run is done whatever stage its log shows", () => {
    expect(["intake", "planning", "ci", "g1", "needsInput", "verified", "parked", "merged", "rejected", "killed", "recorded"].map((s) => requestStatus(s, "simulation")))
      .toEqual(["running", "running", "running", "waiting", "waiting", "waiting", "parked", "done", "done", "done", "done"]);
    expect(requestStatus("g1", "recorded")).toBe("done");
  });
  it("the stage sets the API filters by are the same mapping", () => {
    for (const [status, stages] of Object.entries(STATUS_STAGES)) for (const s of stages) expect(requestStatus(s, "live")).toBe(status);
  });
});

describe("listRun", () => {
  it("keeps the last event and the last failure card only, so a row is small and still says why a run is parked", () => {
    const r = parked(4, T);
    const kept = listRun(r);
    expect(kept.log.length).toBeLessThanOrEqual(2);
    expect(kept.log.at(-1)).toEqual(r.log.at(-1));
    expect(kept.log.some((e) => e.card)).toBe(r.log.some((e) => e.card));
    expect({ ...kept, log: [] }).toEqual({ ...r, log: [] });
  });
});

describe("decisionWaits (Decisions: Waiting for me, Waiting for others)", () => {
  it("Q17: the pool names the request's own people; the app's Admins, who may decide in every project, only when no one else may", () => {
    const admins: Project = { members: [...team.members, { person: "zed", roles: ["Admin"] }], delegations: [] };
    const names2 = new Map([...names, ["zed", "Zed"]]);
    const one = decisionWaits({ viewer: "rina", projects: [p("a", { project: admins })], runs: [row("a", verified(2, T - H))], names: names2, now: T });
    expect(one.mine[0]!.pool).toEqual(["Owen"]);
    const alone: Project = { members: [{ person: "rina", roles: ["Member"] }, { person: "ana", roles: ["Admin"] }, { person: "zed", roles: ["Admin"] }], delegations: [] };
    const two = decisionWaits({ viewer: "rina", projects: [p("a", { project: alone })], runs: [row("a", verified(2, T - H))], names: names2, now: T });
    expect(two.mine[0]!.pool).toEqual(["Ana", "Zed"]);
  });

  const runs = [row("a", atG1(1, T - 5 * H)), row("a", verified(2, T - 3 * H)), row("a", verified(3, T - 9 * H)), row("a", parked(4, T - H))];

  it("waiting for me: the same decisions as Home's, blocker first then the nearest deadline; who else may take it, by name", () => {
    // PRD 0.78: rina requested every run, so she decides them; owen (Product Owner) and ana (Admin) may too.
    const w = decisionWaits({ viewer: "rina", projects: [p("a")], runs, names, now: T });
    expect(w.mine.map((x) => [x.number, x.kind, x.blocker])).toEqual([[3, "g2", false], [1, "g1", false], [2, "g2", false]]);
    expect(w.mine[0]).toMatchObject({ projectName: "Project a", role: "Approver", pool: ["Owen"], waitingMs: 9 * H, dueAt: T - 9 * H + 24 * H });
    expect(decisionWaits({ viewer: "dimas", projects: [p("a")], runs, names, now: T }).mine.map((x) => [x.number, x.kind, x.blocker])).toEqual([[4, "parked", true]]);
  });

  it("waiting for others: what the viewer can see but may not take now, with who may take it", () => {
    const w = decisionWaits({ viewer: "dimas", projects: [p("a")], runs, names, now: T });
    // dimas, a Member, takes no one else's request: each is someone else's, with the requester first in its pool.
    const all = ["Rina", "Owen"]; // Ana is the app Admin: named only when no one else may (Q17)
    expect(w.others.map((x) => [x.number, x.kind, x.role, x.pool])).toEqual([[3, "g2", "Approver", all], [1, "g1", "Owner", all], [2, "g2", "Approver", all]]);
    const rina = decisionWaits({ viewer: "rina", projects: [p("a")], runs, names, now: T });
    expect(rina.others.map((x) => x.number)).toEqual([4]);
  });

  it("the deadline is when the wait began plus the project's SLA hours; recorded runs are never a decision", () => {
    const w = decisionWaits({ viewer: "owen", projects: [p("a", { slaHours: 8 } as Partial<HomeProject>)], runs: [...runs, row("a", atG1(9, T), { source: "recorded" })], names, now: T });
    expect(w.mine.map((x) => [x.number, x.dueAt])).toEqual([[4, T - H + 8 * H], [3, T - 9 * H + 8 * H], [1, T - 5 * H + 8 * H], [2, T - 3 * H + 8 * H]]);
    // The decision card on the run's own page says the same moment.
    for (const x of w.mine) expect(decisionDue(x.run, x.kind, 8)!.at, `#${x.number}`).toBe(x.dueAt);
  });

  it("a row carries the run without its log, for the sentence of what it is about", () => {
    const w = decisionWaits({ viewer: "dimas", projects: [p("a")], runs, names, now: T });
    expect(w.mine[0]!.run.stage).toBe("parked");
    expect(w.mine[0]!.run.log.length).toBeLessThanOrEqual(2);
  });
});
