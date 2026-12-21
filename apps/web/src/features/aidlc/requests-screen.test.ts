import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { formatTime } from "@starterkit/ui/lib/format";
import { html } from "./components/render.test-util";
// Imported here, not in the test: the screen's module graph is large, and its load must not count against the test's time.
import { AidlcRequestsScreen } from "./requests-screen";

// A list region with kept rows after a failed refresh shows the one stale notice (ui-standard §3, design after Q5).
const AT = Date.UTC(2026, 11, 19, 4, 12);
const refetch = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/requests", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/saved-views-menu", () => ({ SavedViewsMenu: () => null }));
vi.mock("./top-bar", () => ({ useBar: () => ({ selected: null, projects: [] }), NewRequest: () => null }));
vi.mock("@/lib/client/use-table-query", () => ({
  useTableQuery: () => ({
    query: { data: { items: [], total: 0, page: 1, pageSize: 15, counts: undefined }, dataUpdatedAt: AT, isFetching: false, refetch },
    state: { tab: "mine", q: "", status: [] }, set: vi.fn(), paging: { busy: false, page: 1, pageSize: 15, total: 0, onPage: vi.fn(), onPageSize: vi.fn() },
    hidden: undefined, setHidden: vi.fn(), rows: [], total: 0, totalCapped: false, sort: undefined, onSortChange: vi.fn(),
    loading: false, loadError: null, staleError: true,
  }),
}));

describe("Requests: a refresh that failed over kept rows", () => {
  it("shows the shared stale notice with the time of the kept data and Refresh now", () => {
    const out = html(h(AidlcRequestsScreen));
    expect(out).toContain(`Couldn&#x27;t reach the server. Showing what we had at ${formatTime(AT)}.`);
    expect(out).toContain("Refresh now");
  });
});
