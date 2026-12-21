import { describe, expect, it } from "vitest";
import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import { deskCountText, deskName, edgesOf, networkOf, type Network } from "./network";
import { getT } from "./i18n";

/** The network view (PRD §12.10, decision 22): desks in four columns from the stepper's steps, edges between columns. */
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
const states = (n: Network) => n.columns.map((c) => c.map((d) => `${d.id}:${d.state}`));
const edge = (n: Network, from: string, to: string) => edgesOf(n).find((e) => e.from === from && e.to === to)?.state;

describe("networkOf: today's flow as desks", () => {
  it("four columns in flow order; triage and merge belong to the system and get no desk", () => {
    const n = networkOf(flow("building"), L());
    expect(n.columns.map((c) => c.map((d) => d.id))).toEqual([["owner"], ["planner"], ["builder"], ["ci", "qa", "verified", "approver"]]);
    expect(states(n)).toEqual([["owner:done"], ["planner:done"], ["builder:working"], ["ci:todo", "qa:todo", "verified:todo", "approver:todo"]]);
    expect(n.columns.flat().map((d) => d.kind)).toEqual(["person", "agent", "agent", "system", "agent", "result", "person"]);
  });

  it("a person waited on is waiting, an agent at work is working; the loop counters ride on their desks", () => {
    const g1 = networkOf(flow("g1"), L());
    expect(states(g1)[0]).toEqual(["owner:waiting"]);
    const retry = networkOf(flow("building"), L(1, 0));
    expect(retry.columns[3]![0]!.count).toEqual({ kind: "ci", used: 1, max: 2 });
    expect(retry.columns[2]![0]!.count).toEqual({ kind: "rework", used: 0, max: 2 });
    expect(retry.columns[1]![0]!.count).toEqual({ kind: "replan", used: 0, max: 1 });
    const g2 = networkOf(flow("g2"), L(1));
    expect(states(g2)[3]).toEqual(["ci:done", "qa:done", "verified:done", "approver:waiting"]);
  });

  it("the light path skips the System Analyst; the Owner's desk follows the request; no replan counter", () => {
    const n = networkOf(flow("ci", { light: true }), L(1));
    expect(states(n)).toEqual([["owner:done"], ["planner:skipped"], ["builder:done"], ["ci:working", "qa:todo", "verified:todo", "approver:todo"]]);
    expect(n.columns[1]![0]!.count).toBeUndefined();
  });

  it("a parked run is stopped at the desk where it stopped", () => {
    const parked = networkOf(flow("qa", { stopped: true }), L(1, 2, 1));
    expect(states(parked)[3]).toEqual(["ci:done", "qa:stopped", "verified:todo", "approver:todo"]);
    // Nothing moves while a run is parked: the handoff into the stopped desk is done, not active.
    expect(edge(parked, "ci", "qa")).toBe("done");
    expect(edgesOf(parked).some((e) => e.state === "active")).toBe(false);
  });

  it("merged: every desk done", () => {
    const merged = KEYS.map((key) => ({ key, label: key, actor: ACTOR[key]!, state: "done" as const }));
    expect(networkOf(merged, L()).columns.flat().every((d) => d.state === "done")).toBe(true);
  });
});

describe("edgesOf: handoffs between columns", () => {
  it("each desk to the next column's desks, the verification column in sequence; never a line skipping a column", () => {
    const n = networkOf(flow("building"), L());
    expect(edgesOf(n).map((e) => `${e.from}>${e.to}${e.vertical ? "|" : ""}`)).toEqual(["owner>planner", "planner>builder", "builder>ci", "ci>qa|", "qa>verified|", "verified>approver|"]);
  });

  it("the handoff into the current desk is active; earlier ones done; later ones not yet", () => {
    const n = networkOf(flow("ci"), L(1));
    expect(edgesOf(n).map((e) => e.state)).toEqual(["done", "done", "active", "todo", "todo", "todo"]);
    // A person waited on is a handoff in progress too.
    expect(edge(networkOf(flow("g2"), L()), "verified", "approver")).toBe("active");
  });

  it("a skipped desk is passed through: done once the work is beyond it, the handoff out of it active", () => {
    const n = networkOf(flow("building", { light: true }), L());
    expect(edge(n, "owner", "planner")).toBe("done");
    expect(edge(n, "planner", "builder")).toBe("active");
    const early = networkOf(flow("triage", { light: true }), L());
    expect(edgesOf(early).every((e) => e.state === "todo")).toBe(true);
  });

  it("field desks (decision 13): every assigned desk links to every assigned desk in the next column; an unassigned desk has no line; one source carries the active handoff", () => {
    type D = Network["columns"][number][number];
    const d = (id: string, role: D["role"], state: D["state"]): D => ({ id, role, kind: "agent", state });
    const n: Network = {
      columns: [
        [{ id: "owner", role: "Owner", kind: "person", state: "done" }],
        [d("ba", "BA", "done"), d("sa", "Planner", "done")],
        [d("uiux", "UIUX", "unassigned"), d("fe", "Frontend", "done"), d("be", "Backend", "done"), d("db", "Database", "unassigned")],
        [{ id: "ci", role: "CI", kind: "system", state: "working", from: "be" }, d("qa", "QA", "todo")],
      ],
    };
    const e = edgesOf(n);
    expect(e.filter((x) => x.from === "uiux" || x.to === "uiux" || x.from === "db" || x.to === "db")).toEqual([]);
    expect(e.filter((x) => x.to === "fe").map((x) => x.from)).toEqual(["ba", "sa"]);
    expect(edge(n, "be", "ci")).toBe("active");
    expect(edge(n, "fe", "ci")).toBe("done");
    expect(e.filter((x) => x.state === "active")).toHaveLength(1);
  });
});

describe("whose turn: the person a parked run waits on (PRD §12.10.2)", () => {
  it("parked: the deciding person's desk is waited on, and still nothing moves", () => {
    const n = networkOf(flow("qa", { stopped: true }), L(1, 2, 1), { decides: "Approver" });
    expect(states(n)[3]).toEqual(["ci:done", "qa:stopped", "verified:todo", "approver:waiting"]);
    expect(edgesOf(n).some((e) => e.state === "active")).toBe(false);
    expect(networkOf(flow("qa", { stopped: true }), L(), { decides: "Owner" }).columns[0]![0]!.state).toBe("waiting");
  });
});

describe("deskCountText: a counter only where it means something", () => {
  it("on the desk at work, or once a round was used; never a zero on a done desk", () => {
    const n = networkOf(flow("ci"), L(1, 0, 0));
    const [planner, builder, ci] = [n.columns[1]![0]!, n.columns[2]![0]!, n.columns[3]![0]!];
    expect(deskCountText(getT("en"), planner)).toBeNull();
    expect(deskCountText(getT("en"), builder)).toBeNull();
    expect(deskCountText(getT("en"), ci)).toBe("CI round 1 of 2");
    expect(deskCountText(getT("en"), networkOf(flow("ci"), L(1, 1, 0)).columns[2]![0]!)).toBe("Rework round 1 of 2");
    expect(deskCountText(getT("en"), networkOf(flow("ci"), L(0, 0, 0)).columns[3]![0]!)).toBe("CI round 0 of 2");
  });
});

describe("whose turn: \"your turn\" only for a viewer who may decide (same rule as the gate's block)", () => {
  it("another viewer reads whose turn it is by job name", () => {
    const g2 = networkOf(flow("g2"), L()).columns[3]!;
    expect(g2[3]).toMatchObject({ state: "waiting", mine: false });
    expect(deskName(getT("en"), g2[3]!)).toBe("Admin, Admin's turn");
    expect(deskName(getT("id"), g2[3]!)).toBe("Admin, giliran Admin");
  });
  it("only a waiting desk carries the viewer's turn", () => {
    const n = networkOf(flow("g2"), L(), { mine: true });
    expect(n.columns.flat().filter((d) => d.mine).map((d) => d.id)).toEqual(["approver"]);
  });
});

describe("deskName: the accessible name says who, the state and the counter in words", () => {
  it("English and Indonesian", () => {
    const n = networkOf(flow("building"), L(1));
    const [builder] = n.columns[2]!;
    expect(deskName(getT("en"), builder!)).toBe("Software Engineer, working, Rework round 0 of 2");
    const ci = networkOf(flow("ci"), L(1)).columns[3]![0]!;
    expect(deskName(getT("en"), ci)).toBe("CI (system), working, CI round 1 of 2");
    const light = networkOf(flow("building", { light: true }), L()).columns[1]![0]!;
    expect(deskName(getT("en"), light)).toBe("System Analyst, skipped (light path)");
    expect(deskName(getT("id"), light)).toBe("Analis Sistem, dilewati (jalur ringan)");
    expect(deskName(getT("en"), { id: "db", role: "Database", kind: "agent", state: "unassigned" })).toBe("Database Engineer, not assigned, no cost");
    const g2 = networkOf(flow("g2"), L(), { mine: true }).columns[3]!;
    expect(deskName(getT("en"), g2[3]!)).toBe("Admin, your turn");
    expect(deskName(getT("id"), g2[3]!)).toBe("Admin, giliran Anda");
    expect(deskName(getT("en"), networkOf(flow("ci"), L()).columns[3]![1]!)).toBe("QA Engineer, not started");
    expect(deskName(getT("id"), networkOf(flow("ci"), L()).columns[3]![1]!)).toBe("QA Engineer, belum mulai");
  });
});
