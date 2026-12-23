import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { html } from "./components/render.test-util";
import { AidlcHelpScreen } from "./help-screen";

// U5 (PRD l.759) on /aidlc/help, the Help panel's page: a head with its line, 24 px under it, a roomy card.
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/help", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("./top-bar", () => ({ useBar: () => ({ projects: [], selected: null }) }));

describe("/aidlc/help in the shared layout (U5)", () => {
  it("the page head has its line; the card is roomy and 24 px under it", () => {
    const out = html(h(AidlcHelpScreen));
    expect(out).toMatch(/^<div class="grid gap-6"/);
    expect(out).toContain("Questions about each page, the steps every request goes through, and the words we use.");
    expect(out).toContain('data-card="roomy"');
  });
});
