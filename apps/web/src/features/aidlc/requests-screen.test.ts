import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { formatTime } from "@starterkit/ui/lib/format";
import { html } from "./components/render.test-util";
// Imported here, not in the test: the screen's module graph is large, and its load must not count against the test's time.
import { AidlcRequestsScreen, requestColumns } from "./requests-screen";
import { getT } from "./i18n";

const AT = Date.UTC(2026, 11, 19, 4, 12);
const refetch = vi.fn();
// What useTableQuery answers; each test sets the parts it is about.
const s = vi.hoisted(() => ({ state: { tab: "mine", q: "", status: "" }, loadError: null as unknown, staleError: false }));
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/requests", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/saved-views-menu", () => ({ SavedViewsMenu: () => null }));
vi.mock("./top-bar", () => ({ useBar: () => ({ selected: null, projects: [] }), NewRequest: () => null }));
vi.mock("@/lib/client/use-table-query", () => ({
  useTableQuery: () => ({
    query: { data: { items: [], total: 0, page: 1, pageSize: 15, counts: undefined }, dataUpdatedAt: AT, isFetching: false, refetch },
    state: s.state, set: vi.fn(), paging: { busy: false, page: 1, pageSize: 15, total: 0, onPage: vi.fn(), onPageSize: vi.fn() },
    hidden: undefined, setHidden: vi.fn(), rows: [], total: 0, totalCapped: false, sort: undefined, onSortChange: vi.fn(),
    loading: false, loadError: s.loadError, staleError: s.staleError,
  }),
}));
const render = (p: Partial<typeof s>) => { Object.assign(s, { state: { tab: "mine", q: "", status: "" }, loadError: null, staleError: false }, p); return html(h(AidlcRequestsScreen)); };

describe("Requests: a refresh that failed over kept rows", () => {
  it("shows the shared stale notice with the time of the kept data and Refresh now", () => {
    const out = render({ staleError: true });
    expect(out).toContain(`Couldn&#x27;t reach the server. Showing what we had at ${formatTime(AT)}.`);
    expect(out).toContain("Refresh now");
  });
});

// U5 (PRD l.759) and U14 (tampilan-kosong).
describe("Requests: the shared /aidlc layout and its states", () => {
  it("the page head has its line; 24 px between stacked cards; Mine and All are the card's head, not a row above it", () => {
    const out = render({});
    expect(out).toContain("Ask for one change: add a feature, fix a bug or change how it looks.");
    expect(out).toMatch(/^<div class="grid gap-6"/);
    const card = out.indexOf('data-card="roomy"');
    expect(card).toBeGreaterThan(0);
    expect(out.indexOf('role="radiogroup"')).toBeGreaterThan(card);
  });  it("the tab carries its count; the card doesn't repeat it", () => {
    expect(render({})).not.toContain('data-slot="panel-count"');
  });

  it("a search that finds nothing says so and offers Clear filters", () => {
    const out = render({ state: { tab: "mine", q: "invoice tax", status: "" } });
    expect(out).toContain("No request matches your search");
    expect(out).toContain("Check the spelling, or remove a filter to see more.");
    expect(out).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Clear filters/s);
  });
  it("a list that couldn't reach the server says nothing is lost, with Try again", () => {
    const out = render({ loadError: new TypeError("Failed to fetch") });
    expect(out).toContain("Couldn&#x27;t reach the server");
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
    expect(out).toContain("Try again");
  });
});

describe("Requests: fixed columns (U5)", () => {
  it("every column but the request has a fixed width; the run number is right-aligned", () => {
    const cols = requestColumns(getT("en"), AT);
    expect(cols.filter((c) => !/(?<![\w-])w-\d+\b/.test(c.className ?? "")).map((c) => c.key)).toEqual(["request"]);
    expect(cols.find((c) => c.key === "number")?.align).toBe("right");
  });
});
