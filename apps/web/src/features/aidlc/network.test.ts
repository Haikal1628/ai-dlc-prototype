import { describe, expect, it } from "vitest";
import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { deskCountText, deskName, deskStatus, edgesOf, handedOn, lineName, networkOf, recentByDesk, sentBackBy, type Edge, type Network } from "./network";
import { linePath, placesOf } from "./network-shape";
import { getT } from "./i18n";
import type { RailRole } from "./role-rail";

/** The network view v3 (PRD §12.10.1, decision 22): two people, six agents and the automatic checks' gate, lines between columns. */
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
const COLUMNS = [["owner"], ["planner", "architect"], ["designer"], ["builder"], ["ci"], ["security", "qa"], ["approver"]];
/** The role rail of a run, each role off the run unless named. */
const rail = (o: Partial<Record<RailRole["agent"], RailRole["state"]>>, task?: [number, number]): RailRole[] =>
  (["Planner", "Architect", "Designer", "Builder", "Security", "QA"] as const)
    .map((agent) => ({ agent, state: o[agent] ?? "skipped", ...(task && o[agent] === "now" ? { task: task[0], of: task[1] } : {}) }));
const ALL = rail({ Planner: "done", Architect: "done", Designer: "done", Builder: "now", Security: "next", QA: "later" });
const names = (es: Edge[]) => es.map((e) => `${e.from}>${e.to}`);

describe("networkOf: six agents, two people, one gate", () => {
  it("columns in flow order; triage, the Verified PR and merge get no desk, and neither do the retired roles", () => {
    const n = networkOf(flow("building"), L());
    expect(ids(n)).toEqual(COLUMNS);
    expect(n.columns.flat().map((d) => d.kind)).toEqual(["person", "agent", "agent", "agent", "agent", "gate", "agent", "agent", "person"]);
    expect(ids(networkOf(flow("building"), L(), { rail: [{ agent: "BusinessAnalyst", state: "done" }, { agent: "TestAutomation", state: "done" }, ...ALL] }))).toEqual(COLUMNS);
  });

  it("without the run's role list, a conditional role is not assigned and the core roles follow the steps", () => {
    const n = networkOf(flow("building"), L());
    expect(["architect", "designer", "security"].map((id) => at(n, id).state)).toEqual(Array(3).fill("unassigned"));
    expect(["owner", "planner", "builder", "ci", "qa", "approver"].map((id) => at(n, id).state)).toEqual(["done", "done", "working", "todo", "todo", "todo"]);
  });

  it("a desk whose agent is turned off says that, not that the request had no need for it", () => {
    const n = networkOf(flow("building"), L(), { rail: [{ agent: "Architect", state: "skipped", off: true }, { agent: "Designer", state: "skipped" }] });
    const [architect, designer] = [at(n, "architect"), at(n, "designer")];
    expect([architect.state, designer.state]).toEqual(["unassigned", "unassigned"]);
    expect([deskStatus(getT("id"), architect), deskStatus(getT("id"), designer)]).toEqual(["Dimatikan", "Tidak ditugaskan"]);
    expect(deskName(getT("en"), architect)).toBe("Solution Architect, turned off, no cost");
  });

  it("with the role list, each agent is its rail state: done, now as working with its task, next and later not started, off the run not assigned", () => {
    const n = networkOf(flow("building"), L(), { rail: rail({ Planner: "done", Designer: "done", Builder: "now", Security: "later", QA: "next" }, [3, 4]) });
    expect(["planner", "architect", "designer", "builder", "security", "qa"].map((id) => at(n, id).state)).toEqual(["done", "unassigned", "done", "working", "todo", "todo"]);
    expect(at(n, "builder")).toMatchObject({ task: 3, of: 4 });
    // On the light path the System Analyst is skipped, not "not assigned": the path decides, not the role list.
    expect(at(networkOf(flow("building", { light: true }), L(), { rail: rail({ Builder: "now", QA: "next" }) }), "planner").state).toBe("skipped");
    // A parked run stops at the agent the rail stopped at.
    expect(at(networkOf(flow("qa", { stopped: true }), L(), { rail: rail({ Builder: "done", Security: "stopped", QA: "later" }) }), "security").state).toBe("stopped");
  });

  it("a person waited on is waiting, an agent at work is working; the loop counters ride on their desks", () => {
    expect(at(networkOf(flow("g1"), L()), "owner").state).toBe("waiting");
    const retry = networkOf(flow("building"), L(1, 0));
    expect(at(retry, "ci").count).toEqual({ kind: "ci", used: 1, max: 2 });
    expect(at(retry, "builder").count).toEqual({ kind: "rework", used: 0, max: 2 });
    expect(at(retry, "planner").count).toEqual({ kind: "replan", used: 0, max: 1 });
    expect(["ci", "qa", "approver"].map((id) => at(networkOf(flow("g2"), L(1)), id).state)).toEqual(["done", "done", "waiting"]);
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
    // A finished Security review hands nothing on to the Admin a parked run waits on.
    const waits = networkOf(flow("qa", { stopped: true }), L(), { decides: "Approver", rail: rail({ Planner: "done", Builder: "done", Security: "done", QA: "stopped" }) });
    expect(edgesOf(waits).some((e) => e.state === "active")).toBe(false);
  });

  it("merged: every assigned desk done", () => {
    const merged = KEYS.map((key) => ({ key, label: key, actor: ACTOR[key]!, state: "done" as const }));
    expect(networkOf(merged, L()).columns.flat().filter((d) => d.state !== "unassigned").every((d) => d.state === "done")).toBe(true);
  });
});

describe("edgesOf: lines between neighbouring columns", () => {
  it("each assigned desk to the next column with an assigned desk; nothing into or out of a desk not assigned", () => {
    expect(names(edgesOf(networkOf(flow("building"), L())))).toEqual(["owner>planner", "planner>builder", "builder>ci", "ci>qa", "qa>approver"]);
    expect(names(edgesOf(networkOf(flow("building"), L(), { rail: ALL })))).toEqual([
      "owner>planner", "owner>architect", "planner>designer", "architect>designer", "designer>builder", "builder>ci",
      "ci>security", "ci>qa", "security>approver", "qa>approver",
    ]);
  });

  it("the handoff into the current desk is active; earlier ones done; later ones not yet", () => {
    const n = networkOf(flow("ci"), L());
    expect(edgesOf(n).map((e) => e.state)).toEqual(["done", "done", "active", "todo", "todo"]);
    expect(edge(networkOf(flow("g2"), L()), "qa", "approver")).toBe("active");
  });

  it("a skipped desk gets and gives nothing: the light path goes from the Product Owner straight to the Software Engineer", () => {
    const n = networkOf(flow("building", { light: true }), L());
    expect(names(edgesOf(n))).toEqual(["owner>builder", "builder>ci", "ci>qa", "qa>approver"]);
    expect(edge(n, "owner", "builder")).toBe("active");
    expect(edgesOf(networkOf(flow("triage", { light: true }), L())).every((e) => e.state === "todo")).toBe(true);
  });

  it("sent back by the checks: no extra line, the line between the Software Engineer and the gate runs back", () => {
    const n = networkOf(flow("building"), L(1, 0));
    const es = edgesOf(n);
    expect(names(es)).toEqual(["owner>planner", "planner>builder", "builder>ci", "ci>qa", "qa>approver"]);
    expect(names(es.filter((e) => e.back))).toEqual(["builder>ci"]);
    // The way in is behind it: only the line the work came back on moves.
    expect(es.filter((e) => e.state === "active")).toEqual([{ from: "builder", to: "ci", state: "active", back: true }]);
    expect(at(n, "ci").sentBack).toEqual({ used: 1, max: 2 });
    expect(deskStatus(getT("en"), at(n, "ci"))).toBe("Sent back to fix · 1 of 2");
    expect(deskStatus(getT("id"), at(n, "ci"))).toBe("Dikembalikan · 1 dari 2");
    expect(deskName(getT("en"), at(n, "ci"))).toBe("Automatic checks, sent back to fix, Check round 1 of 2");
  });

  it("sent back by QA or Security: the line from the gate to that check runs back too (ruling 5, 23 Dec 2026)", () => {
    expect(names(edgesOf(networkOf(flow("building"), L(1, 1))).filter((e) => e.back))).toEqual(["builder>ci", "ci>qa"]);
    const sec = networkOf(flow("building"), L(0, 1), { rail: ALL, sentBackBy: "security" });
    // The gate let that change through: it passed, and says who sent the work back past it.
    expect(at(sec, "ci")).toMatchObject({ state: "done", sentBack: { used: 1, max: 2, by: "security" } });
    expect(deskName(getT("en"), at(sec, "ci"))).toBe("Automatic checks, passed, then sent back to fix by the Security Engineer, Send-back 1 of 2");
    expect(names(edgesOf(sec).filter((e) => e.back))).toEqual(["builder>ci", "ci>security"]);
    expect(at(sec, "qa").sentBack).toBeUndefined();
    // The log knows better than the counters: CI failed on the rework, or nothing sent it back.
    expect(names(edgesOf(networkOf(flow("building"), L(1, 1), { sentBackBy: "ci" })).filter((e) => e.back))).toEqual(["builder>ci"]);
    expect(edgesOf(networkOf(flow("building"), L(1, 1), { sentBackBy: null })).some((e) => e.back)).toBe(false);
    // Nothing runs back on a first build, or while the checks run.
    expect(edgesOf(networkOf(flow("building"), L())).some((e) => e.back)).toBe(false);
    expect(edgesOf(networkOf(flow("ci"), L(1))).some((e) => e.back)).toBe(false);
  });
});

const ev = (seq: number, o: Partial<RunEvent>) => ({ seq, at: seq * 1000, actor: "Orchestrator", kind: "step", title: "Work handed over", text: "", ...o }) as RunEvent;
const V = "a".repeat(64), W = "b".repeat(64);
const hand = (seq: number, from: string, to: string, files: string[], version = V) =>
  ev(seq, { handoff: { from, to, artifacts: files.map((path) => ({ path, version })) } as RunEvent["handoff"] });

describe("sentBackBy: which check sent the work back last, from the log", () => {
  it("the latest failure, and none after a passing verdict, a green CI or a new plan", () => {
    const ciFail = ev(1, { actor: "CI", title: "CI failed (1/2)" }), green = ev(2, { actor: "CI", title: "CI green" });
    const sec = ev(3, { actor: "Security", title: "Security review: work sent back", security: { counts: { Low: 0, Medium: 1, High: 0, Critical: 0 }, returned: true } });
    const fail = ev(3, { actor: "QA", title: "QA verdict: FAIL" }), pass = ev(3, { actor: "QA", title: "QA verdict: PASS" });
    expect(sentBackBy([])).toBeNull();
    expect(sentBackBy([ciFail])).toBe("ci");
    expect(sentBackBy([ciFail, green])).toBeNull();
    expect(sentBackBy([ciFail, green, sec])).toBe("security");
    expect(sentBackBy([ciFail, green, fail])).toBe("qa");
    expect(sentBackBy([ciFail, green, pass])).toBeNull();
    expect(sentBackBy([green, fail, ev(4, { actor: "Planner", title: "Plan ready" })])).toBeNull();
    expect(sentBackBy([green, fail, ev(4, { actor: "CI", title: "CI failed (1/2)" })])).toBe("ci");
  });
});

describe("handedOn: the artifact handed over on a line, from the log only (Q34)", () => {
  const e = (from: string, to: string, o: Partial<Edge> = {}): Edge => ({ from, to, state: "done", ...o });
  it("an agent's files with their versions and time, the latest handoff", () => {
    const log = [hand(3, "Planner", "Designer", ["spec.md"], V), hand(9, "Planner", "Designer", ["spec.md", "plan.md"], W)];
    expect(handedOn(e("planner", "designer"), log)).toEqual({ what: "files", at: 9000, seq: 9, from: "Planner", to: "Designer", files: [{ path: "spec.md", version: W }, { path: "plan.md", version: W }] });
    // The System Analyst hands to the Solution Architect in the same column: it is still what this desk handed on.
    expect(handedOn(e("planner", "designer"), [hand(3, "Planner", "Architect", ["plan.md"])])?.to).toBe("Architect");
    expect(handedOn(e("architect", "designer"), log)).toBeNull();
  });
  it("the request from the person who sent it", () => {
    expect(handedOn(e("owner", "planner"), [ev(1, { actor: "Owner", title: "Request sent" })])).toEqual({ what: "request", at: 1000, seq: 1, files: [] });
  });
  it("the change into the checks at its push, with the files once the log has them; an older round's files never pass as this one's", () => {
    const push = ev(5, { actor: "Builder", title: "Code and self-tests pushed (effort medium)" });
    expect(handedOn(e("builder", "ci"), [push])).toEqual({ what: "code", at: 5000, seq: 5, from: "Builder", files: [] });
    const h = hand(7, "Builder", "QA", ["src/a.ts"]);
    expect(handedOn(e("builder", "ci"), [push, h])?.files).toEqual([{ path: "src/a.ts", version: V }]);
    expect(handedOn(e("builder", "ci"), [push, h, ev(9, { actor: "Builder", title: "Fix pushed (effort high)" })])).toEqual({ what: "code", at: 9000, seq: 9, from: "Builder", files: [] });
  });
  it("out of the gate, what the check got; out of QA, the evidence bundle; out of Security, its review", () => {
    const log = [hand(6, "Builder", "Security", ["src/a.ts"]), hand(7, "Security", "QA", ["security-review.md"]), ev(8, { title: "Verified PR: waiting for G2" })];
    expect(handedOn(e("ci", "security"), log)?.files[0]!.path).toBe("src/a.ts");
    expect(handedOn(e("ci", "qa"), log)).toMatchObject({ from: "Security", to: "QA" });
    expect(handedOn(e("security", "approver"), log)?.files[0]!.path).toBe("security-review.md");
    expect(handedOn(e("qa", "approver"), log)).toEqual({ what: "evidence", at: 8000, seq: 8, from: "QA", files: [] });
  });
  it("on a line that runs back, what came back: the failed checks, or the check's findings", () => {
    const ciFail = ev(4, { actor: "CI", title: "CI failed (1/2)" });
    expect(handedOn(e("builder", "ci", { back: true }), [ciFail])).toEqual({ what: "checks", at: 4000, seq: 4, files: [] });
    const log = [ev(5, { actor: "QA", title: "QA verdict: FAIL" }), hand(6, "QA", "Builder", ["qa-verdict.json"])];
    for (const x of [e("builder", "ci", { back: true }), e("ci", "qa", { back: true })]) expect(handedOn(x, log)).toMatchObject({ from: "QA", to: "Builder", files: [{ path: "qa-verdict.json" }] });
  });
  it("nothing recorded is null, never made up", () => {
    for (const [a, b] of [["owner", "planner"], ["planner", "designer"], ["builder", "ci"], ["ci", "qa"], ["qa", "approver"]] as const) expect(handedOn(e(a, b), [])).toBeNull();
  });
});

describe("lineName: a line's accessible name", () => {
  it("who to whom and the state in words, in both languages", () => {
    expect(lineName(getT("en"), { from: "planner", to: "designer", state: "done" })).toBe("System Analyst to UI/UX Designer, handed over");
    expect(lineName(getT("en"), { from: "builder", to: "ci", state: "active", back: true })).toBe("Software Engineer to Automatic checks, sent back to fix");
    expect(lineName(getT("id"), { from: "ci", to: "qa", state: "todo" })).toBe("Pemeriksaan otomatis ke QA Engineer, belum diserahkan");
  });
});

describe("the drawing's places and lines", () => {
  const size = { w: 840, h: 540 };
  it("even columns, symmetric about the middle line (ruling 4)", () => {
    const p = placesOf(networkOf(flow("building"), L(), { rail: ALL }), size);
    const xs = COLUMNS.map((c) => p.get(c[0]!)!.x);
    expect(xs.slice(1).map((x, i) => x - xs[i]!)).toEqual(Array(6).fill(120));
    for (const id of ["owner", "designer", "builder", "ci", "approver"]) expect(p.get(id)!.y).toBe(270);
    expect(p.get("planner")!.y + p.get("architect")!.y).toBe(540);
    expect(p.get("security")!.y).toBe(p.get("planner")!.y);
  });
  it("a line ends at the circles' edges; one past an empty column goes level first, clear of the circle it passes", () => {
    const p = placesOf(networkOf(flow("ci"), L()), size);
    expect(linePath(p.get("builder")!, p.get("ci")!, size.w / 7)).toMatch(/^M 453 270 C /);
    const over = linePath(p.get("planner")!, p.get("builder")!, size.w / 7);
    expect(over).toContain(` L 300 ${p.get("planner")!.y} C `);
    expect(270 - p.get("planner")!.y).toBeGreaterThan(p.get("designer")!.r);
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
    expect(deskCountText(getT("en"), at(n, "ci"))).toBe("Check round 1 of 2");
    expect(deskCountText(getT("en"), at(networkOf(flow("ci"), L(1, 1, 0)), "builder"))).toBe("Send-back 1 of 2");
  });
  it("the card's short status line: the state, then the task or the counter", () => {
    const n = networkOf(flow("building"), L(), { rail: rail({ Builder: "now", QA: "next" }, [3, 4]) });
    expect(deskStatus(getT("en"), at(n, "builder"))).toBe("Working · task 3 of 4");
    expect(deskStatus(getT("id"), at(n, "builder"))).toBe("Bekerja · tugas 3 dari 4");
    expect(deskStatus(getT("en"), at(networkOf(flow("ci"), L(1)), "ci"))).toBe("Working · Check round 1 of 2");
    expect(deskStatus(getT("en"), at(n, "architect"))).toBe("Not assigned");
    // What the two planning roles hand on is always the same kind of thing, so their done line names it (mockup).
    expect(deskStatus(getT("en"), at(networkOf(flow("ci"), L(), { rail: ALL }), "designer"))).toBe("Done · screen design");
    expect(deskStatus(getT("en"), at(n, "planner"))).toBe("Not assigned");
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
    expect(deskName(getT("en"), at(networkOf(flow("building"), L(1)), "builder"))).toBe("Software Engineer, working, Send-back 0 of 2");
    expect(deskName(getT("en"), at(networkOf(flow("ci"), L(1)), "ci"))).toBe("Automatic checks, working, Check round 1 of 2");
    const light = at(networkOf(flow("building", { light: true }), L()), "planner");
    expect(deskName(getT("en"), light)).toBe("System Analyst, skipped (small change)");
    expect(deskName(getT("id"), light)).toBe("Analis Sistem, dilewati (perubahan kecil)");
    expect(deskName(getT("en"), at(networkOf(flow("building"), L()), "security"))).toBe("Security Engineer, not assigned, no cost");
    const g2 = at(networkOf(flow("g2"), L(), { mine: true }), "approver");
    expect(deskName(getT("en"), g2)).toBe("Admin, your turn");
    expect(deskName(getT("id"), g2)).toBe("Admin, giliran Anda");
    expect(deskName(getT("en"), g2, "Dimas")).toBe("Dimas, Admin, your turn");
    expect(deskName(getT("id"), at(networkOf(flow("ci"), L()), "qa"))).toBe("QA Engineer, belum mulai");
  });
});

describe("recentByDesk: the panel's recent activity (v2)", () => {
  it("each desk's three latest events, newest first, by the actor who wrote them; the Orchestrator has no desk", () => {
    const e = (seq: number, actor: string, title: string) => ({ seq, at: seq * 1000, actor, title }) as unknown as Parameters<typeof recentByDesk>[0][number];
    const log = [e(1, "Owner", "a"), e(2, "Builder", "b1"), e(3, "Orchestrator", "o"), e(4, "Builder", "b2"), e(5, "CI", "c"), e(6, "Builder", "b3"), e(7, "Builder", "b4"), e(8, "TestAutomation", "t")];
    const r = recentByDesk(log, (x) => x.title.toUpperCase());
    expect(r.builder).toEqual([{ text: "B4", at: 7000, seq: 7 }, { text: "B3", at: 6000, seq: 6 }, { text: "B2", at: 4000, seq: 4 }]);
    expect(Object.keys(r).sort()).toEqual(["TestAutomation", "builder", "ci", "owner"]);
  });
});
