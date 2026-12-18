import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { both, html } from "./render.test-util";
import { WorkBody } from "./work-view";

// See the work for CI (PRD 12.11, design's order): the full terminal, round by round, in the code panel's style.
const T = Date.UTC(2026, 11, 18, 8, 0, 0);
let seq = 0;
const ev = (e: Partial<RunEvent> & Pick<RunEvent, "actor" | "kind">): RunEvent =>
  ({ v: 4, run: 1, seq: ++seq, at: T + seq * 1000, source: "system", basis: "evidence", title: "", text: "", policyVersion: "p", ...e }) as RunEvent;
const limits = { ci: { used: 1, max: 2 }, rework: { used: 1, max: 2 }, replan: { used: 0, max: 1 } };
const steps = [{ key: "request", state: "done" }, { key: "build", state: "current" }] as const;
const body = (events: RunEvent[], o: { practice?: boolean; live?: boolean } = {}) =>
  h(WorkBody, { actor: "CI", events, steps, limits, practice: o.practice ?? false, live: o.live ?? false, now: T + 60_000, summary: false, onSummary: () => {} });
const cmd = (command: string, exit: number, text = "") => ev({ actor: "CI", kind: "command", command, exit, ms: 1200, text });

describe("See the work: CI's full terminal", () => {
  it("full width, no editor or file tree; checks as sections with ✓/✗; failed tests red; Round n of 2; the earlier round folded", () => {
    seq = 0;
    const events = [
      cmd("bun run lint", 0, "no problems"), cmd("bun test", 1, "(pass) formats a date\n(fail) keeps two decimals\nexpected 1.50, got 1.5"),
      ev({ actor: "CI", kind: "step", title: "CI failed (1/2)", cost: 0, ms: 2400 }),
      cmd("bun run lint", 0), cmd("bun run build", 0), cmd("bun test", 0, "(pass) formats a date\n(pass) keeps two decimals\n 2 pass\n 0 fail"),
      ev({ actor: "CI", kind: "step", title: "CI green", ms: 3600 }),
    ];
    const { en, id } = both(body(events, { live: false }));
    expect(en).toMatch(/data-slot="ci-terminal"[^>]*bg-code-panel/);
    expect(en).not.toContain("<aside");
    expect(en).not.toContain('aria-label="Change"');
    // The latest round open, the earlier one folded with its result.
    expect(en).toContain("Round 2 of 2");
    expect(id).toContain("Putaran 2 dari 2");
    expect(en).toMatch(/<details data-slot="ci-round" data-result="failed"(?! open)[^>]*>[\s\S]*?Round 1[\s\S]*?failed/);
    expect(en).toMatch(/<details data-slot="ci-round" data-result="passed" open/);
    // A section per check, named, with its command, mark and duration.
    expect(en).toMatch(/data-slot="ci-check" data-kind="lint" data-status="ok"[\s\S]*?Lint[\s\S]*?bun run lint/);
    expect(en).toMatch(/data-slot="ci-check" data-kind="build"[\s\S]*?Build/);
    expect(en).toMatch(/data-slot="ci-check" data-kind="test" data-status="fail"[\s\S]*?Tests[\s\S]*?exit 1/);
    // A failed test in red with its name; its output under it; passes mint.
    expect(en).toMatch(/text-code-red glow[^"]*">\(fail\) keeps two decimals</);
    expect(en).toContain("expected 1.50, got 1.5");
    expect(en).toMatch(/text-code-mint glow[^"]*">\(pass\) formats a date</);
    // The dock: started, time and cost; no Replay, no fix attempts.
    expect(en).toMatch(/data-slot="work-dock"/);
    expect(en).not.toContain("Replay");
    expect(en).not.toContain("Fix attempts");
    // Design review of ee0a5ab: a neutral caption (a run may record only some checks), and an icon, not initials.
    expect(en).toContain("Checks as CI ran them");
    expect(en).not.toContain("C(");
    expect(en).toMatch(/data-slot="ci-glyph"/);
  });

  it("empty says when it fills; a practice run shows a labelled sample", () => {
    seq = 0;
    const empty = html(body([]));
    expect(empty).toContain("Checks show here once they run.");
    const p = html(body([], { practice: true }));
    expect(p).toMatch(/data-slot="ci-terminal"[\s\S]*?Practice/);
    expect(p).toContain('data-slot="ci-check"');
    expect(p).not.toContain("Checks show here once they run.");
    // The headline says what the panel shows, as the SE practice view labels its sample.
    expect(p).toContain("Practice checks");
    expect(p).not.toContain("Not started on this request yet");
    // No run facts yet and nothing else to show: no empty dock.
    expect(p).not.toContain('data-slot="work-dock"');
    // A result with no command recorded before it (older runs) says so instead of an empty round.
    seq = 0;
    const bare = html(body([ev({ actor: "CI", kind: "step", title: "CI green" })]));
    expect(bare).toMatch(/data-slot="ci-round" data-result="passed" open[\s\S]*?This round(?:'|&#x27;)s commands were not recorded\./);
  });
});
