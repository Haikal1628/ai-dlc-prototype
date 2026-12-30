import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { html } from "./components/render.test-util";
import { ProjectParts } from "./project-parts";

// U5 (PRD l.759) and the mockup parts/areas.html (frame 2) on the project's Parts tab; U14 for its load error.
const s = vi.hoisted(() => ({ data: undefined as unknown, error: null as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/aidlc/projects/p" }));
vi.mock("./use-aidlc", () => ({
  useAidlcParts: () => ({ data: s.data, error: s.error, refetch: vi.fn() }),
  useAidlcPartsActions: () => ({}),
}));
const D = {
  parts: [{ id: "a", name: "Shop pages and cart", sentence: "What customers see.", paths: ["src/web/"], runsThisWeek: 4, usual: ["Budi Santoso", "Lina Wijaya"] }],
  sharedPaths: ["src/lib/"], suggestsLeft: 3, write: { state: "done" },
};
const render = (p: Partial<typeof s>, lang: "en" | "id" = "en") => { Object.assign(s, { data: D, error: null }, p); return html(h(ProjectParts, { space: "s", name: "Toko", edit: true, onAgreed: () => {} }), lang); };

describe("the project's Parts tab (U5, U14)", () => {
  it("the card is roomy and each part shows who usually asks as faces with first names", () => {
    const out = render({});
    expect(out).toContain('data-card="roomy"');
    expect(out).toContain('data-slot="avatar-disc"');
    expect(out).toContain(">Budi, Lina<");
  });
  it("a write that failed says why in the page's language; words nobody knows stay as they were kept", () => {
    const failed = (error: string, reason: unknown) => ({ data: { ...D, write: { state: "failed", error, reason, at: null, commit: null } } });
    const moved = failed("main changed while the parts were being written. Try again.", { key: "kept.mainMoved", values: {} });
    expect(render(moved, "id")).toContain("Branch main berubah saat bagian-bagiannya sedang ditulis. Coba lagi.");
    expect(render(moved, "id")).not.toContain("main changed");
    expect(render(moved)).toContain("main changed while the parts were being written. Try again.");
    expect(render(failed("Disk full", null), "id")).toContain("Disk full");
    expect(render(failed("Something newer", { key: "kept.newerThanThisPage", values: {} }), "id")).toContain("Something newer");
  });
  it("couldn't reach the server: nothing is lost, Try again", () => {
    const out = render({ data: undefined, error: new TypeError("Failed to fetch") });
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
    expect(out).toContain("Try again");
    expect(out).toContain('data-card="roomy"');
  });
});
