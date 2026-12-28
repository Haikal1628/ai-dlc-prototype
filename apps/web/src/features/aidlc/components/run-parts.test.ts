import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { getT } from "../i18n";
import { agoText, StatusLine } from "./status-line";
import { FailureCard } from "./failure-card";
import { RunStepper } from "./run-stepper";
import { KillSwitchBanner, NarrowBanner } from "./banners";
import { both, html } from "./render.test-util";

const card = { what: "The tests kept failing in CI.", cause: "Two CI rounds failed.", causedBy: "agent" as const,
  impact: "Nothing is merged.", attempts: "CI ran 2 of 2 times; none left.", next: "An Approver decides." };

describe("L1 status line", () => {
  it("one sentence plus when the last event happened; never silent", () => {
    const out = both(h(StatusLine, { text: "Waiting on a Product Owner to decide G1.", at: 0, now: 5 * 60_000 }));
    expect(out.en).toContain("Waiting on a Product Owner to decide G1.");
    expect(out.en).toContain("Last event 5 min ago");
    expect(out.id).toContain("Kejadian terakhir 5 menit lalu");
  });
  it("ago in words: under a minute, minutes, hours, days", () => {
    const t = getT("en");
    expect([agoText(t, 10_000), agoText(t, 3 * 60_000), agoText(t, 5 * 3_600_000), agoText(t, 3 * 86_400_000)])
      .toEqual(["less than a minute ago", "3 min ago", "5 h ago", "3 days ago"]);
  });
});

describe("six-line failure card", () => {
  it("shows the six lines, headed in the viewer's language, the cause's maker in words", () => {
    const { en, id } = both(h(FailureCard, { card }));
    for (const line of Object.values(card).filter((v) => v !== "agent")) expect(en).toContain(line);
    for (const head of ["What failed", "Cause", "Caused by", "Impact", "Attempts and limits", "Next step"]) expect(en).toContain(head);
    expect(en).toContain("An agent");
    expect(id).toContain("Apa yang gagal");
    expect(id).toContain("Langkah berikutnya");
    expect((en.match(/<dt/g) ?? []).length).toBe(6);
  });
});

describe("run stepper", () => {
  const steps = [
    { key: "request", label: "Request", actor: "Owner", state: "done" },
    { key: "triage", label: "Triage", actor: "Orchestrator", state: "done" },
    { key: "planning", label: "System Analyst", actor: "Planner", state: "skipped" },
    { key: "g1", label: "G1", actor: "Owner", state: "skipped" },
    { key: "building", label: "Software Engineer", actor: "Builder", state: "done", count: "Rework 0/2" },
    { key: "ci", label: "CI", actor: "CI", state: "current", count: "CI 1/2" },
    { key: "qa", label: "QA Engineer", actor: "QA", state: "todo" },
    { key: "verified", label: "Verified PR", actor: "Orchestrator", state: "todo" },
    { key: "g2", label: "G2", actor: "Approver", state: "todo" },
    { key: "merge", label: "Merge", actor: "Orchestrator", state: "todo" },
  ] as const;
  const limits = { ci: { used: 1, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } };
  it("every step, the skipped ones said as skipped, counters as meters, labels in the viewer's language", () => {
    const { en, id } = both(h(RunStepper, { steps, limits }));
    expect((en.match(/<li/g) ?? []).length).toBe(10);
    expect(en).toContain("Skipped (small change)");
    // Design review of less text: a used round is plain grey text ("Round 1 of 2"), no pips and no meter that reads as a badge.
    expect(en).not.toContain('role="meter"');
    expect(id).toContain("Dilewati (perubahan kecil)");
    expect(id).toContain("Analis Sistem");
    expect(id).toContain("Perubahan yang sudah diperiksa");
    expect(en).toContain(">Round 1 of 2<");
    expect(id).toContain(">Putaran 1 dari 2<");
  });
  it("a counter only once a round was used, never at 0 (not even on the step at work), never in mono", () => {
    const { en } = both(h(RunStepper, { steps: steps.map((s) => (s.key === "building" ? { ...s, state: "current" as const } : s)), limits }));
    expect(en).not.toContain("Send-back 0 of 2");
    expect(en).not.toMatch(/font-mono[^"]*"[^>]*>Round 1/);
    expect(both(h(RunStepper, { steps, limits: { ...limits, rework: { used: 1, max: 2 } } })).en).toMatch(/class="[^"]*text-fg-3[^"]*">Send-back 1 of 2</);
  });
  it("mini: step N of 10 and the step's name", () => {
    expect(html(h(RunStepper, { steps, limits, mini: true }))).toContain("Step 6 of 10 · Automatic checks");
    expect(html(h(RunStepper, { steps, limits, mini: true }), "id")).toContain("Langkah 6 dari 10 · Pemeriksaan otomatis");
  });
});

describe("banners", () => {
  it("kill switch: who turned it on, why, and that no agent works", () => {
    const { en, id } = both(h(KillSwitchBanner, { by: "Ana Kusuma", reason: "Bulk deletes need a recovery plan first." }));
    expect(en).toContain("Kill switch is on");
    expect(en).toContain("Ana Kusuma");
    expect(en).toContain("Bulk deletes need a recovery plan first.");
    expect(id).toContain("Kill switch aktif");
  });
  it("narrow width: a banner hidden from 1280 up, in the flow (never fixed or an overlay), so it covers nothing", () => {
    const out = html(h(NarrowBanner));
    expect(out).toContain("xl:hidden");
    expect(out).not.toMatch(/\b(fixed|absolute|sticky)\b/);
    expect(out).toContain("1280");
    expect(html(h(NarrowBanner), "id")).toContain("1280");
  });
});
