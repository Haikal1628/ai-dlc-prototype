import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { both, html } from "./render.test-util";
import { Evidence } from "./proof";
import { WorkBody } from "./work-view";

// See the work for the QA Engineer (PRD 12.11, QA Evaluator; mockup intip-security-qa.png, part D).
const T = Date.UTC(2026, 11, 18, 8, 0, 0);
let seq = 0;
const ev = (e: Partial<RunEvent> & Pick<RunEvent, "actor" | "kind">): RunEvent =>
  ({ v: 4, run: 1, seq: ++seq, at: T + seq * 1000, source: "agent", basis: "evidence", title: "", text: "", policyVersion: "p", ...e }) as RunEvent;
const limits = { rework: { used: 0, max: 2 } };
const steps = [{ key: "request", state: "done" }, { key: "build", state: "current" }] as const;
const body = (events: RunEvent[]) =>
  h(WorkBody, { actor: "QA", events, steps, limits, live: false, now: T + 60_000, summary: false, onSummary: () => {} });
const criteria = [
  { criterion: "Zero shows No open tasks", met: true, evidence: "openCount([]) is \"No open tasks\"." },
  { criterion: "One task reads 1 open task", met: true, evidence: "openCount([a]) is \"1 open task\"." },
];
const passed = () => [
  ev({ actor: "QA", kind: "step", title: "QA verdict: PASS", text: "Every goal is met. Cost $0.03." }),
  ev({ actor: "Orchestrator", kind: "step", source: "system", title: "Verified PR: waiting for G2",
    evidence: { ci: { green: true, round: 1 }, qa: { verdict: "PASS", criteria }, lockedUnchanged: true, configUnchanged: true, safety: { killSwitchOff: true, security: "notCalled" }, files: [], risk: "Low" } }),
];

describe("See the work: the QA Engineer's goals and evidence", () => {
  it("goals on the left with their state in words and a dot, the open goal's evidence on the right, then the verdict", () => {
    seq = 0;
    const { en, id } = both(body(passed()));
    expect(en).toMatch(/data-slot="qa-goals"[\s\S]*Goals from the plan[\s\S]*2 of 2 met/);
    expect(id).toContain("2 dari 2 terpenuhi");
    expect(en).toMatch(/data-slot="qa-goal" data-met="true" aria-pressed="true"[\s\S]*?AC-1[\s\S]*?Zero shows No open tasks[\s\S]*?Met/);
    expect(en).toMatch(/data-slot="qa-evidence"[\s\S]*Evidence for AC-1[\s\S]*openCount\(\[\]\) is &quot;No open tasks&quot;\./);
    expect(en).toMatch(/data-slot="qa-verdict" data-verdict="PASS"[\s\S]*QA&#x27;s result, Passed: Every goal is proven\./);
    // No badge: the state is a dot and a word (Alvien's rule).
    expect(en).not.toMatch(/qa-goal[^>]*rounded-full px/);
    expect(en).not.toContain('aria-label="Change"');
    // Design review of 02c7224: both are whole cards in light too (white on the white sheet showed no top edge).
    expect(en).toMatch(/data-slot="qa-goals" class="[^"]*ring-1 ring-line/);
    expect(en).toMatch(/data-slot="qa-evidence" class="[^"]*ring-1 ring-line/);
    // The engine's restatement of PASS is no note: the band says the meaning once.
    expect(en).not.toContain("Every acceptance criterion is shown met");
  });
  it("the open goal says what proved it: a test, a picture or only the code; nothing when QA did not say", () => {
    for (const [proof, says, kata] of [["test", "Checked by a test", "Dicek oleh tes"], ["picture", "Seen in a picture", "Terlihat di gambar layar"], ["code", "Only read in the code", "Hanya dibaca dari kode"]] as const) {
      seq = 0;
      const { en, id } = both(body([ev({ actor: "QA", kind: "step", title: "QA verdict: PASS", text: "Cost $0.03.", criteria: [{ ...criteria[0]!, proof }] })]));
      expect(en).toMatch(new RegExp(`data-slot="qa-evidence"[\\s\\S]*data-proof="${proof}"[^>]*>${says}<`));
      expect(id).toContain(kata);
      const line = both(h(Evidence, { goal: { ...criteria[0]!, proof } }));
      expect(line.en).toMatch(new RegExp(`${says}: </span>openCount`));
    }
    expect(both(body(passed())).en).not.toContain("data-proof");
    expect(html(h(Evidence, { goal: criteria[0]! }))).toMatch(/>openCount/);
    expect(html(h(Evidence, { goal: { ...criteria[0]!, evidence: "" } }))).not.toContain("data-slot");
  });
  it("before a verdict it says when the goals show; a verdict without goals says so; nothing is made up (decision 34: no Practice)", () => {
    seq = 0;
    expect(html(body([ev({ actor: "QA", kind: "step", title: "Reading the change" })]))).toContain("Goals show here once the QA Engineer has judged the work.");
    seq = 0;
    const blocked = html(body([ev({ actor: "QA", kind: "step", title: "QA verdict: BLOCKED", text: "A locked test needs a change. Cost $0.01." })]));
    expect(blocked).toContain("QA recorded no goal-by-goal results.");
    expect(blocked).toMatch(/data-slot="qa-verdict" data-verdict="BLOCKED"[\s\S]*A locked test needs a change\./);
    const none = html(body([]));
    expect(none).toContain("Goals show here once the QA Engineer has judged the work.");
    expect(none).not.toContain('data-slot="qa-goal"');
    expect(none).not.toContain("Practice");
  });
});
