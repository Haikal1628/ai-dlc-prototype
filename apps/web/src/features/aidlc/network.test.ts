import { describe, expect, it } from "vitest";
import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import { deskCountText, deskName, deskStatus, edgesOf, networkOf, recentByDesk, type Network } from "./network";
import { getT } from "./i18n";
import type { RailRole } from "./role-rail";

/** The network view v2 (PRD §12.10.1, 17 Dec 2026): five columns, the eight agents (decision 26), edges between columns. */
const KEYS: StepKey[] = ["request", "triage", "planning", "g1", "building", "ci", "qa", "verified", "g2", "merge"];
const ACTOR: Partial<Record<StepKey, Step["actor"]>> = { request: "Owner", triage: "Orchestrator", planning: "Planner", g1: "Owner", building: "Builder", ci: "CI", qa: "QA", verified: "Orchestrator", g2: "Approver", merge: "Orchestrator" };
/** Steps with `at` current (or stopped), earlier done, later to do; `light` skips planning and G1. */
const flow = (at: StepKey, o: { stopped?: boolean; light?: boolean } = {}): Step[] => KEYS.map((key, i) => {
  const n = KEYS.indexOf(at);
  let state: StepState = i < n ? "done" : i === n ? (o.stopped ? "stopped" : "current") : "todo";
  if (o.light && (key === "planning" || key === "g1")) state = "skipped";
  return { key, label: key, actor: ACTOR[key]!, state };
});
const L = (ci = 0, rework = 0, replan = 0): { ci: Limit; rework: Limit; replan: Limit } => ({ ci: { used: ci, max: 2 }, rework: { used: rework, max: 2 }, replan: { used: replan, max: 1 } });
const edge = (n: Network, from: string, to: string) => edgesOf(n).find((e) => e.from === from && e.to === to)?.state;

const at = (n: Network, id: string) => n.columns.flat().find((d) => d.id === id)!;
const ids = (n: Network) => n.columns.map((c) => c.map((d) => d.id));
const COLUMNS = [["owner"], ["ba", "planner", "architect"], ["designer", "testauto"], ["builder"], ["ci", "security", "qa", "verified", "approver"]];
/** The role rail of a run with every conditional role on, at the System Analyst, the Software Engineer or the CI step. */
const rail = (o: Partial<Record<RailRole["agent"], RailRole["state"]>>, task?: [number, number]): RailRole[] =>
  (["BusinessAnalyst", "Planner", "Architect", "Designer", "TestAutomation", "Builder", "Security", "QA"] as const)
    .map((agent) => ({ agent, state: o[agent] ?? "skipped", ...(task && o[agent] === "now" ? { task: task[0], of: task[1] } : {}) }));

describe("networkOf: five columns, the eight agents", () => {
  it("columns in flow order; triage and merge belong to the system and get no desk", () => {
    const n = networkOf(flow("building"), L());
    expect(ids(n)).toEqual(COLUMNS);
    expect(n.columns.flat().map((d) => d.kind)).toEqual(["person", "agent", "agent", "agent", "agent", "agent", "agent", "system", "agent", "agent", "result", "person"]);
  });

  it("without the run's role list, a conditional role is not assigned and the core roles follow the steps", () => {
    const n = networkOf(flow("building"), L());
    expect(["ba", "architect", "designer", "testauto", "security"].map((id) => at(n, id).state)).toEqual(Array(5).fill("unassigned"));
    expect(["owner", "planner", "builder", "ci", "qa", "verified", "approver"].map((id) => at(n, id).state))
      .toEqual(["done", "done", "working", "todo", "todo", "todo", "todo"]);
  });

  it("with the role list, each agent's desk is its rail state: done, now as working with its task, next and later not started, off the run not assigned", () => {
    const n = networkOf(flow("building"), L(), { rail: rail({ BusinessAnalyst: "done", Planner: "done", Designer: "done", Builder: "now", Security: "later", QA: "next" }, [3, 4]) });
    expect(["ba", "planner", "architect", "designer", "testauto", "builder", "security", "qa"].map((id) => at(n, id).state))
      .toEqual(["done", "done", "unassigned", "done", "unassigned", "working", "todo", "todo"]);
    expect(at(n, "builder")).toMatchObject({ task: 3, of: 4 });
    // On the light path the System Analyst is skipped, not "not assigned": the path decides, not the role list.
    const light = networkOf(flow("building", { light: true }), L(), { rail: rail({ Builder: "now", QA: "next" }) });
    expect(at(light, "planner").state).toBe("skipped");
    // A parked run stops at the agent the rail stopped at.
    expect(at(networkOf(flow("qa", { stopped: true }), L(), { rail: rail({ Builder: "done", Security: "stopped", QA: "later" }) }), "security").state).toBe("stopped");
  });

  it("a person waited on is waiting, an agent at work is working; the loop counters ride on their desks", () => {
    expect(at(networkOf(flow("g1"), L()), "owner").state).toBe("waiting");
    const retry = networkOf(flow("building"), L(1, 0));
    expect(at(retry, "ci").count).toEqual({ kind: "ci", used: 1, max: 2 });
    expect(at(retry, "builder").count).toEqual({ kind: "rework", used: 0, max: 2 });
    expect(at(retry, "planner").count).toEqual({ kind: "replan", used: 0, max: 1 });
    const g2 = networkOf(flow("g2"), L(1));
    expect(["ci", "qa", "verified", "approver"].map((id) => at(g2, id).state)).toEqual(["done", "done", "done", "waiting"]);
  });

  it("the light path skips the System Analyst; no replan counter", () => {
    const n = networkOf(flow("ci", { light: true }), L(1));
    expect(at(n, "planner").state).toBe("skipped");
    expect(at(n, "planner").count).toBeUndefined();
    expect(at(n, "ci").state).toBe("working");
  });

  it("a parked run is stopped at the desk where it stopped, and nothing moves", () => {
    const parked = networkOf(flow("qa", { stopped: true }), L(1, 2, 1));
    expect(at(parked, "qa").state).toBe("stopped");
    expect(edge(parked, "ci", "qa")).toBe("done");
    expect(edgesOf(parked).some((e) => e.state === "active")).toBe(false);
  });

  it("merged: every assigned desk done", () => {
    const merged = KEYS.map((key) => ({ key, label: key, actor: ACTOR[key]!, state: "done" as const }));
    expect(networkOf(merged, L()).columns.flat().filter((d) => d.state !== "unassigned").every((d) => d.state === "done")).toBe(true);
  });
});

describe("edgesOf: handoffs between columns", () => {
  it("each assigned desk to the next column with an assigned desk; the check column in sequence; nothing into or out of a desk not assigned", () => {
    const n = networkOf(flow("building"), L());
    expect(edgesOf(n).map((e) => `${e.from}>${e.to}${e.vertical ? "|" : ""}`)).toEqual(["owner>planner", "planner>builder", "builder>ci", "ci>qa|", "qa>verified|", "verified>approver|"]);
    const all = networkOf(flow("building"), L(), { rail: rail({ BusinessAnalyst: "done", Planner: "done", Architect: "done", Designer: "done", TestAutomation: "done", Builder: "now", Security: "later", QA: "next" }) });
    expect(edgesOf(all).map((e) => `${e.from}>${e.to}${e.vertical ? "|" : ""}`)).toEqual([
      "owner>ba", "owner>planner", "owner>architect", "ba>designer", "ba>testauto", "planner>designer", "planner>testauto", "architect>designer", "architect>testauto",
      "designer>builder", "testauto>builder", "builder>ci", "ci>security|", "security>qa|", "qa>verified|", "verified>approver|",
    ]);
  });

  it("the handoff into the current desk is active; earlier ones done; later ones not yet", () => {
    const n = networkOf(flow("ci"), L(1));
    expect(edgesOf(n).map((e) => e.state)).toEqual(["done", "done", "active", "todo", "todo", "todo"]);
    expect(edge(networkOf(flow("g2"), L()), "verified", "approver")).toBe("active");
  });

  it("a skipped desk is passed through: done once the work is beyond it, the handoff out of it active", () => {
    const n = networkOf(flow("building", { light: true }), L());
    expect(edge(n, "owner", "planner")).toBe("done");
    expect(edge(n, "planner", "builder")).toBe("active");
    const early = networkOf(flow("triage", { light: true }), L());
    expect(edgesOf(early).every((e) => e.state === "todo")).toBe(true);
  });

  it("sent back (PRD 12.10.1 v2): while the Software Engineer fixes, one arc back from the check that failed, CI or QA, with its round", () => {
    const ci = edgesOf(networkOf(flow("building"), L(1, 0)));
    expect(ci.filter((e) => e.back)).toEqual([{ from: "ci", to: "builder", state: "active", vertical: false, back: true, round: { used: 1, max: 2 } }]);
    const qa = edgesOf(networkOf(flow("building"), L(1, 1)));
    expect(qa.filter((e) => e.back).map((e) => `${e.from}>${e.to}`)).toEqual(["qa>builder"]);
    // The check that sent the work back has run: its desk says so, never "Not started" (design review of 77aa326).
    const n = networkOf(flow("building"), L(1, 0));
    expect(at(n, "ci").sentBack).toEqual({ used: 1, max: 2 });
    expect(deskStatus(getT("en"), at(n, "ci"))).toBe("Sent back · round 1 of 2");
    expect(deskStatus(getT("id"), at(n, "ci"))).toBe("Dikembalikan · putaran 1 dari 2");
    expect(deskName(getT("en"), at(n, "ci"))).toBe("CI (system), sent back, CI round 1 of 2");
    const byQa = networkOf(flow("building"), L(1, 1));
    expect(deskStatus(getT("en"), at(byQa, "qa"))).toBe("Sent back · round 1 of 2");
    expect(at(byQa, "ci").sentBack).toBeUndefined();
    // No arc on a first build, or while the checks run.
    expect(edgesOf(networkOf(flow("building"), L())).some((e) => e.back)).toBe(false);
    expect(edgesOf(networkOf(flow("ci"), L(1))).some((e) => e.back)).toBe(false);
  });

  it("extra desks (decision 13): every assigned desk links to every assigned desk in the next column; one source carries the active handoff", () => {
    type D = Network["columns"][number][number];
    const d = (id: string, role: D["role"], state: D["state"]): D => ({ id, role, kind: "agent", state });
    const n: Network = {
      columns: [
        [{ id: "owner", role: "Owner", kind: "person", state: "done" }],
        [d("ba", "BusinessAnalyst", "done"), d("sa", "Planner", "done")],
        [d("uiux", "Designer", "unassigned")],
        [d("fe", "Frontend", "done"), d("be", "Builder", "done"), d("db", "Database", "unassigned")],
        [{ id: "ci", role: "CI", kind: "system", state: "working", from: "be" }, d("qa", "QA", "todo")],
      ],
    };
    const e = edgesOf(n);
    expect(e.filter((x) => [x.from, x.to].some((y) => y === "uiux" || y === "db"))).toEqual([]);
    expect(e.filter((x) => x.to === "fe").map((x) => x.from)).toEqual(["ba", "sa"]);
    expect(edge(n, "be", "ci")).toBe("active");
    expect(edge(n, "fe", "ci")).toBe("done");
    expect(e.filter((x) => x.state === "active")).toHaveLength(1);
  });
});

describe("whose turn: the person a parked run waits on (PRD §12.10.2)", () => {
  it("parked: the deciding person's desk is waited on, and still nothing moves", () => {
    const n = networkOf(flow("qa", { stopped: true }), L(1, 2, 1), { decides: "Approver" });
    expect(["qa", "approver"].map((id) => at(n, id).state)).toEqual(["stopped", "waiting"]);
    expect(edgesOf(n).some((e) => e.state === "active")).toBe(false);
    expect(at(networkOf(flow("qa", { stopped: true }), L(), { decides: "Owner" }), "owner").state).toBe("waiting");
  });
});

describe("deskCountText and deskStatus: a counter only where it means something", () => {
  it("on the desk at work, or once a round was used; never a zero on a done desk", () => {
    const n = networkOf(flow("ci"), L(1, 0, 0));
    expect(deskCountText(getT("en"), at(n, "planner"))).toBeNull();
    expect(deskCountText(getT("en"), at(n, "builder"))).toBeNull();
    expect(deskCountText(getT("en"), at(n, "ci"))).toBe("CI round 1 of 2");
    expect(deskCountText(getT("en"), at(networkOf(flow("ci"), L(1, 1, 0)), "builder"))).toBe("Rework round 1 of 2");
  });
  it("the card's short status line: the state, then the task or the counter", () => {
    const n = networkOf(flow("building"), L(), { rail: rail({ Builder: "now", QA: "next" }, [3, 4]) });
    expect(deskStatus(getT("en"), at(n, "builder"))).toBe("Working · task 3 of 4");
    expect(deskStatus(getT("id"), at(n, "builder"))).toBe("Bekerja · tugas 3 dari 4");
    expect(deskStatus(getT("en"), at(networkOf(flow("ci"), L(1)), "ci"))).toBe("Working · CI round 1 of 2");
    expect(deskStatus(getT("en"), at(n, "architect"))).toBe("Not assigned");
    // A round not used yet stays off the card (it is still in the accessible name and the panel's Tries).
    expect(deskStatus(getT("en"), at(networkOf(flow("building"), L()), "builder"))).toBe("Working");
  });
});

describe("whose turn: \"your turn\" only for a viewer who may decide (same rule as the gate's block)", () => {
  it("another viewer reads whose turn it is by job name", () => {
    const a = at(networkOf(flow("g2"), L()), "approver");
    expect(a).toMatchObject({ state: "waiting", mine: false });
    expect(deskName(getT("en"), a)).toBe("Admin, Admin's turn");
    expect(deskName(getT("id"), a)).toBe("Admin, giliran Admin");
  });
  it("only a waiting desk carries the viewer's turn", () => {
    expect(networkOf(flow("g2"), L(), { mine: true }).columns.flat().filter((d) => d.mine).map((d) => d.id)).toEqual(["approver"]);
  });
});

describe("deskName: the accessible name says who, the state and the counter in words", () => {
  it("English and Indonesian", () => {
    expect(deskName(getT("en"), at(networkOf(flow("building"), L(1)), "builder"))).toBe("Software Engineer, working, Rework round 0 of 2");
    expect(deskName(getT("en"), at(networkOf(flow("ci"), L(1)), "ci"))).toBe("CI (system), working, CI round 1 of 2");
    const light = at(networkOf(flow("building", { light: true }), L()), "planner");
    expect(deskName(getT("en"), light)).toBe("System Analyst, skipped (light path)");
    expect(deskName(getT("id"), light)).toBe("Analis Sistem, dilewati (jalur ringan)");
    expect(deskName(getT("en"), at(networkOf(flow("building"), L()), "security"))).toBe("Security Engineer, not assigned, no cost");
    expect(deskName(getT("en"), { id: "db", role: "Database", kind: "agent", state: "unassigned" })).toBe("Database Engineer, not assigned, no cost");
    const g2 = at(networkOf(flow("g2"), L(), { mine: true }), "approver");
    expect(deskName(getT("en"), g2)).toBe("Admin, your turn");
    expect(deskName(getT("id"), g2)).toBe("Admin, giliran Anda");
    expect(deskName(getT("id"), at(networkOf(flow("ci"), L()), "qa"))).toBe("QA Engineer, belum mulai");
  });
});

describe("recentByDesk: the panel's recent activity (v2)", () => {
  it("each desk's three latest events, newest first, by the actor who wrote them; the Orchestrator has no desk", () => {
    const e = (seq: number, actor: string, title: string) => ({ seq, at: seq * 1000, actor, title }) as unknown as Parameters<typeof recentByDesk>[0][number];
    const log = [e(1, "Owner", "a"), e(2, "Builder", "b1"), e(3, "Orchestrator", "o"), e(4, "Builder", "b2"), e(5, "CI", "c"), e(6, "Builder", "b3"), e(7, "Builder", "b4"), e(8, "TestAutomation", "t")];
    const r = recentByDesk(log, (x) => x.title.toUpperCase());
    expect(r.builder).toEqual([{ text: "B4", at: 7000 }, { text: "B3", at: 6000 }, { text: "B2", at: 4000 }]);
    expect(r.testauto).toEqual([{ text: "T", at: 8000 }]);
    expect(Object.keys(r).sort()).toEqual(["builder", "ci", "owner", "testauto"]);
  });
});
