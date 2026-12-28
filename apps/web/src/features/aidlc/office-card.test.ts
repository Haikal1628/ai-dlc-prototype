import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { costBy, officeCard, officeDetail, officeStatus } from "./office-card";
import { networkOf, type Desk, type Network } from "./network";
import { OFFICE_ROLE } from "./office-layout";
import type { OfficeScene } from "./office-model";

const scene = {
  turn: "owner",
  who: { owner: { place: "table", doing: "wait" }, builder: { place: "desk", doing: "work" }, qa: { place: "desk", doing: "idle" } },
} as unknown as OfficeScene;

describe("the 3D office's roster words (PRD 12.12.7)", () => {
  const t = getT("en");
  it("names the role, its status from the desk (with its counter), and the run it is on", () => {
    expect(officeCard(t, scene, "builder", { status: "Working · Task 2 of 5", run: "#3 Add a due date" }))
      .toEqual({ title: "Software Engineer", lines: ["Working · Task 2 of 5", "#3 Add a due date"] });
  });
  it("without a desk status, says where they are and what they do; a free agent is on no run", () => {
    expect(officeCard(t, scene, "qa", { run: "#3 Add a due date" })).toEqual({ title: "QA Engineer", lines: ["At their desk · free"] });
  });
  it("an agent at work on another request says which, and nothing of the one on screen", () => {
    const o = { status: "done", run: "#3 Add a due date", elsewhere: "#5 Add a hotel page" };
    expect(officeCard(t, scene, "qa", o)).toEqual({ title: "QA Engineer", lines: ["Working on #5 Add a hotel page"] });
    expect(officeDetail(t, scene, "qa", { ...o, now: "The Software Engineer is building.", cost: 2 }))
      .toEqual({ title: "QA Engineer", status: "Working", tone: "work", doing: "Working on #5 Add a hotel page", rows: [], work: false });
  });
  it("a person whose turn it is: the decision waits on them", () => {
    expect(officeCard(t, scene, "owner", { run: "#3 Add a due date" }).lines).toEqual(["At the round table · waiting", "#3 Add a due date", "Waiting on their decision"]);
    // Their desk in the 2D network may say "Done" (they sent the request): on their turn the office's own words win.
    expect(officeCard(t, scene, "owner", { status: "Done", run: "#3" }).lines[0]).toBe("At the round table · waiting");
  });
  it("the same words in Indonesian", () => {
    const id = officeCard(getT("id"), scene, "owner", { run: "#3" });
    expect(id.lines).toEqual(["Di meja bundar · menunggu", "#3", "Menunggu keputusannya"]);
  });
});

describe("the card of whoever was chosen (PRD 12.12.7, 1.06)", () => {
  const t = getT("en");
  const L = { ci: { used: 0, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } };
  const KEYS = ["request", "triage", "planning", "g1", "building", "ci", "qa", "verified", "g2", "merge"] as const;
  const at = KEYS.indexOf("building");
  const net = networkOf(KEYS.map((key, i) => ({ key, label: key, actor: "Orchestrator", state: i < at ? "done" : i === at ? "current" : "todo" })), L);
  const desk = (n: Network, id: string) => n.columns.flat().find((d) => d.id === id) as Desk;
  const detail = (who: "builder" | "qa" | "owner" | "designer", o: { cost?: number; net?: Network } = {}) => officeDetail(t, scene, who, { net, now: "Building the change.", ...o });

  it("whoever works: the run's own sentence, whose work reached them, who gets theirs, and what they have cost", () => {
    const d = detail("builder", { cost: 0.12 });
    expect(d).toMatchObject({ title: "Software Engineer", tone: "work", doing: "Building the change.", work: true });
    expect(d.rows.map(([k]) => k)).toEqual(["Got from", "Hands to", "Cost"]);
    expect(d.rows.at(-1)).toEqual(["Cost", "$0.12"]);
  });
  it("someone whose turn comes later isn't shown as working or waiting", () => {
    const later = detail("qa", { cost: 0 });
    expect(later.tone).toBe("idle");
    expect(later.doing).toBe(t("net.doing.todo"));
  });
  it("a person has no cost and no work to open; on their turn the card says so", () => {
    const d = detail("owner", { cost: 3 });
    expect(d.rows.map(([k]) => k)).not.toContain("Cost");
    expect(d).toMatchObject({ work: false, tone: "wait", doing: "Waiting on their decision" });
  });
  it("a role this run doesn't call has no hand-overs, no cost and nothing to open", () => {
    const n: Network = { ...net, columns: net.columns.map((c) => c.map((d) => (d.id === "qa" ? { ...d, state: "unassigned" as const } : d))) };
    expect(desk(n, "qa").state).toBe("unassigned");
    expect(detail("qa", { net: n, cost: 0 })).toMatchObject({ rows: [], work: false, tone: "idle" });
  });
  it("one turned off for the project says that, as the 2D network does", () => {
    const n: Network = { ...net, columns: net.columns.map((c) => c.map((d) => (d.id === "designer" ? { ...d, state: "unassigned" as const, off: true } : d))) };
    expect(officeDetail(t, { ...scene, who: { ...scene.who, designer: { place: "desk", doing: "idle" } } }, "designer", { net: n, now: "" })).toMatchObject({ doing: t("net.doing.off"), rows: [], work: false });
  });
  it("nobody works: whoever had the step is waiting, not working; the others keep their own words", () => {
    expect(officeStatus(t, net, null).builder).toMatch(/^Working/);
    const held = officeStatus(t, net, "workerOff");
    expect(held.builder).toBe("Waiting");
    expect({ ...held, builder: "" }).toEqual({ ...officeStatus(t, net, null), builder: "" });
  });
  it("without a run, says they are free", () => {
    expect(officeDetail(t, scene, "qa", { now: "" })).toMatchObject({ doing: "No request needs them right now.", rows: [], work: false });
  });
  it("adds up each agent's cost from the run's log, and nobody else's", () => {
    const by = costBy([{ actor: OFFICE_ROLE.builder, cost: 0.1 }, { actor: OFFICE_ROLE.builder, cost: 0.25 }, { actor: OFFICE_ROLE.qa }, { actor: "Orchestrator", cost: 9 }]);
    expect(by.builder).toBeCloseTo(0.35);
    expect(by.qa).toBe(0);
    expect(by).not.toHaveProperty("owner");
  });
});
