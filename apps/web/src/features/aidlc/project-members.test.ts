import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { APP_ADMIN_CAPS } from "@starterkit/shared/aidlc/app-admin";
import { AIDLC_ROLE_PERMS } from "@starterkit/shared/aidlc/space-roles";
import { html } from "./components/render.test-util";
import { ProjectMembers, memberColumns } from "./project-members";
import { getT } from "./i18n";

// U5 (PRD l.759), U14 (tampilan-kosong), Q48 (the minimum-team warning once, on the project page above the tabs) and the
// no-badges rule on the project's Members tab.
const s = vi.hoisted(() => ({ state: { q: "" }, loadError: null as unknown, rows: [] as unknown[] }));
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/projects/p", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/saved-views-menu", () => ({ SavedViewsMenu: () => null }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("./use-aidlc", () => ({
  useAidlcAway: () => ({ data: { items: [], total: 0, page: 1, pageSize: 10 }, error: null, refetch: vi.fn(), isPlaceholderData: false }),
  useAidlcAwayActions: () => ({}),
  useAidlcMemberPermissions: () => ({ data: { items: [] }, error: null, refetch: vi.fn() }),
}));
vi.mock("@/lib/client/use-table-query", () => ({
  useTableQuery: () => ({
    query: { data: { items: s.rows, total: s.rows.length, page: 1, pageSize: 15 }, dataUpdatedAt: 0, isFetching: false, refetch: vi.fn() },
    state: s.state, set: vi.fn(), paging: { busy: false, page: 1, pageSize: 15, total: s.rows.length, onPage: vi.fn(), onPageSize: vi.fn() },
    hidden: undefined, setHidden: vi.fn(), rows: s.rows, total: s.rows.length, totalCapped: false, sort: undefined, onSortChange: vi.fn(),
    loading: false, loadError: s.loadError, staleError: false,
  }),
}));
const M = { userId: "u1", name: "Rina Lestari", username: "rina", email: "rina@example.test", roles: ["aidlc_owner"], active: true };
const render = (p: Partial<typeof s>, can: readonly string[] = ["member.manage"]) => {
  Object.assign(s, { state: { q: "" }, loadError: null, rows: [M] }, p);
  return html(h(ProjectMembers, { space: "s", name: "Toko", can, myRoles: [], notLive: { code: "owner", owners: 0, approvers: 0 } } as never));
};

describe("the project's Members tab (U5, U14, Q48)", () => {
  it("roomy cards 24 px apart; the minimum-team warning is not repeated here", () => {
    const out = render({});
    expect(out).toMatch(/^<div class="grid gap-6"/);
    expect(out.match(/data-card="roomy"/g)?.length).toBe(2);
    expect(out).not.toContain("Add a Product Owner to fix this.");
  });
  it("a member's status is a dot and words, not a chip", () => {
    expect(render({})).not.toContain('data-slot="status-chip"');
  });
  it("every column but the member has a fixed width", () => {
    const cols = memberColumns(getT("en"), () => undefined, () => undefined, false);
    expect(cols.filter((c) => !/(?<![\w-])w-\d+\b/.test(c.className ?? "")).map((c) => c.key)).toEqual(["name"]);
  });
  it("a Product Owner and the app's Admin add and change members; a Member reads the list", () => {
    for (const can of [AIDLC_ROLE_PERMS.aidlc_owner, APP_ADMIN_CAPS]) {
      const out = render({}, can);
      expect(out).toContain("Add member");
      expect(out).toContain('aria-label="Actions for Rina Lestari"');
    }
    const member = render({}, AIDLC_ROLE_PERMS.aidlc_member);
    expect(member).not.toContain("Add member");
    expect(member).not.toContain("Actions for Rina Lestari");
  });
  it("the app's Admin gets no actions on their own row: the API refuses them", () => {
    const rows = [{ ...M, userId: "me", name: "Ana Kusuma" }];
    expect(render({ rows }, APP_ADMIN_CAPS)).not.toContain("Actions for Ana Kusuma");
    expect(render({ rows }, AIDLC_ROLE_PERMS.aidlc_owner)).toContain("Actions for Ana Kusuma");
  });
  it("a search that finds nothing offers Clear filters", () => {
    const out = render({ state: { q: "zz" }, rows: [] });
    expect(out).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Clear filters/s);
  });
  it("couldn't reach the server: nothing is lost", () => {
    expect(render({ loadError: new TypeError("Failed to fetch"), rows: [] })).toContain("Your work is safe. Nothing you did was lost.");
  });
});
