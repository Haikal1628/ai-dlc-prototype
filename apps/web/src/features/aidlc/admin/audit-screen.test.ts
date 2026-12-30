import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import type { AdminDecisionsDto } from "@starterkit/shared/contracts/aidlc-admin";
import { getT } from "../i18n";
import { html } from "../components/render.test-util";
import { AdminAuditScreen, decisionColumns } from "./audit-screen";

// U5 (PRD l.759) and U14 (tampilan-kosong) on Audit / Run decisions; mockup audit-run-decisions.html.
const zero = { planApproval: 0, finalApproval: 0, question: 0, paused: 0, release: 0, stopped: 0 };
const D: AdminDecisionsDto = {
  weeks: "5w", from: "2026-11-22T17:00:00.000Z", taken: 48, previous: 39, noComment: { without: 6, approvals: 31 }, against: { against: 5, withSuggestion: 38 }, escalated: 2,
  perWeek: [{ start: "2026-11-25", total: 20, counts: { ...zero, finalApproval: 12, release: 8 } }],
  topDeciders: [], projects: [], people: [],
};
const s = vi.hoisted(() => ({ data: undefined as unknown, error: null as unknown, state: { q: "", kind: "", outcome: "", personId: "" }, loadError: null as unknown }));
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/admin/audit", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/saved-views-menu", () => ({ SavedViewsMenu: () => null }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { id: "me" }, perms: new Set<string>() }) }));
vi.mock("./use-admin-insights", () => ({ useAdminDecisions: () => ({ data: s.data, error: s.error, isFetching: false, isPlaceholderData: false, refetch: vi.fn() }) }));
vi.mock("@/lib/client/use-table-query", () => ({
  useTableQuery: () => ({
    query: { data: { items: [], total: 0, page: 1, pageSize: 15 }, dataUpdatedAt: 0, isFetching: false, refetch: vi.fn() },
    state: s.state, set: vi.fn(), paging: { busy: false, page: 1, pageSize: 15, total: 0, onPage: vi.fn(), onPageSize: vi.fn() },
    hidden: undefined, setHidden: vi.fn(), rows: [], total: 0, totalCapped: false, sort: undefined, onSortChange: vi.fn(), filterQuery: "",
    loading: false, loadError: s.loadError, staleError: false,
  }),
}));
const render = (p: Partial<typeof s>) => {
  Object.assign(s, { data: D, error: null, state: { q: "", kind: "", outcome: "", personId: "" }, loadError: null }, p);
  return html(h(AdminAuditScreen));
};

describe("Audit / Run decisions in the shared layout (U5, U14)", () => {
  it("the lead line is the page head's description; roomy cards 24 px apart, without icons in their heads", () => {
    const out = render({});
    expect(out).toMatch(/^<div class="grid gap-6"/);
    expect(out).toMatch(/<header[^>]*>(?:(?!<\/header>).)*Every decision a person took/s);
    expect(out.match(/data-card="roomy"/g)?.length).toBe(3);
    expect(out).not.toMatch(/<header class="flex min-h-11[^"]*"><svg/);
  });
  it("every column but the request has a fixed width; the request never shrinks below a readable title", () => {
    const cols = decisionColumns(getT("en"), () => {}, () => null);
    expect(cols.filter((c) => !/(?<![\w-])w-\d+\b/.test(c.className ?? "")).map((c) => c.key)).toEqual(["request"]);
    expect(cols.find((c) => c.key === "request")?.className ?? "").toMatch(/min-w-56/);
  });
  it("a search that finds nothing offers Clear filters", () => {
    const out = render({ state: { q: "zz", kind: "", outcome: "", personId: "" } });
    expect(out).toContain("Check the spelling, or remove a filter to see more.");
    expect(out).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Clear filters/s);
  });
  it("the list couldn't reach the server: nothing is lost", () => {
    expect(render({ loadError: new TypeError("Failed to fetch") })).toContain("Your work is safe. Nothing you did was lost.");
  });
  it("the page couldn't load: the centred error in a roomy card, with Try again", () => {
    const out = render({ data: undefined, error: new TypeError("Failed to fetch") });
    expect(out).toMatch(/^<div class="grid gap-6"/);
    expect(out).toContain('data-card="roomy"');
    expect(out).toContain("Your work is safe. Nothing you did was lost.");
    expect(out).toContain("Try again");
  });
});
