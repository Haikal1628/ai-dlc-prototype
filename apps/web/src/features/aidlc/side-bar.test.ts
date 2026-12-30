import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { inApp } from "./components/render.test-util";
import { AidlcSideExtra } from "./side-bar";

const bar = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {} }) }));
vi.mock("./top-bar", () => ({ useBar: () => bar.value }));
vi.mock("./use-aidlc-home", () => ({ useAidlcHomeData: () => ({ data: undefined }) }));

const p = { id: "p1", spaceId: "s1", name: "Tasks app", roles: ["Member"], live: true, kill: null, running: 0, waiting: 0, parts: [] };
const show = (projects: (typeof p)[]) => {
  bar.value = { projects, selected: null, pick() {}, q: { data: { orgKill: { on: false, canChange: false } } } };
  return renderToStaticMarkup(inApp(h(AidlcSideExtra)));
};

describe("View in 3D in the sidebar", () => {
  it("shows with a project and without one, for everyone signed in (PRD 1.41, Alvien, 30 Dec 2026)", () => {
    for (const projects of [[], [p]]) expect(show(projects), `${projects.length} projects`).toMatch(/data-slot="office-row"[^>]*aria-label="View in 3D"/);
  });
  it("a person without a project still can't stop AI, and sees no project", () => {
    expect(show([])).not.toContain('data-slot="kill-row"');
    expect(show([])).not.toContain("/aidlc/projects/");
  });
});
