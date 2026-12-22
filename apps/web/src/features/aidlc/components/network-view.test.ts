import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import type { Limit, Step, StepKey } from "@starterkit/shared/aidlc/run";
import { networkOf, type Network } from "../network";
import { NetworkView } from "./network-view";
import { RunFlow } from "./run-flow";
import { both } from "./render.test-util";

const KEYS: StepKey[] = ["request", "triage", "planning", "g1", "building", "ci", "qa", "verified", "g2", "merge"];
const steps = (at: StepKey): Step[] => KEYS.map((key, i) => ({ key, label: key, actor: "Orchestrator", state: i < KEYS.indexOf(at) ? "done" : i === KEYS.indexOf(at) ? "current" : "todo" }));
const L = { ci: { used: 1, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } } satisfies Record<string, Limit>;
const none = () => {};
const view = (network: Network) => both(h(NetworkView, { network, now: "The fix goes to CI. CI round 1 of 2.", cost: { spentUsd: 0.18 }, parked: 0, onSeeWork: none }));

describe("network view", () => {
  it("each desk is a button whose name says who, the state and the counter; the desk at work is selected in the panel", () => {
    const { en, id } = view(networkOf(steps("ci"), L));
    expect(en).toContain('aria-label="CI (system), working, CI round 1 of 2"');
    expect(en).toContain('aria-label="Software Engineer, done"');
    // v2: twelve desks, the five conditional roles drawn as not assigned when the run has no role list.
    expect((en.match(/<button[^>]*data-desk=/g) ?? []).length).toBe(12);
    expect(en).toContain('aria-label="Security Engineer, not assigned, no cost"');
    expect(en).toMatch(/data-desk="ci"[^>]*aria-pressed="true"/);
    expect(en).toContain("The fix goes to CI. CI round 1 of 2.");
    // No run cap (PRD 1.27): the panel says what the run spent so far, nothing more.
    expect(en).toContain(">$0.18<");
    expect(en).not.toMatch(/\bcap\b/i);
    expect(en).toContain(">See the work<");
    expect(id).toContain(">Intip pekerjaan<");
    expect(id).toContain("CI (sistem), bekerja, Putaran CI 1 dari 2");
  });

  it("v2 card and panel: a plain kind label in the corner, the short status line, Tries with what happens at the limit, recent activity, a close button and the See the work caption", () => {
    const n = networkOf(steps("building"), L, { rail: [{ agent: "Builder", state: "now", task: 3, of: 4 }, { agent: "QA", state: "next" }] });
    const recent = [{ text: "Sent the first change to the checks", at: Date.now() - 6 * 60_000 }];
    const { en, id } = both(h(NetworkView, { network: n, now: "", cost: { spentUsd: 0.31 }, parked: 0, details: { builder: { recent } }, onSeeWork: none }));
    for (const w of [">Person<", ">AI<", ">System<", ">Result<", "Working · task 3 of 4", ">Got from</dt>", ">Hands to</dt>", ">Tries</dt>", ">Cost so far</dt>",
      "CI round 1 of 2 used. At 2, the work stops and a person decides.", ">Recent activity<", "Sent the first change to the checks", 'aria-label="Close the desk&#x27;s details"',
      "Its steps, files and terminal, as they happen"]) expect(en).toContain(w);
    // The kind label is plain text: no chip, pill or badge (no-badges rule).
    expect(en).not.toMatch(/rounded-full[^"]*"[^>]*>(Person|AI|System|Result)</);
    for (const w of [">Orang<", ">Sistem<", ">Hasil<", "Bekerja · tugas 3 dari 4", ">Percobaan</dt>", ">Aktivitas terbaru<"]) expect(id).toContain(w);
  });

  it("the legend says every mark in words, that the system runs the handoffs, and how many runs are parked", () => {
    const { en, id } = view(networkOf(steps("building"), L));
    for (const w of ["Done", "Working", "Waiting on a person", "Not started", "Not assigned", "Handoffs are run by the system · Parked 0"]) expect(en).toContain(w);
    expect(en).not.toContain("Your turn");
    expect(id).toContain("Menunggu orang");
    expect(id).toContain("Serah terima diatur otomatis oleh sistem · Diparkir 0");
    // No Orchestrator desk, ever.
    expect(en).not.toContain("Orchestrator");
  });

  it("an unassigned desk is drawn, named as costing nothing, and has no See the work", () => {
    const n: Network = { columns: [[{ id: "owner", role: "Owner", kind: "person", state: "done" }], [{ id: "db", role: "Database", kind: "agent", state: "unassigned" }]] };
    const out = both(h(NetworkView, { network: n, now: "", cost: { spentUsd: 0 }, parked: 0, initial: "db", onSeeWork: none })).en;
    expect(out).toContain('aria-label="Database Engineer, not assigned, no cost"');
    expect(out).toContain("Not called on this run, so it costs nothing.");
    expect(out).not.toContain(">See the work<");
  });
});

describe("network view: whose turn", () => {
  const parkedSteps = (): Step[] => steps("qa").map((x) => (x.key === "qa" ? { ...x, state: "stopped" } : x));
  it("parked: the stopped desk's panel says who decides instead of where the work goes, and opens the decision", () => {
    const n = networkOf(parkedSteps(), L, { decides: "Approver", mine: true });
    const { en, id } = both(h(NetworkView, { network: n, now: "Parked.", cost: { spentUsd: 0.4 }, parked: 1, initial: "qa", onSeeWork: none, onOpenDecision: none }));
    expect(en).toContain(">Waiting</dt>");
    expect(en).toContain("Admin to decide");
    expect(en).not.toContain(">To</dt>");
    expect(en).toContain('aria-label="Admin, your turn"');
    expect(en).toContain(">Open the decision<");
    expect(en).toContain(">See the work<");
    expect(id).toContain("Admin memutuskan");
    expect(id).toContain(">Buka keputusan<");
    expect(en).toContain("Your turn");
  });

  it("the person whose turn it is opens the decision; a desk at work has no decision button", () => {
    const g2 = networkOf(steps("g2"), L);
    const at = (initial: string) => both(h(NetworkView, { network: g2, now: "", cost: { spentUsd: 0 }, parked: 0, initial, onSeeWork: none, onOpenDecision: none })).en;
    expect(at("approver")).toContain(">Open the decision<");
    expect(at("qa")).not.toContain(">Open the decision<");
  });

  it("a desk's status is never cut off behind an ellipsis", () => {
    const { en } = view(networkOf(steps("ci"), L));
    expect(en).not.toContain('class="truncate">Working');
  });
});

describe("run flow", () => {
  it("one meta line under the title, the Now sentence, and Stepper as the default view", () => {
    const { en, id } = both(h(RunFlow, { title: "Add a date filter", runRef: "RUN-142", project: "Tasks app", light: false, now: "The fix goes to CI.", steps: steps("ci"), limits: L, cost: { spentUsd: 0.18 }, parked: 0, onSeeWork: none }));
    expect(en).toMatch(/<h2[^>]*>Add a date filter<\/h2><p[^>]*><span class="font-mono">RUN-142<\/span>/);
    expect(en).toContain("Full path");
    expect(en).toMatch(/role="radio"[^>]*aria-checked="true"[^>]*>.*Stepper/s);
    expect(en).not.toContain("data-desk=");
    expect(id).toContain("Sekarang");
    expect(id).toContain("Jaring");
  });
  it("on the run page (no heading) the header already says the state: no 'Now' line, and the path moves here (PRD 0.57)", () => {
    const { en } = both(h(RunFlow, { title: "Add a date filter", runRef: "RUN-142", project: "Tasks app", light: false, now: "The fix goes to CI.", steps: steps("ci"), limits: L, cost: { spentUsd: 0.18 }, parked: 0, heading: false, onSeeWork: none }));
    expect(en).not.toContain(">Now</span>");
    expect(en).not.toContain("The fix goes to CI.");
    expect(en).toContain("Full path");
    expect(en).not.toContain("RUN-142");
  });
  it("on the run page the marks' legend is behind the Flow panel's legend button, not under the drawing (PRD 0.57)", async () => {
    const { networkLegend } = await import("./network-legend");
    const { getT } = await import("../i18n");
    const items = networkLegend(getT("en"), { mine: false, parked: 2 });
    expect(items.map((i) => i.label)).toEqual(["Done", "Working", "Waiting on a person", "Parked 2", "Not started", "Not assigned"]);
    expect(items.find((i) => i.label === "Working")?.description).toBe("Handoffs are run by the system");
    const net = both(h(NetworkView, { network: networkOf(steps("building"), L), now: "x", cost: { spentUsd: 0 }, parked: 0, legend: false, onSeeWork: none })).en;
    expect(net).not.toContain("What the marks mean");
  });
});
