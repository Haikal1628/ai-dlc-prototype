import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { makeEvent, type RunEvent } from "@starterkit/shared/aidlc/events";
import { html } from "./render.test-util";
import FilesTab from "./files-tab";

let events: RunEvent[] = [];
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/requests/r", useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams(pick) }));
vi.mock("../use-activity", () => ({
  useRunEvents: () => ({ error: null, refetch: vi.fn(), cut: false, missing: gap, items: events.map((e) => ({ seq: e.seq, at: "", event: e })) }),
}));
const ev = (seq: number, p: Partial<RunEvent> & Pick<RunEvent, "actor" | "kind" | "title">) => makeEvent({ run: 1, seq, at: seq * 1000, text: "", policyVersion: "p", ...p });
let attached: { id: string; name: string; kind: string; size: number }[] = [];
vi.mock("../use-run-attachments", () => ({ useRunAttachments: () => ({ data: { items: attached }, error: null }) }));
let pick = "", gap: "failed" | null = null;
const tab = (path: "light" | "full", ended = false) => html(h(FilesTab, { space: "s", id: "r", run: { text: "Show the due date.", requester: "u1", log: events }, ended, light: path === "light", name: (p: string) => (p === "u1" ? "Rina" : undefined) }));

describe("Files tab (Q18)", () => {
  it("a light run: the plan says it was skipped, and the tab opens what changed", () => {
    events = [ev(1, { actor: "Builder", kind: "edit", title: "Edit", file: "ui/labels.ts", patch: "@@" }),
      ev(2, { actor: "Orchestrator", kind: "step", title: "Verified PR: waiting for G2", evidence: { ci: { green: true, round: 1 }, qa: null, lockedUnchanged: true, configUnchanged: true,
        safety: { killSwitchOff: true, security: "passed" }, files: [{ path: "ui/labels.ts", added: 1, removed: 1 }], risk: "Low" } })];
    const out = tab("light");
    expect(out).toContain("Skipped for a small change");
    expect(out).toContain('id="files-open" class="m-0 text-title-3 text-fg">What changed');
    expect(out).toContain("What Rina asked for");
  });
  it("the evidence pack lists all five checks; one that did not run says Not run, never Passed or Failed", () => {
    events = [ev(1, { actor: "Orchestrator", kind: "step", title: "Verified PR: waiting for G2", evidence: { ci: { green: true, round: 1 }, qa: null, lockedUnchanged: true, configUnchanged: true,
      safety: { killSwitchOff: true, security: "passed" }, files: [{ path: "ui/labels.ts", added: 1, removed: 1 }], risk: "Low" } })];
    pick = "file=pack";
    const out = tab("light");
    pick = "";
    expect(out).toContain("4 of 5 passed");
    expect(out).toMatch(/Request criteria<span[^>]*><span[^>]*><\/span>Not run</);
  });
  it("nothing logged is never a count: not recorded once the run is over, not yet while it works, not loaded when a page is missing", () => {
    // As request #9: a recorded run with its edits, no tests, no evidence, a review without its document.
    events = [ev(1, { actor: "Builder", kind: "edit", title: "Edited src/a.ts", file: "src/a.ts" }), ev(2, { actor: "Builder", kind: "edit", title: "Edited src/b.ts", file: "src/b.ts" }),
      ev(3, { actor: "CI", kind: "step", title: "CI green" }), ev(4, { actor: "QA", kind: "step", title: "QA verdict: PASS" }), ev(5, { actor: "Orchestrator", kind: "step", title: "Merged" })];
    const left = (out: string) => out.slice(out.indexOf("<nav"), out.indexOf("</nav>")), right = (out: string) => out.slice(out.indexOf("</nav>"));
    for (const [ended, words, not] of [[true, "Not recorded", /Not yet|\byet\b/], [false, "Not yet", /Not recorded/]] as const) {
      expect(left(tab("full", ended))).toContain(words);
      expect(left(tab("full", ended))).not.toMatch(not);
      expect(left(tab("full", ended))).toContain("2 files");
      expect(left(tab("full", ended))).not.toMatch(/\b0 (tests|files|checks|rounds)|CI, 0/);
    }
    for (const x of ["goal", "spec", "plan", "tests", "checks", "review", "pack"]) {
      pick = `file=${x}`;
      expect([x, right(tab("full", true))]).toEqual([x, expect.not.stringMatching(/\byet\b|appears? here once/)]);
    }
    pick = "file=review";
    for (const ended of [true, false]) expect(right(tab("full", ended))).toContain("The result is known, but the review&#x27;s document was not recorded.");
    pick = "file=changed";
    expect(right(tab("full", true))).toContain("src/a.ts");
    expect(right(tab("full", true))).toContain("How many lines changed was not recorded.");
    expect(right(tab("full", true))).not.toContain("+0");
    gap = "failed"; pick = "file=pack";
    expect(left(tab("full", true))).toContain("Not loaded");
    expect(right(tab("full", true))).toContain("Some of this request&#x27;s events aren&#x27;t shown, and it may be among them.");
    gap = null; pick = "";
  });
  it("a full run with its plan opens Goal and done-when, read as words with Download; a mark is a word with a dot", () => {
    events = [ev(1, { actor: "Planner", kind: "edit", title: "Edit", file: ".aidlc/runs/1/goal-baseline.md", doc: "# Goal\n\nUsers see the due date." })];
    const out = tab("full");
    expect(out).toContain('id="files-open" class="m-0 text-title-3 text-fg">Goal and done-when');
    expect(out).toContain("Users see the due date.");
    expect(out).toContain("Download");
    expect(out).not.toContain("Skipped for a small change");
  });

  it("the request lists the files the requester attached, each a download through the app, never shown inline (F-A7)", () => {
    events = [];
    pick = "file=request";
    attached = [{ id: "0190a1b2-0000-7000-8000-000000000001", name: "Spec v2.pdf", kind: "pdf", size: 2048 }];
    const out = tab("full");
    expect(out).toContain("Attached files");
    expect(out).toContain('href="/api/spaces/s/aidlc/runs/r/attachments/0190a1b2-0000-7000-8000-000000000001"');
    expect(out).toMatch(/<a[^>]*download=""[^>]*>[\s\S]*Spec v2\.pdf/);
    expect(out).toContain("2.0 KB");
    attached = [];
    expect(tab("full")).not.toContain("Attached files");
  });
});

