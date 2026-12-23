import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { html } from "./components/render.test-util";
// Imported here, not in the test: the screen's module graph is large, and its load must not count against the test's time.
import { AidlcDecisionsScreen, decisionColumns } from "./decisions-screen";
import { getT } from "./i18n";

// U5 (PRD l.759): one layout for every /aidlc menu. Page head with its description line, 24 px between stacked cards,
// fixed columns (only the request column takes the rest), the action column right-aligned.
const row = { runId: "r1", number: 7, kind: "g2", title: "Export invoices to CSV", projectName: "Billing portal", dueAt: null, pool: ["Rina"], run: {}, choice: null, decidedAt: null };
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/decisions", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/saved-views-menu", () => ({ SavedViewsMenu: () => null }));
vi.mock("./top-bar", () => ({ useBar: () => ({ selected: null, projects: [] }) }));
vi.mock("@/lib/client/use-table-query", () => ({
  useTableQuery: () => ({
    query: { data: { items: [row], total: 1, page: 1, pageSize: 15, counts: undefined }, dataUpdatedAt: 0, isFetching: false, refetch: vi.fn() },
    state: { tab: "waitingForMe", q: "", kind: "" }, set: vi.fn(), paging: { busy: false, page: 1, pageSize: 15, total: 1, onPage: vi.fn(), onPageSize: vi.fn() },
    hidden: undefined, setHidden: vi.fn(), rows: [row], total: 1, totalCapped: false, sort: undefined, onSortChange: vi.fn(),
    loading: false, loadError: null, staleError: false,
  }),
}));

describe("Decisions: the shared /aidlc layout (U5)", () => {
  const out = html(h(AidlcDecisionsScreen));
  it("the page head has its description line", () => {
    expect(out).toContain("Everything waiting for you, most urgent first. Nothing moves until someone decides.");
  });
  it("24 px between stacked cards", () => {
    expect(out).toMatch(/^<div class="grid gap-6"/);
  });
  it("every column but the request has a fixed width, on each tab; Open is right-aligned", () => {
    for (const tab of ["waitingForMe", "decidedByMe", "waitingForOthers"] as const) {
      const cols = decisionColumns(getT("en"), tab);
      expect(cols.filter((c) => !/(?<![\w-])w-\d+\b/.test(c.className ?? "")).map((c) => c.key)).toEqual(["request"]);
      expect(cols.at(-1)).toMatchObject({ key: "open", align: "right" });
    }
  });
});
