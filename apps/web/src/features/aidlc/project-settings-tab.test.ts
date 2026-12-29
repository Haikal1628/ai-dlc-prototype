import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { html } from "./components/render.test-util";
import { getT } from "./i18n";
import { ProjectSettings } from "./project-settings-tab";

// Q48 (teks-ringkas section 4, the proposal column) and U5 on the project Settings tab: the lead line once behind an i
// next to the card's title, no group descriptions, each rule a short name and a sentence of at most about 70 characters.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/aidlc/projects/p" }));
const project: AidlcProjectDto = {
  id: "01a28217-1011-7507-86f1-57993128176c", name: "Tasks app", repoPath: "tasks-app", slaHours: 24, live: true,
  killed: null, notLive: null, agentRoles: [], orgAgentsOff: [], setup: { state: "ready", error: null, reason: null, source: null, sentTo: null }, figma: { choice: "unasked", url: null, version: null, screens: 0, last: null, beforePlan: false }, archived: false,
  settings: { highRiskPaths: null, lightMaxFiles: null, lightMaxLines: null },
  defaults: { policyVersion: "1.0", highRiskPaths: ["src/payments/**"], lightMaxFiles: 3, lightMaxLines: 80 },
  liveApp: null, createdAt: "2026-12-01T00:00:00Z",
} as AidlcProjectDto;
const render = () => html(h(ProjectSettings, { space: "s", project }));

describe("project Settings: less text (Q48) in the shared layout (U5)", () => {
  it("the lead line is no paragraph above the cards; the cards are roomy and 24 px apart", () => {
    const out = render();
    expect(out).not.toMatch(/<p[^>]*>Rules this project uses/);
    expect(out).toContain("This project&#x27;s rules");
    expect(out).toMatch(/<form[^>]*class="grid gap-6"/);
    expect(out).toContain('data-card="roomy"');
  });
  it("groups carry no description; triage is Sorting requests", () => {
    const out = render();
    expect(out).not.toContain("How long people have to decide.");
    expect(out).not.toContain("Which requests skip the plan");
    expect(out).toContain("Sorting requests");
  });
  it("each rule is a short name and a short sentence", () => {
    const out = render();
    for (const name of ["Time to decide", "Small change", "Sensitive parts of the code"]) expect(out).toContain(name);
    const t = getT("en");
    for (const k of ["settings.rule.sla", "settings.rule.maxFiles", "settings.rule.maxLines", "settings.rule.paths"] as const)
      expect(t(k).replace(/\*\*/g, "").length, k).toBeLessThanOrEqual(70);
  });
});
