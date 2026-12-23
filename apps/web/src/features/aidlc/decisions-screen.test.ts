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
const s = vi.hoisted(() => ({ state: { tab: "waitingForMe", q: "", kind: "" }, rows: [] as unknown[], loadError: null as unknown }));
vi.mock("@/lib/client/use-table-query", () => ({
  useTableQuery: () => ({
    query: { data: { items: [row], total: 1, page: 1, pageSize: 15, counts: undefined }, dataUpdatedAt: 0, isFetching: false, refetch: vi.fn() },
    state: s.state, set: vi.fn(), paging: { busy: false, page: 1, pageSize: 15, total: 1, onPage: vi.fn(), onPageSize: vi.fn() },
    hidden: undefined, setHidden: vi.fn(), rows: s.rows, total: s.rows.length, totalCapped: false, sort: undefined, onSortChange: vi.fn(),
    loading: false, loadError: s.loadError, staleError: false,
  }),
}));

const render = (p: Partial<typeof s>) => { Object.assign(s, { state: { tab: "waitingForMe", q: "", kind: "" }, rows: [row], loadError: null }, p); return html(h(AidlcDecisionsScreen)); };

describe("Decisions: the shared /aidlc layout (U5)", () => {
  const out = render({});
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

describe("Decisions: who decides (Alvien, 23 Dec 2026)", () => {
  it("waiting for me: You first, the other Admins only as who else can", () => {
    const out = render({ rows: [{ ...row, pool: ["Citra Lestari"] }] });
    expect(out).toContain("You and 1 more");
    expect(out).not.toMatch(/>Citra Lestari</);
  });
});

describe("Decisions: the card head and its states (U5, U14)", () => {
  it("the three tabs are the card's head, and the card is roomy", () => {
    const out = render({});
    const card = out.indexOf('data-card="roomy"');
    expect(card).toBeGreaterThan(0);
    expect(out.indexOf('role="radiogroup"')).toBeGreaterThan(card);
    // The tab carries its count; the card doesn't repeat it (design, browser check 23 Dec 2026).
    expect(out).not.toContain('data-slot="panel-count"');
  });
  it("a search that finds nothing offers Clear filters", () => {
    const out = render({ state: { tab: "waitingForMe", q: "tax", kind: "" }, rows: [] });
    expect(out).toContain("No decision matches your search");
    expect(out).toContain("Check the spelling, or remove a filter to see more.");
    expect(out).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Clear filters/s);
  });
  it("a list that couldn't reach the server says nothing is lost", () => {
    const out = render({ rows: [], loadError: new TypeError("Failed to fetch") });
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
  });
});
