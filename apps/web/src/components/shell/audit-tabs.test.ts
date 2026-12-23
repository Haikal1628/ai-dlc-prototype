import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AuditTabs } from "./audit-tabs";

// U8 (design-system.md §5): Audit's two tabs use the grey route tabs, as Insights' Results and Spending do.
const s = vi.hoisted(() => ({ path: "/aidlc/admin/audit" }));
vi.mock("next/navigation", () => ({ usePathname: () => s.path }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ perms: new Set(["aidlc.admin", "audit.view", "role.view"]) }) }));
vi.mock("@/lib/shared/nav", () => ({ APP_ADMIN_PAGE: "aidlc.admin" }));
const words = { label: "Audit", decisions: "Run decisions", activity: "App activity" };

describe("AuditTabs (U8)", () => {
  it("are the grey route tabs, the open one current", () => {
    const out = renderToStaticMarkup(h(AuditTabs, { current: "decisions", words }));
    expect(out).toMatch(/^<nav data-slot="route-tabs"/);
    expect(out).toMatch(/aria-current="page"[^>]*>Run decisions</);
  });
  it("App activity stays filled on the sign-in log, its other page", () => {
    s.path = "/audit/auth";
    const out = renderToStaticMarkup(h(AuditTabs, { current: "activity", words }));
    expect(out).toContain("[&amp;_a[aria-current=true]]:bg-tray");
    expect(out).toMatch(/aria-current="true"[^>]*>App activity</);
  });
});
