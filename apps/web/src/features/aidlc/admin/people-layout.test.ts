import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import type { PersonRow } from "./people-model";
import { getT } from "../i18n";
import { html } from "../components/render.test-util";
import { peopleColumns } from "./people-screen";
import { PeopleTabs } from "./people-tabs";
import { RolesScreen } from "./roles-screen";

// U5, U8 on People and access (mockup people-and-access): the lead line in the head, grey route tabs, fixed columns,
// status as a dot and a word, roomy cards 24 px apart.
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/admin/roles", useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ perms: new Set(["aidlc.admin"]), starter: false, can: () => true }) }));
vi.mock("@/lib/shared/nav", async (own) => ({ ...(await own<object>()), APP_ADMIN_PAGE: "aidlc.admin" }));
const t = getT("en");
const def = { key: "aidlc", path: "/api/aidlc/admin/people" };
const cols = peopleColumns(t, true, () => false, () => undefined, def);
const p = { id: "u1", name: "Rina Saputri", email: "rina@example.test", adminRole: null, isActive: true, lastLoginAt: null, projects: [], canCreate: false } as unknown as PersonRow;
const cell = (key: string, r: PersonRow = p) => html(cols.find((c) => c.key === key)!.cell(r));

describe("People and access in the shared layout", () => {
  it("every column but the person has a fixed width", () => {
    expect(cols.filter((c) => !/(?<![\w-])w-\d+\b/.test(c.className ?? "")).map((c) => c.key)).toEqual(["name"]);
  });
  it("status is a dot and a word, never a coloured word alone", () => {
    expect(cell("status")).toContain("bg-healthy-mark");
    expect(cell("status", { ...p, isActive: false } as PersonRow)).toContain("bg-stopped-mark");
  });
  it("the tabs are the grey route tabs", () => {
    expect(html(h(PeopleTabs, { current: "users" }))).toContain('data-slot="route-tabs"');
  });
  it("Roles: the lead line is the head's description, roomy cards 24 px apart", () => {
    const out = html(h(RolesScreen));
    expect(out).toMatch(/^<div class="grid gap-6">/);
    const lead = t("admin.roles.lead").slice(0, 12);
    expect(out.indexOf(lead)).toBeGreaterThan(-1);
    expect(out.indexOf(lead)).toBeLessThan(out.indexOf("</header>"));
    expect(out).toContain('data-card="roomy"');
  });
});
