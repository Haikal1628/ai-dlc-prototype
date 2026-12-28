import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { both } from "./render.test-util";
import { WorkBody } from "./work-view";

// See the work for the Security Engineer (PRD 12.11, 0.62): steps and why, the change with findings above their file, the list.
const T = Date.UTC(2026, 11, 18, 8, 0, 0);
let seq = 0;
const ev = (e: Partial<RunEvent> & Pick<RunEvent, "actor" | "kind">): RunEvent =>
  ({ v: 4, run: 4, seq: ++seq, at: T + seq * 1000, source: "agent", basis: "evidence", title: "", text: "", policyVersion: "p", ...e }) as RunEvent;
const limits = { ci: { used: 0, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } };
const steps = [{ key: "request", state: "done" }, { key: "plan", state: "done" }, { key: "planApproval", state: "done" }, { key: "build", state: "current" }, { key: "finalApproval", state: "todo" }, { key: "added", state: "todo" }] as const;
const body = (events: RunEvent[], live = true) =>
  h(WorkBody, { actor: "Security", events, steps, limits, live, now: T + 60_000, summary: false, onSummary: () => {} });
const PATCH = "@@ -12,2 +12,3 @@\n export async function exportMonth(month) {\n+  const invoices = await db.invoices.forMonth(month);\n   return toCsv(invoices);";

const base = () => {
  seq = 0;
  return [
    ev({ actor: "Orchestrator", kind: "step", title: "Agents for this run changed", roster: [{ agent: "Security", assigned: true, reason: "highRiskPath" }] }),
    ev({ actor: "Builder", kind: "edit", file: "src/export-csv.ts", patch: PATCH }),
    ev({ actor: "Security", kind: "step", title: "Step started" }),
  ];
};

describe("the Security Engineer's view (PRD 0.62)", () => {
  it("while it checks: why it runs, the change it reads, still checking, what happens with findings", () => {
    const { en, id } = both(body(base()));
    expect(en).toContain("Why this review runs");
    expect(en).toContain("list of sensitive paths");
    expect(en).toContain("export-csv.ts");
    // The change sits on the neon code panel; its text read without the syntax colours' spans.
    expect(en.replace(/<[^>]+>/g, "")).toContain("db.invoices.forMonth(month)");
    expect(en).toMatch(/bg-code-panel[\s\S]*?<span class="text-code-cyan glow">forMonth<\/span>/);
    expect(en).toContain("Still checking");
    expect(en).toContain("Findings show here when the review finishes.");
    // Less text (Q48): what happens with a finding is behind the "i" beside Findings.
    expect(en).toContain('aria-label="About What happens with these"');
    expect(en).not.toContain("Medium or higher goes back to the Software Engineer.");
    expect(en).not.toContain("Tech Lead");
    expect(id).toContain("Masih memeriksa");
    // Its avatar never reads like the Software Engineer's "SE" (mockup: SC); no Replay, it edits nothing.
    expect(en).toMatch(/data-slot="work-avatar"[^>]*><span data-slot="role-glyph" data-role="Security"/);
    expect(en).not.toContain("Replay");
  });
  it("called because the request is high risk, not for the names of its files: it says so", () => {
    const events = base();
    events[0] = ev({ actor: "Orchestrator", kind: "step", title: "Agents for this run", roster: [{ agent: "Security", assigned: true, reason: "highRisk" }] });
    const { en, id } = both(body(events));
    expect(en).toContain("The request is rated high risk, so its change is always reviewed for security.");
    expect(en).not.toContain("list of sensitive paths");
    expect(id).toContain("Request ini dinilai berisiko tinggi, jadi keamanan perubahannya selalu diperiksa.");
  });
  it("a finished review: each finding above its file's diff with its fix, the list worst first, levels as text", () => {
    const events = [...base(), ev({
      actor: "Security", kind: "step", title: "Security review: work sent back",
      security: { counts: { Low: 2, Medium: 1, High: 0, Critical: 0 }, returned: true },
      findings: [
        { level: "Low", title: "A cell that starts with = could run as a formula", file: "src/export-csv.ts", advice: "Add a quote mark before such cells." },
        { level: "Medium", title: "Export ignores who is asking", file: "src/export-csv.ts", advice: "Pass the viewer's company to forMonth." },
        { level: "Low", title: "Logs name the file", advice: "Log the count only." },
      ],
    })];
    const { en } = both(body(events, false));
    // Above the diff: Medium first, then Low; both with their suggested fix; the file-less finding is not on a file.
    expect(en).toMatch(/data-slot="finding"[\s\S]*?Medium[\s\S]*?Export ignores who is asking[\s\S]*?Suggested fix: Pass the viewer&#x27;s company[\s\S]*?data-slot="finding"[\s\S]*?formula[\s\S]*?db\.invoices/);
    expect(en.match(/data-slot="finding"/g)).toHaveLength(2);
    expect(en).toContain("3 found");
    // Design follow-up to 0.62: only the open file's name sits on the tray fill; "2 found" stays plain grey text beside it.
    expect(en).toMatch(/<span class="[^"]*bg-tray[^"]*">export-csv\.ts<\/span><span class="[^"]*text-fg-3[^"]*">2 found<\/span>/);
    expect(en).not.toMatch(/data-slot="work-tab"[^>]*class="[^"]*bg-tray/);
    expect(en).toContain("Logs name the file");
    expect(en).not.toContain("Still checking");
  });
  it("no finding: says so", () => {
    const events = [...base(), ev({ actor: "Security", kind: "step", title: "Security review: no blocking finding", security: { counts: { Low: 0, Medium: 0, High: 0, Critical: 0 }, returned: false }, findings: [] })];
    expect(both(body(events, false)).en).toContain("No finding. The work goes on to the QA Engineer.");
  });
});
