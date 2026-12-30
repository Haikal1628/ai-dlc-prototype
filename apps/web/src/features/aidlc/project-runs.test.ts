import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { html } from "./components/render.test-util";
import { getT } from "./i18n";
// Imported here, not in the test: the screen's module graph is large, and its load must not count against the test's time.
import { ProjectRuns, projectRequestColumns } from "./project-runs";

// U5 (PRD l.759) and U14 (tampilan-kosong) on the project page's Requests tab.
const s = vi.hoisted(() => ({ state: { q: "", status: "" }, loadError: null as unknown }));
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/projects/p", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/saved-views-menu", () => ({ SavedViewsMenu: () => null }));
vi.mock("./project-lanes", () => ({ ProjectLanes: () => null }));
vi.mock("@/lib/client/use-table-query", () => ({
  useTableQuery: () => ({
    query: { data: { items: [], total: 0, page: 1, pageSize: 15, counts: undefined }, dataUpdatedAt: 0, isFetching: false, refetch: vi.fn() },
    state: s.state, set: vi.fn(), paging: { busy: false, page: 1, pageSize: 15, total: 0, onPage: vi.fn(), onPageSize: vi.fn() },
    hidden: undefined, setHidden: vi.fn(), rows: [], total: 0, totalCapped: false, sort: undefined, onSortChange: vi.fn(),
    loading: false, loadError: s.loadError, staleError: false,
  }),
}));
const render = (p: Partial<typeof s>) => { Object.assign(s, { state: { q: "", status: "" }, loadError: null }, p); return html(h(ProjectRuns, { space: "s", projectId: "p", view: "table", onView: () => {} })); };

describe("the project's Requests tab (U5, U14)", () => {
  it("every column but the request has a fixed width; numbers are right-aligned", () => {
    for (const parts of [false, true]) {
      const cols = projectRequestColumns(getT("en"), parts);
      expect(cols.filter((c) => !/(?<![\w-])w-\d+\b/.test(c.className ?? "")).map((c) => c.key)).toEqual(["request"]);
      expect(cols.filter((c) => c.key === "number" || c.key === "room").map((c) => c.align)).toEqual(["right", "right"]);
    }
  });
  it("who it waits for is said once: Where it is now names them, so Waiting on is hidden until asked for (PRD 1.33)", () => {
    expect(projectRequestColumns(getT("en")).filter((c) => c.defaultHidden).map((c) => c.key)).toEqual(["number", "waitingOn"]);
  });
  it("the card is roomy", () => {
    expect(render({})).toContain('data-card="roomy"');
  });
  it("a search that finds nothing offers Clear filters", () => {
    const out = render({ state: { q: "tax", status: "" } });
    expect(out).toContain("No request matches your search");
    expect(out).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Clear filters/s);
  });
  it("couldn't reach the server: nothing is lost", () => {
    expect(render({ loadError: new TypeError("Failed to fetch") })).toContain("Your work is safe. Nothing you did was lost.");
  });
});
