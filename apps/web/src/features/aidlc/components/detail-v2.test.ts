import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import type { ActivityEntry } from "../activity-entries";
import type { FlowRow } from "../detail-model";
import { ActivityFeed } from "./activity-feed";
import { FlowStepper } from "./flow-stepper";
import { RunKpis } from "./run-kpis";
import { both, html } from "./render.test-util";

// Request detail v2 (PRD 0.76, mockup detail-run-v2).
const row = (r: Partial<FlowRow> & Pick<FlowRow, "key" | "state">): FlowRow =>
  ({ outcome: null, who: null, ms: null, startAt: null, cost: 0, sentence: null, file: null, ...r });

describe("FlowStepper", () => {
  const rows: FlowRow[] = [
    row({ key: "request", state: "done", outcome: { code: "sent", tone: "neutral" }, who: { kind: "person", name: "Rina Saputri", role: "Owner" }, ms: 2000, sentence: "Title and description sent." }),
    row({ key: "planApproval", state: "done", outcome: { code: "decision", result: "approved", tone: "ok" }, who: { kind: "person", name: null, role: "Owner" }, ms: 33 * 3_600_000, sentence: "Agreed." }),
    row({ key: "build", state: "current", who: { kind: "agent", actor: "Builder" }, file: "src/report/export-csv.ts", startAt: 0, ms: 192_000 }),
    row({ key: "checks", state: "todo" }),
  ];

  it("a done row: its name, one outcome, a face and the time; the sentence for screen readers", () => {
    const { en, id } = both(h(FlowStepper, { rows, now: 0 }));
    expect(en).toContain("Request");
    expect(en).toContain("Sent");
    expect(en).toContain("2 s");
    // Held unseen until the log's words are loaded (stored-sentence.test.ts).
    expect(en).toContain('<span class="sr-only"><span class="invisible">Title and description sent.</span></span>');
    expect(en).toContain("Approved");
    expect(id).toContain("Disetujui");
  });

  it("triage: the kind of change and its risk, short enough for the result column and in the viewer's language", () => {
    const { en, id } = both(h(FlowStepper, { rows: [row({ key: "triage", state: "done", outcome: { code: "triage", path: "light", risk: "Medium", tone: "neutral" } })], now: 0 }));
    expect(en).toContain("Small change · Medium risk");
    expect(id).toContain("Perubahan kecil · Risiko sedang");
  });

  it("a person whose account is gone shows the role, never an id", () => {
    const en = html(h(FlowStepper, { rows, now: 0 }));
    expect(en).toContain(">PO<"); // Product Owner's initials on the role disc
  });

  it("the current row: who works, the file (static), a clock and See the work only with a handler", () => {
    const en = html(h(FlowStepper, { rows, now: 0, onSeeWork: () => {} }));
    expect(en).toContain("Software Engineer");
    expect(en).toContain("src/report/export-csv.ts");
    expect(en).toContain("3:12");
    expect(en).toContain("See the work");
    expect(html(h(FlowStepper, { rows, now: 0 }))).not.toContain("See the work");
  });

  it("fixed columns (run-rapi): icon 36 px, name, result 220 px, actor 28 px, time; Skipped in the result column", () => {
    const skipped: FlowRow = { ...rows[3]!, key: "plan", state: "skipped" };
    const en = html(h(FlowStepper, { rows: [rows[0]!, skipped], now: 0 }));
    expect(en.match(/data-slot="flow-row"[^>]*grid h-14 grid-cols-\[2\.25rem_minmax\(0,1fr\)_13\.75rem_1\.75rem_4rem\]/g)).toHaveLength(2);
    expect(en).toMatch(/data-state="skipped"[\s\S]*?<span class="flex min-w-0 justify-end"><span class="text-body-sm text-fg-3">Skipped<\/span><\/span>/);
    expect(en).toContain("size-9");
  });
  it("a step still to do: its name and state only, a dashed icon, no time", () => {
    const en = html(h(FlowStepper, { rows: [rows[3]!], now: 0 }));
    expect(en).toContain("Checks");
    expect(en).toContain("border-dashed");
    expect(en).toContain('<span class="sr-only">Still to do</span>');
    expect(en).not.toMatch(/tabular[^>]*>\d/);
  });
});

describe("RunKpis", () => {
  it("four equal cards (run-rapi): a 36 px icon box or the ring, the number at 20 px", () => {
    const en = html(h(RunKpis, { k: { done: 5, total: 7, ms: 60_000, spent: 0.6, checks: { code: "passed" }, ended: false } }));
    expect(en.match(/data-slot="run-kpi" class="flex h-19[^"]*"/g)).toHaveLength(4);
    expect(en.match(/grid size-9 shrink-0 place-items-center rounded-md bg-tray/g)).toHaveLength(3);
    expect(en.match(/text-stat-sm font-normal/g)).toHaveLength(4);
  });
  it("steps done of the total, time so far, spent (no cap, PRD 1.27), checks", () => {
    const { en, id } = both(h(RunKpis, { k: { done: 4, total: 9, ms: (33 * 60 + 5) * 60_000, spent: 0.65, checks: { code: "locked" }, ended: false } }));
    expect(en).toContain("4 of 9");
    expect(en).toContain("33 h 05 m");
    expect(en).toContain("$0.65");
    expect(en).not.toContain("of $");
    expect(en).toContain("Tests locked");
    expect(id).toContain("Tes dikunci");
  });
  it("an ended run says how long it took", () => {
    const en = html(h(RunKpis, { k: { done: 7, total: 7, ms: 21 * 60_000, spent: 0.04, checks: { code: "passed" }, ended: true } }));
    expect(en).toContain("Took");
    expect(en).not.toContain("Time so far");
  });
});

describe("ActivityFeed", () => {
  const e = (x: Partial<ActivityEntry>): ActivityEntry => ({
    seq: 1, at: 0, actor: "Planner", title: "Goal Baseline, spec and acceptance tests ready", text: "One page.", who: { kind: "agent", actor: "Planner" },
    basis: "narrative", kind: "step", step: "plan", cost: 0.65, decision: null, docs: ["baseline", "spec"], file: null, files: [], system: false, ...x,
  });
  it("one line: the title in bold, who, the cost, the basis; the details closed until a click", () => {
    const en = html(h(ActivityFeed, { rows: [e({})], now: 0 }));
    expect(en).toContain("Plan, spec and tests ready");
    expect(en).not.toContain("Goal Baseline");
    expect(en).toContain("System Analyst");
    expect(en).toContain("$0.65");
    expect(en).toContain("Agent explanation");
    expect(en).toContain('aria-expanded="false"');
    expect(en).toMatch(/<div id="act-1" hidden=""/);
  });
  it("a decision is tinted by its result; the legend names the three bases", () => {
    const en = html(h(ActivityFeed, { rows: [e({ seq: 2, title: "G1 approved", who: { kind: "person", name: "Owen Halim", role: "Owner" }, basis: "decision", decision: "approved", docs: [], cost: 0 })], now: 0 }));
    expect(en).toContain("text-healthy-ink");
    expect(en).toContain("Owen Halim");
    for (const w of ["Verified by the system", "Agent explanation", "Decision"]) expect(en).toContain(w);
  });
  it("system steps stay folded behind one toggle with their count; an agent's edits in a row read as one line", () => {
    const rows = [
      e({}), e({ seq: 2, actor: "Orchestrator", title: "Gate passed", who: { kind: "system" }, basis: "evidence", system: true }),
      e({ seq: 3, actor: "Builder", title: "Edited a.ts", kind: "edit", who: { kind: "agent", actor: "Builder" }, files: ["a.ts", "b.ts"], file: "a.ts", docs: [], cost: 0 }),
    ];
    const { en, id } = both(h(ActivityFeed, { rows, now: 0 }));
    expect(en).not.toContain("Gate passed");
    expect(en).toContain("Show system steps (1)");
    expect(id).toContain("Tampilkan langkah sistem (1)");
    expect(en).toContain("Edited 2 files");
    expect(en).toContain("b.ts");
    expect(html(h(ActivityFeed, { rows: [e({})], now: 0 }))).not.toContain("Show system steps");
  });
});
