import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { makeEvent, type RunEvent } from "@starterkit/shared/aidlc/events";
import { html } from "./render.test-util";
import FilesTab from "./files-tab";

let events: RunEvent[] = [];
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/requests/r", useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("../use-activity", () => ({
  useRunEvents: () => ({ first: { error: null, refetch: vi.fn() }, rest: [], loaded: true, total: events.length, items: events.map((e) => ({ seq: e.seq, at: "", event: e })) }),
}));
const ev = (seq: number, p: Partial<RunEvent> & Pick<RunEvent, "actor" | "kind" | "title">) => makeEvent({ run: 1, seq, at: seq * 1000, text: "", policyVersion: "p", ...p });
const tab = (path: "light" | "full") => html(h(FilesTab, { space: "s", id: "r", run: { text: "Show the due date.", requester: "u1", triage: { path } }, name: (p: string) => (p === "u1" ? "Rina" : undefined) }));

describe("Files tab (Q18)", () => {
  it("a light run: the plan says it was skipped, and the tab opens what changed", () => {
    events = [ev(1, { actor: "Builder", kind: "edit", title: "Edit", file: "ui/labels.ts", patch: "@@" }),
      ev(2, { actor: "Orchestrator", kind: "step", title: "Verified PR: waiting for G2", evidence: { ci: { green: true, round: 1 }, qa: null, lockedUnchanged: true, configUnchanged: true,
        safety: { killSwitchOff: true, security: "passed" }, files: [{ path: "ui/labels.ts", added: 1, removed: 1 }], risk: "Low" } })];
    const out = tab("light");
    expect(out).toContain("Skipped on the light path");
    expect(out).toContain('id="files-open" class="m-0 text-title-3 text-fg">What changed');
    expect(out).toContain("What Rina asked for");
  });
  it("a full run with its plan opens Goal and done-when, read as words with Download; a mark is a word with a dot", () => {
    events = [ev(1, { actor: "Planner", kind: "edit", title: "Edit", file: ".aidlc/runs/1/goal-baseline.md", doc: "# Goal\n\nUsers see the due date." })];
    const out = tab("full");
    expect(out).toContain('id="files-open" class="m-0 text-title-3 text-fg">Goal and done-when');
    expect(out).toContain("Users see the due date.");
    expect(out).toContain("Download");
    expect(out).not.toContain("Skipped on the light path");
  });
});
