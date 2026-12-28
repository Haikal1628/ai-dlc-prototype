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
const view = (network: Network) => both(h(NetworkView, { network, now: "The fix goes to the checks. Check round 1 of 2.", cost: { spentUsd: 0.18 }, onSeeWork: none }));

describe("network view", () => {
  it("each desk is a button whose name says who, the state and the counter; the desk at work is selected in the panel", () => {
    const { en, id } = view(networkOf(steps("ci"), L));
    expect(en).toContain('aria-label="Automatic checks, working, Check round 1 of 2"');
    expect(en).toContain('aria-label="Software Engineer, done"');
    // v3: two people, six agents (the conditional ones drawn as not assigned without a role list) and the gate.
    expect([...en.matchAll(/data-desk="(\w+)"/g)].map((m) => m[1])).toEqual(["owner", "planner", "architect", "designer", "builder", "ci", "security", "qa", "approver"]);
    expect(en).toContain('aria-label="Security Engineer, not assigned, no cost"');
    expect(en).toMatch(/data-desk="ci"[^>]*aria-pressed="true"/);
    expect(en).toContain("The fix goes to the checks. Check round 1 of 2.");
    // No run cap (PRD 1.27): the panel says what the run spent so far, nothing more.
    expect(en).toContain(">$0.18<");
    expect(en).not.toMatch(/\bcap\b/i);
    expect(en).toContain(">See the work<");
    expect(id).toContain(">Lihat pekerjaannya<");
    expect(id).toContain("Pengecekan otomatis, bekerja, Putaran pengecekan 1 dari 2");
  });

  it("the panel: the short status line, Tries with what happens at the limit behind its i, recent activity, a close button and the See the work caption", () => {
    const n = networkOf(steps("building"), L, { rail: [{ agent: "Builder", state: "now", task: 3, of: 4 }, { agent: "QA", state: "next" }] });
    const recent = [{ text: "Sent the first change to the checks", at: Date.now() - 6 * 60_000 }];
    const { en, id } = both(h(NetworkView, { network: n, now: "", cost: { spentUsd: 0.31 }, details: { builder: { recent } }, onSeeWork: none }));
    for (const w of ["Working · task 3 of 4", ">Got from</dt>", ">Hands to</dt>", ">Tries</dt>", ">Cost so far</dt>",
      ">Check round 1 of 2<", ">Recent activity<", "Sent the first change to the checks", 'aria-label="Close the desk&#x27;s details"',
      "Its steps, files and terminal, as they happen"]) expect(en).toContain(w);
    // Less text (Q48, teks-ringkas.html): what happens at the limit is behind the "i" beside Tries, not on the panel.
    expect(en).toContain('aria-label="About Tries"');
    expect(en).not.toContain("a person decides");
    // No kind label on anyone: an agent is never tagged AI (decision 22), and nothing is a badge.
    expect(en).not.toMatch(/>(AI|Person|System|Result)</);
    for (const w of ["Bekerja · tugas 3 dari 4", ">Percobaan</dt>", ">Aktivitas terbaru<"]) expect(id).toContain(w);
  });

  it("sent back by the checks: the words under the gate, amber lines, and no count of failed checks (rulings 2 and 5)", () => {
    const { en, id } = view(networkOf(steps("building"), L));
    expect(en).toContain("Sent back to fix\u00a0· 1 of 2");
    expect(id).toContain("Dikembalikan\u00a0· 1 dari 2");
    expect(en).toMatch(/data-edge="builder&gt;ci" data-state="back"/);
    expect(en).not.toMatch(/\d+ of \d+ failed/);
    const qa = view(networkOf(steps("building"), { ...L, rework: { used: 1, max: 2 } })).en;
    expect(qa).toMatch(/data-edge="ci&gt;qa" data-state="back"/);
  });

  it("no legend, no Now line and no gradient inside the card (rulings 1 and 3)", () => {
    const { en } = view(networkOf(steps("building"), L));
    for (const w of ["What the marks mean", "Handoffs are run by the system", ">Now<", "gradient", "Orchestrator"]) expect(en).not.toContain(w);
  });

  it("people are drawn with their own name over their job; without one the job name stands alone", () => {
    const { en } = both(h(NetworkView, { network: networkOf(steps("building"), L), now: "", cost: { spentUsd: 0 }, people: { owner: "Rina Saputri" }, onSeeWork: none }));
    expect(en).toContain('aria-label="Rina Saputri, Product Owner, done"');
    expect(en).toContain('aria-label="Admin, not started"');
  });

  it("an unassigned desk is drawn, named as costing nothing, and has no See the work", () => {
    const out = both(h(NetworkView, { network: networkOf(steps("building"), L), now: "", cost: { spentUsd: 0 }, initial: "designer", onSeeWork: none })).en;
    expect(out).toContain('aria-label="UI/UX Designer, not assigned, no cost"');
    expect(out).toContain("Not called on this request, so it costs nothing.");
    expect(out).not.toContain(">See the work<");
  });
});

describe("network view: whose turn", () => {
  const parkedSteps = (): Step[] => steps("qa").map((x) => (x.key === "qa" ? { ...x, state: "stopped" } : x));
  it("parked: the stopped desk's panel says who decides instead of where the work goes, and opens the decision", () => {
    const n = networkOf(parkedSteps(), L, { decides: "Approver", mine: true });
    const { en, id } = both(h(NetworkView, { network: n, now: "Parked.", cost: { spentUsd: 0.4 }, initial: "qa", onSeeWork: none, onOpenDecision: none }));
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
    const at = (initial: string) => both(h(NetworkView, { network: g2, now: "", cost: { spentUsd: 0 }, initial, onSeeWork: none, onOpenDecision: none })).en;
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
    const { en, id } = both(h(RunFlow, { title: "Add a date filter", runRef: "RUN-142", project: "Tasks app", light: false, now: "The fix goes to CI.", steps: steps("ci"), limits: L, cost: { spentUsd: 0.18 }, stepper: null, onSeeWork: none }));
    expect(en).toMatch(/<h2[^>]*>Add a date filter<\/h2><p[^>]*><span class="font-mono">RUN-142<\/span>/);
    expect(en).toContain("Larger change");
    expect(en).toMatch(/role="radio"[^>]*aria-checked="true"[^>]*>.*Stepper/s);
    expect(en).not.toContain("data-desk=");
    expect(id).toContain("Sekarang");
    expect(id).toContain("Jaring");
  });
  it("on the run page (no heading) the header already says the state: no 'Now' line, and the path moves here (PRD 0.57)", () => {
    const { en } = both(h(RunFlow, { title: "Add a date filter", runRef: "RUN-142", project: "Tasks app", light: false, now: "The fix goes to CI.", steps: steps("ci"), limits: L, cost: { spentUsd: 0.18 }, heading: false, stepper: null, onSeeWork: none }));
    expect(en).not.toContain(">Now</span>");
    expect(en).not.toContain("The fix goes to CI.");
    expect(en).toContain("Larger change");
    expect(en).not.toContain("RUN-142");
  });
  it("on the run page the marks' legend is behind the Flow panel's legend button, not under the drawing (PRD 0.57)", async () => {
    const { networkLegend } = await import("./network-legend");
    const { getT } = await import("../i18n");
    const items = networkLegend(getT("en"), { mine: false, parked: 2 });
    expect(items.map((i) => i.label)).toEqual(["Done", "Working", "Waiting on a person", "Paused 2", "Not started", "Not assigned"]);
    expect(items.find((i) => i.label === "Working")?.description).toBe("Handoffs are run by the system");
    const net = both(h(NetworkView, { network: networkOf(steps("building"), L), now: "x", cost: { spentUsd: 0 }, onSeeWork: none })).en;
    expect(net).not.toContain("What the marks mean");
  });
});
