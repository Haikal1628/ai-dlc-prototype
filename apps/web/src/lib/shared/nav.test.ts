import { describe, expect, it } from "vitest";
import { actionsFor, activeChild, crumbs, inProductLanguage, sidebarSections, wordedCrumbs, wordedScope, wordedSections, isActive, isShowcasePath, isStarterPath, isSubPage, listedChildren, NAV, navFor, onItem, pagePerm, sidebarCurrent, spaceEntry, type NavItem } from "./nav";
import { DEFAULT_PREFS, viewHref } from "./prefs";
import { PERMISSIONS } from "@starterkit/shared/permissions";
import { APP_ADMIN_PAGE, type NavPerm } from "./nav";

/** Every permission, and the app's Admin role (`appAdmin`, AuthProvider adds it for Admin and Superadmin). */
const EVERYTHING = new Set<NavPerm>([...PERMISSIONS, APP_ADMIN_PAGE]);

const labels = (perms: Parameters<typeof navFor>[0], showcase = true) => navFor(perms, false, showcase).flatMap((s) => s.items.map((i) => i.label));

describe("navFor", () => {
  it("user.view sees AI-DLC's menus, Dashboard, Approvals, Members, Users, Design system, Profile only", () => {
    expect(labels(new Set(["user.view"]))).toEqual(["Home", "Decisions", "Projects", "Help", "Planning", "Requests", "Security", "Dashboard", "Approvals", "Members", "Users", "Design system", "Profile"]);
  });

  it("no permissions: items without a permission only; empty groups disappear", () => {
    const sections = navFor(new Set(), false, true);
    expect(sections.map((s) => s.id)).toEqual(["aidlc", "ask", "main", "space", "personal"]);
    expect(labels(new Set())).toEqual(["Home", "Decisions", "Projects", "Help", "Planning", "Requests", "Security", "Dashboard", "Approvals", "Members", "Design system", "Profile"]);
  });

  it("all permissions: every item, the brief's eight keeping their order (a new module's item goes anywhere between)", () => {
    const BRIEF = ["Dashboard", "Users", "Roles", "Permissions", "Activity log", "Sign-in log", "Design system", "Profile"];
    const all = NAV.map((n) => n.label);
    expect(all.filter((l) => BRIEF.includes(l))).toEqual(BRIEF);
    expect([...all.slice(0, 8), ...all.slice(-2)]).toEqual(["Home", "Decisions", "Projects", "Help", "Planning", "Requests", "Security", "Dashboard", "Design system", "Profile"]);
    // With the starter modules shown, every item but this product's own (`product`, the Roles tab of People and access).
    expect(navFor(EVERYTHING, false, true, true, true).flatMap(s => s.items.map(n => n.label))).toEqual(NAV.filter((n) => !n.product).map((n) => n.label));
    expect(labels(new Set(PERMISSIONS))).not.toContain("Reports");
  });

  it("a deployment that hides the catalog (showcase false) drops Design system for every role, Superadmin's every permission included", () => {
    for (const perms of [new Set(PERMISSIONS), new Set(["user.view", "audit.view"] as const), new Set<never>()]) {
      const off = labels(perms, false);
      expect(off).not.toContain("Design system");
      expect(off).toEqual(labels(perms).filter((l) => l !== "Design system"));
    }
    expect(navFor(new Set(), false, false).map((s) => s.id)).toEqual(["aidlc", "ask", "main", "space", "personal"]);
    expect(navFor(new Set(PERMISSIONS), false, false).flatMap((s) => s.items).flatMap((n) => [n.href, ...(n.children ?? []).map((c) => c.href)])
      .filter((h) => isShowcasePath(h))).toEqual([]);
  });

  it("the catalog is the one showcase item: /ds and every page below it, nothing else", () => {
    expect(NAV.filter((n) => n.showcase).map((n) => n.href)).toEqual(["/ds"]);
    for (const p of ["/ds", "/ds/", "/ds/forms", "/ds/data/x", "/ds?q=1"]) expect(isShowcasePath(p), p).toBe(true);
    for (const p of ["/", "/dsx", "/users", "/me", "/d", "/ds-pages"]) expect(isShowcasePath(p), p).toBe(false);
  });

  it("shortcuts are unique", () => {
    const keys = NAV.map((n) => n.shortcut).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("the starter modules (STARTER_MODULES): this product hides them", () => {
  const off = (perms: Parameters<typeof navFor>[0]) => navFor(perms, false, true, true, true, false).map((s) => [s.label, s.items.map((i) => i.label)]);
  it("off, every permission: AI-DLC's menus in two groups; People and access, Roles, Audit and the Sign-in log (page search only) under Admin (Q9 names); Profile", () => {
    expect(off(new Set(PERMISSIONS))).toEqual([["AI-DLC", ["Home", "Decisions", "Projects", "Help"]], ["Ask AI", ["Planning", "Requests", "Security"]], ["Admin", ["People and access", "Roles", "Audit", "Sign-in log"]], ["Personal", ["Profile"]]]);
  });
  it("off, no permissions: the sidebar is never empty (AI-DLC and Profile); no Admin heading without its permissions", () => {
    expect(off(new Set())).toEqual([["AI-DLC", ["Home", "Decisions", "Projects", "Help"]], ["Ask AI", ["Planning", "Requests", "Security"]], ["Personal", ["Profile"]]]);
    expect(off(new Set(["audit.view"]))).toContainEqual(["Admin", ["Audit", "Sign-in log"]]);
  });
  it("off, the sidebar follows PRD 12.4 (mockup bar-atas): the AI-DLC items without a heading, Admin, no Profile (it is in the name card's menu)", () => {
    const side = (perms: Parameters<typeof navFor>[0]) => sidebarSections(navFor(perms, false, true, true, true, false), false).map((s) => [s.label, s.items.map((i) => i.label)]);
    // The Admin group (Q9, PRD "Area admin"): Insights for the app's Admins, then Audit and People and access by their
    // permissions, each menu once a real page is behind it (Settings with Q12); Roles is a tab of People and access (Q13).
    expect(side(EVERYTHING)).toEqual([["Work", ["Home", "Decisions", "Projects", "Help"]], ["Ask AI", ["Planning", "Requests", "Security"]], ["Admin", ["Insights", "Audit", "People and access", "Settings"]]]);
    expect(side(new Set(PERMISSIONS))).toEqual([["Work", ["Home", "Decisions", "Projects", "Help"]], ["Ask AI", ["Planning", "Requests", "Security"]], ["Admin", ["Audit", "People and access"]]]);
    expect(side(new Set(["role.view"]))).toEqual([["Work", ["Home", "Decisions", "Projects", "Help"]], ["Ask AI", ["Planning", "Requests", "Security"]]]);
    expect(side(new Set([APP_ADMIN_PAGE]))).toEqual([["Work", ["Home", "Decisions", "Projects", "Help"]], ["Ask AI", ["Planning", "Requests", "Security"]], ["Admin", ["Insights", "Audit", "Settings"]]]);
    // Audit (Q11) is Run decisions for an app Admin; someone who reads only the activity log keeps it as their Audit, never both.
    const audit = (perms: Parameters<typeof navFor>[0]) => sidebarSections(navFor(perms, false, true, true, true, false), false).flatMap((s) => s.items).filter((i) => i.label === "Audit").map((i) => i.href);
    expect(audit(EVERYTHING)).toEqual(["/aidlc/admin/audit"]);
    expect(audit(new Set(["audit.view"]))).toEqual(["/audit/activity"]);
    // The page search lists one Audit too: for an app Admin the activity log keeps its own name.
    const named = (perms: Parameters<typeof navFor>[0]) => navFor(perms, false, true, true, true, false).flatMap((s) => s.items).filter((i) => i.label === "Audit").map((i) => i.href);
    expect(named(EVERYTHING)).toEqual(["/aidlc/admin/audit"]);
    expect(named(new Set(["audit.view"]))).toEqual(["/audit/activity"]);
    // Its App activity tab keeps Audit current in the sidebar, while the activity log keeps its own crumb and permission.
    const auditItem = NAV.find((n) => n.href === "/aidlc/admin/audit")!;
    expect(sidebarCurrent("/audit/activity", auditItem)).toBe(true);
    expect(sidebarCurrent("/audit/auth", auditItem)).toBe(false);
    // Its Sign-ins segment (/audit/auth, Q38) keeps the Admin group's Audit current too, never a menu of its own.
    const adminAudit = (perms: Parameters<typeof navFor>[0], href: string) => navFor(perms, false, true, true, true, false).flatMap((s) => s.items).find((i) => i.href === href)!;
    expect(sidebarCurrent("/audit/auth", adminAudit(EVERYTHING, "/aidlc/admin/audit"))).toBe(true);
    expect(sidebarCurrent("/audit/auth", adminAudit(new Set(["audit.view"]), "/audit/activity"))).toBe(true);
    expect(side(new Set(["audit.view"])).flatMap(([, items]) => items)).not.toContain("Sign-in log");
    // With the starter modules shown, the Sign-in log is its own menu again, and the Activity log is not lit there.
    const starterOn = navFor(EVERYTHING, false, true, true, true, true).flatMap((s) => s.items);
    expect(starterOn.map((i) => i.label)).toContain("Sign-in log");
    expect(sidebarCurrent("/audit/auth", starterOn.find((i) => i.href === "/audit/activity")!)).toBe(false);
    expect(pagePerm("/audit/activity")).toBe("audit.view");
    expect(side(new Set())).toEqual([["Work", ["Home", "Decisions", "Projects", "Help"]], ["Ask AI", ["Planning", "Requests", "Security"]]]);
    // On, the starter kit's own sidebar stays as it is.
    const all = navFor(new Set(PERMISSIONS), false, true, true, true, true);
    expect(sidebarSections(all, true)).toEqual(all);
  });
  it("on: every starter module is back, in its own groups", () => {
    const on = navFor(EVERYTHING, false, true, true, true, true).flatMap((s) => s.items.map((i) => i.label));
    expect(on).toEqual(NAV.filter((n) => !n.product).map((n) => n.label));
  });
  it("off: no page search action, breadcrumb or shortcut into a hidden module", () => {
    expect(actionsFor(new Set(PERMISSIONS), false, true, false).map((a) => a.href)).toEqual(["/users/new"]);
    expect(crumbs("/approvals", new Set(PERMISSIONS), true, false)).toEqual([]);
    // The page search and the breadcrumb call the pages by the sidebar's names.
    expect(crumbs("/users", new Set(PERMISSIONS), true, false).map((c) => c.label)).toEqual(["People and access"]);
    expect(crumbs("/audit/activity", new Set(PERMISSIONS), true, false).map((c) => c.label)).toEqual(["Audit"]);
    expect(crumbs("/users", new Set(PERMISSIONS), true, true).map((c) => c.label)).toEqual(["Users"]);
    // App activity (Q38): both logs are the Audit page, for an app Admin too, as their heading says; shown, each its own.
    for (const p of ["/audit/activity", "/audit/auth"]) expect(crumbs(p, EVERYTHING, true, false).map((c) => c.label)).toEqual(["Audit"]);
    expect(crumbs("/audit/auth", EVERYTHING, true, true).map((c) => c.label)).toEqual(["Sign-in log"]);
    expect(navFor(new Set(PERMISSIONS), false, true, true, true, false).flatMap((s) => s.items).filter((n) => n.starter)).toEqual([]);
  });
  it("the hidden modules are design's list, the catalog included; Users, Roles, Activity log, Profile and AI-DLC are not among them", () => {
    expect(NAV.filter((n) => n.starter).map((n) => n.label)).toEqual(["Dashboard", "Projects", "Approvals", "Members", "Reports", "API mappings", "Permissions", "Workflows", "Integrations", "Design system"]);
    for (const p of ["/approvals", "/spaces/x/members", "/projects/new", "/ds/forms"]) expect(isStarterPath(p), p).toBe(true);
    for (const p of ["/", "/users", "/roles", "/audit/activity", "/audit/auth", "/me", "/aidlc", "/aidlc/projects", "/aidlc/requests/x"]) expect(isStarterPath(p), p).toBe(p === "/");
  });
  it("AI-DLC Home is active on Home only; a run is Requests' (PRD 12.4, menu-lima); Decisions on its own page", () => {
    const home = NAV.find((n) => n.href === "/aidlc")!, projects = NAV.find((n) => n.href === "/aidlc/projects")!;
    const requests = NAV.find((n) => n.href === "/aidlc/requests")!, decisions = NAV.find((n) => n.href === "/aidlc/decisions")!;
    expect(onItem("/aidlc", home)).toBe(true);
    for (const p of ["/aidlc/projects", "/aidlc/help", "/aidlc/requests/x", "/aidlc/decisions"]) expect(onItem(p, home), p).toBe(false);
    for (const p of ["/aidlc/requests", "/aidlc/requests/x"]) expect(onItem(p, requests), p).toBe(true);
    expect(onItem("/aidlc/decisions", decisions)).toBe(true);
    expect(onItem("/aidlc/projects/x", projects)).toBe(true);
    expect(crumbs("/aidlc/projects", new Set(), true, false).map((c) => c.label)).toEqual(["Projects"]);
  });
});

describe("space group", () => {
  const S = "/spaces/5b0c1f2e-0000-4000-8000-000000000000";
  it("in no space the Space group is gone, other permitted items stay; a space.manage holder keeps it (Create space on /spaces)", () => {
    expect(navFor(new Set(), true, true).map((s) => s.id)).toEqual(["aidlc", "ask", "main", "personal"]);
    expect(navFor(new Set(["space.manage"]), true, true).map((s) => s.id)).toContain("space");
    expect(navFor(new Set(), false, true).map((s) => s.id)).toContain("space");
  });
  it("Members (G E) is the entry /spaces, active there and on a space's members page and below", () => {
    const m = NAV.find((n) => n.space === "members")!;
    expect([m.label, m.href, m.shortcut, m.group, m.perm]).toEqual(["Members", "/spaces", "G E", "space", null]);
    for (const p of ["/spaces", `${S}/members`, `${S}/members/x`]) expect(onItem(p, m), p).toBe(true);
    for (const p of ["/spacesx", `${S}/membersx`, "/users"]) expect(onItem(p, m), p).toBe(false);
  });
  it("a space's page is its nav page itself (the space is in the switcher); /spaces names nothing", () => {
    const all = new Set(PERMISSIONS);
    expect(crumbs(`${S}/members`, all, true).map((c) => c.label)).toEqual(["Members"]);
    expect(crumbs("/spaces", all, true)).toEqual([]);
    expect(isSubPage(`${S}/members`)).toBe(false);
    expect(pagePerm(`${S}/members`)).toBeNull(); // membership: the API decides (page-guard openSpace)
  });
});

describe("spaceEntry: where the space entry opens (its redirect and the navigation's link)", () => {
  const [A, B, C] = [{ id: "a" }, { id: "b" }, { id: "c" }];
  it("the space being viewed, else the remembered one while it is listed, else the first; none: null", () => {
    expect(spaceEntry("members", [A, B, C], "b")).toBe("/spaces/b/members");
    expect(spaceEntry("members", [A, B, C], "b", "c")).toBe("/spaces/c/members");
    expect(spaceEntry("members", [B, A], "gone")).toBe("/spaces/b/members");
    expect(spaceEntry("members", [A], "a", "gone")).toBe("/spaces/a/members");
    expect(spaceEntry("members", [], null)).toBeNull();
    expect(spaceEntry("members", [{ id: "a/b" }], null)).toBe("/spaces/a%2Fb/members");
  });
});

describe("isActive / crumbs", () => {
  it("/ is active only on /; others match sub-paths", () => {
    expect(isActive("/users/u-1", "/")).toBe(false);
    expect(isActive("/users/u-1", "/users")).toBe(true);
    expect(isActive("/usersx", "/users")).toBe(false);
  });
  it("breadcrumb: the nav page the path belongs to, then nothing for unknown; a sub-page is one below its nav page", () => {
    const all = new Set(PERMISSIONS);
    expect(crumbs("/audit/activity", all, true).map((c) => [c.label, c.href])).toEqual([["Activity log", "/audit/activity"]]);
    expect(crumbs("/users/u-1", all, true).map((c) => c.label)).toEqual(["Users"]);
    expect(crumbs("/nope", all, true)).toEqual([]);
    expect([isSubPage("/users"), isSubPage("/users/u-1"), isSubPage("/me/security"), isSubPage("/"), isSubPage("/nope")]).toEqual([false, true, true, false, false]);
  });
  it("breadcrumb: a page the viewer can't open doesn't name itself", () => {
    expect(crumbs("/roles", new Set(["user.view"]), true)).toEqual([]);
    expect(crumbs("/roles/role-admin", new Set(["user.view"]), true)).toEqual([]);
    expect(crumbs("/users/u-1", new Set(["user.view"]), true).map((c) => c.label)).toEqual(["Users"]);
  });
});

describe("pagePerm", () => {
  it("the AI-DLC admin pages need the app's Admin role (Q9): /aidlc/admin/metrics", () => {
    expect(pagePerm("/aidlc/admin/metrics")).toBe(APP_ADMIN_PAGE);
    expect(crumbs("/aidlc/admin/metrics", new Set(PERMISSIONS), true, false)).toEqual([]);
  });
  it("People and access / Roles (F-B3, /aidlc/admin/roles): this product only, the app's Admins only; the page search lists it, the sidebar never; People and access stays current", () => {
    const search = (perms: Set<NavPerm>, starter: boolean) => navFor(perms, false, true, true, true, starter).flatMap((s) => s.items);
    const users = (starter: boolean) => search(EVERYTHING, starter).find((n) => n.href === "/users")!;
    // Starter modules hidden (this product): listed for an app Admin, never in the sidebar, Users is current on it.
    expect(search(EVERYTHING, false).map((i) => i.href)).toContain("/aidlc/admin/roles");
    expect(search(new Set(PERMISSIONS), false).map((i) => i.href)).not.toContain("/aidlc/admin/roles");
    expect(sidebarSections(navFor(EVERYTHING, false, true, true, true, false), false).flatMap((s) => s.items).map((i) => i.href)).not.toContain("/aidlc/admin/roles");
    expect(sidebarCurrent("/aidlc/admin/roles", users(false))).toBe(true);
    // Starter modules shown: no such entry anywhere, and Users is no longer lit on it.
    expect(search(EVERYTHING, true).map((i) => i.href)).not.toContain("/aidlc/admin/roles");
    expect(sidebarCurrent("/aidlc/admin/roles", users(true))).toBe(false);
    // The page and its permission stay in both modes (the page guard reads pagePerm).
    expect(pagePerm("/aidlc/admin/roles")).toBe(APP_ADMIN_PAGE);
    expect(isSubPage("/aidlc/admin/roles")).toBe(false);
  });
  it("the Roles tab's breadcrumb is People and access (a link to /users), then Roles; none for a viewer who may not open it", () => {
    expect(crumbs("/aidlc/admin/roles", EVERYTHING, true, false)).toEqual([{ label: "People and access", href: "/users", icon: "users" }, { label: "Roles" }]);
    expect(crumbs("/aidlc/admin/roles", new Set([APP_ADMIN_PAGE]), true, false)).toEqual([{ label: "People and access", href: undefined, icon: "users" }, { label: "Roles" }]);
    expect(crumbs("/aidlc/admin/roles", new Set(PERMISSIONS), true, false)).toEqual([]);
    expect(crumbs("/users", EVERYTHING, true, false).map((c) => c.label)).toEqual(["People and access"]);
  });
  it("no viewer's page search lists two entries with the same name; with the starter modules shown, one Roles", () => {
    const viewers: Set<NavPerm>[] = [EVERYTHING, new Set(PERMISSIONS), new Set([APP_ADMIN_PAGE]), new Set(["user.view", "role.view"]), new Set(["audit.view"])];
    const names = (perms: Set<NavPerm>, starter: boolean) => navFor(perms, false, true, true, true, starter).flatMap((s) => s.items)
      .flatMap((n) => [n.label, ...(n.children ?? []).filter((c) => c.href !== n.href).map((c) => `${n.label} / ${c.label}`)]);
    for (const perms of viewers) {
      const off = names(perms, false);
      expect(off.filter((l, i) => off.indexOf(l) !== i), [...perms].join()).toEqual([]);
      expect(names(perms, true).filter((l) => /roles/i.test(l)).length, [...perms].join()).toBeLessThanOrEqual(1);
    }
  });
  it("Spending (Q10, /aidlc/admin/costs) is a tab of Insights: its permission, its crumb, its active item", () => {
    const insights = NAV.find((n) => n.href === "/aidlc/admin/metrics")!;
    expect(pagePerm("/aidlc/admin/costs")).toBe(APP_ADMIN_PAGE);
    const admin = new Set<NavPerm>([...PERMISSIONS, APP_ADMIN_PAGE]);
    expect(crumbs("/aidlc/admin/costs?range=7d", admin, true, false).map((c) => c.label)).toEqual(["Insights"]);
    expect(crumbs("/aidlc/admin/costs", new Set(PERMISSIONS), true, false)).toEqual([]);
    expect(isSubPage("/aidlc/admin/costs")).toBe(false);
    expect(NAV.filter((n) => onItem("/aidlc/admin/costs", n))).toEqual([insights]);
  });
  it("is the nav page's permission, with the finer rules for creating and editing users", () => {
    expect(pagePerm("/")).toBeNull();
    expect(pagePerm("/me/security")).toBeNull();
    expect(pagePerm("/users?page=2")).toBe("user.view");
    expect(pagePerm("/users/u-1")).toBe("user.view");
    expect(pagePerm("/users/new")).toBe("user.create");
    expect(pagePerm("/users/u-1/edit/")).toBe("user.edit");
    expect(pagePerm("/roles/role-admin")).toBe("role.view");
    expect(pagePerm("/permissions")).toBe("permission.view");
    expect(pagePerm("/audit/auth")).toBe("audit.view");
    expect(pagePerm("/nope")).toBeNull();
  });
});

describe("nav children", () => {
  const users = NAV.find((n) => n.href === "/users")!;
  it("Users has one navigation entry; its status views remain URL filters and the remembered view is preserved", () => {
    expect(users.children).toBeUndefined();
    expect(users.shortcut).toBe("G U");
    expect(navFor(new Set(PERMISSIONS), false, true).flatMap(s => s.items).filter(n => n.href === "/users")).toHaveLength(1);
    const query = "pageSize=25&role=Viewer&status=active&status=inactive";
    expect(viewHref(users.href, { ...DEFAULT_PREFS, views: { "/users": query } })).toBe(`/users?${query}`);
  });
  it("activeChild remains available for another module with named child views", () => {
    const item: NavItem = { ...users, children: [
      { href: "/users", label: "All", icon: "users" },
      { href: "/users?status=inactive", label: "Inactive", icon: "users" },
    ] };
    expect(activeChild(item, "/users", new URLSearchParams(""))?.label).toBe("All");
    expect(activeChild(item, "/users", new URLSearchParams("status=inactive&sort=-createdAt&page=2"))?.label).toBe("Inactive");
    expect(activeChild(item, "/users", new URLSearchParams("role=Admin"))?.label).toBe("All");
    expect(activeChild(item, "/users/u-1", new URLSearchParams(""))).toBeNull();
  });

  const ds = NAV.find((n) => n.href === "/ds")!;
  const none = new URLSearchParams("");
  it("Design system lists its eight pages in order, without icons", () => {
    expect(ds.children?.map((c) => [c.label, c.href])).toEqual([
      ["Overview", "/ds"], ["Foundations", "/ds/foundations"], ["Components", "/ds/components"], ["Forms", "/ds/forms"],
      ["Feedback", "/ds/feedback"], ["Data display", "/ds/data"], ["Illustrations", "/ds/visuals"], ["Motion", "/ds/motion"],
    ]);
    expect(ds.children?.some((c) => c.icon)).toBe(false);
    expect(NAV.filter((n) => n.children).map((n) => n.href)).toEqual(["/approvals", "/workflows", "/integrations", "/ds"]); // Configuration lists Workflows, then Integrations (W2-2)
  });
  it("a sub-route child is active on its path and below it; the child on the parent's path only on that exact path", () => {
    expect(activeChild(ds, "/ds", none)?.label).toBe("Overview");
    expect(activeChild(ds, "/ds/", new URLSearchParams("q=button"))?.label).toBe("Overview");
    expect(activeChild(ds, "/ds/forms", none)?.label).toBe("Forms");
    expect(activeChild(ds, "/ds/forms/x", none)?.label).toBe("Forms");
    expect(activeChild(ds, "/ds/forms/?tab=a#ds-time", none)?.label).toBe("Forms");
    expect(activeChild(ds, "/ds/data", none)?.label).toBe("Data display");
    expect(activeChild(ds, "/ds/formsx", none)).toBeNull();
    expect(activeChild(ds, "/ds/affect", none)).toBeNull();
    expect(activeChild(ds, "/users", none)).toBeNull();
  });
  it("sub-route and query children mix: a sub-route child never matches on the parent's own path", () => {
    const item: NavItem = { ...users, children: [
      { href: "/users/archive", label: "Archive" },
      { href: "/users", label: "All" },
      { href: "/users?status=inactive", label: "Inactive" },
    ] };
    expect(activeChild(item, "/users", none)?.label).toBe("All");
    expect(activeChild(item, "/users", new URLSearchParams("status=inactive"))?.label).toBe("Inactive");
    expect(activeChild(item, "/users/archive/2024", new URLSearchParams("status=inactive"))?.label).toBe("Archive");
    expect(activeChild(item, "/users/u-1", none)).toBeNull();
  });
  it("the breadcrumb and the page permission of a child page are its nav page's", () => {
    expect(crumbs("/ds/forms", new Set(), true).map((c) => [c.label, c.href])).toEqual([["Design system", "/ds"]]);
    // A deployment that hides the catalog: its 404 inside the shell (a client navigation) names nothing, for any role.
    expect(crumbs("/ds/forms", new Set(PERMISSIONS), false)).toEqual([]);
    expect(crumbs("/ds", new Set(), false)).toEqual([]);
    expect(crumbs("/users/u-1", new Set(PERMISSIONS), false).map((c) => c.label)).toEqual(["Users"]);
    expect([isSubPage("/ds"), isSubPage("/ds/forms")]).toEqual([false, true]);
    expect(pagePerm("/ds/motion")).toBeNull();
  });
});

describe("groups (W2-2)", () => {
  const sections = (perms: Parameters<typeof navFor>[0]) => navFor(perms, false, true).map((s) => [s.label, s.items.map((i) => i.label)]);
  it("every permission: AI-DLC, Main, Space, Access (who can do what), Configuration (what the app is set up to do), Audit, Personal", () => {
    expect(sections(new Set(PERMISSIONS))).toEqual([
      ["AI-DLC", ["Home", "Decisions", "Projects", "Help"]], ["Ask AI", ["Planning", "Requests", "Security"]], ["Main", ["Dashboard", "Projects", "Approvals"]], ["Space", ["Members"]], ["Access", ["Users", "Roles", "Permissions"]],
      ["Configuration", ["Workflows", "Integrations"]], ["Audit", ["Activity log", "Sign-in log"]], ["Personal", ["Design system", "Profile"]],
    ]);
  });
  it("a role without a group's permissions sees no heading for it; one of the group's permissions brings the heading with that item only", () => {
    const ids = (perms: Parameters<typeof navFor>[0]) => navFor(perms, false, true).map((s) => s.id);
    expect(ids(new Set(["user.view", "audit.view"]))).toEqual(["aidlc", "ask", "main", "space", "access", "audit", "personal"]); // the demo Viewer
    expect(ids(new Set(["workflow.view"]))).toEqual(["aidlc", "ask", "main", "space", "configuration", "personal"]);
    expect(sections(new Set(["integration.view"]))).toContainEqual(["Configuration", ["Integrations"]]);
    expect(sections(new Set(["role.view", "workflow.view"]))).toContainEqual(["Access", ["Roles"]]);
  });
  it("a new item's group must be one of the declared groups (typecheck), and every declared item lands in a heading", () => {
    // @ts-expect-error "settings" is not a NavGroup: an item in an unknown group fails typecheck instead of vanishing from the sidebar.
    const unknown: NavItem = { href: "/settings", label: "Settings", icon: "ds", shortcut: "", group: "settings", perm: null };
    expect(unknown.group).toBe("settings");
    expect(navFor(EVERYTHING, false, true, true, true).flatMap((s) => s.items)).toEqual(NAV.filter((n) => !n.product));
  });
});

describe("Integrations (named Open API until W2-2)", () => {
  it("one item under Configuration for integration.view, its connectors and call log as children; every page below needs integration.view", () => {
    const o = NAV.find((n) => n.href === "/integrations")!;
    expect([o.label, o.group, o.perm, o.children?.map((c) => c.href)]).toEqual(["Integrations", "configuration", "integration.view", ["/integrations", "/integrations/calls"]]);
    for (const p of ["/integrations", "/integrations/calls", "/integrations/0190f5a0-0000-7000-8000-000000000001"]) expect(pagePerm(p)).toBe("integration.view");
    expect(labels(new Set(["user.view"]))).not.toContain("Integrations");
  });
  it("keeps its shortcut G O (D8: existing shortcuts stay) and its former name as a page search keyword; no destination is named Open API", () => {
    const o = NAV.find((n) => n.href === "/integrations")!;
    expect([o.shortcut, o.keywords]).toEqual(["G O", ["Open API"]]);
    expect(NAV.flatMap((n) => [n.label, ...(n.children ?? []).map((c) => c.label)])).not.toContain("Open API");
    expect(crumbs("/integrations/calls", new Set(["integration.view"]), true).map((c) => c.label)).toEqual(["Integrations"]);
  });
});

describe("Approvals and Workflows", () => {
  it("Approvals is for everyone, its views Waiting for me and All requests; Workflows needs workflow.view, its library and approval rules", () => {
    const a = NAV.find((n) => n.href === "/approvals")!;
    expect([a.group, a.perm, a.shortcut]).toEqual(["main", null, "G V"]);
    expect(activeChild(a, "/approvals", new URLSearchParams("mine=1"))?.label).toBe("Waiting for me");
    expect(activeChild(a, "/approvals", new URLSearchParams("status=pending"))?.label).toBe("All requests");
    const w = NAV.find((n) => n.href === "/workflows")!;
    expect([w.group, w.perm, w.shortcut]).toEqual(["configuration", "workflow.view", "G W"]);
    expect(activeChild(w, "/workflows/rules", new URLSearchParams())?.label).toBe("Approval rules");
    for (const p of ["/workflows", "/workflows/rules", "/workflows/0190f5a0-0000-7000-8000-000000000001"]) expect(pagePerm(p)).toBe("workflow.view");
    expect(pagePerm("/approvals/0190f5a0-0000-7000-8000-000000000001")).toBeNull();
    expect(labels(new Set(["user.view"]))).not.toContain("Workflows");
  });
});

describe("palette actions (actionsFor)", () => {
  it("Create user only for user.create; a viewer with user.view alone sees the Users page but not the action", () => {
    const labels = (perms: string[]) => actionsFor(new Set(perms) as Parameters<typeof actionsFor>[0], false, true).map((a) => a.label);
    expect(labels(["user.view", "user.create"])).toEqual(["Create user"]);
    expect(labels(["user.view"])).toEqual([]);
    expect(labels(["user.view", "audit.view"])).toEqual([]); // the demo Viewer
    expect(labels(["project.view", "project.create", "user.view", "user.create"])).toEqual(["Create project", "Create user"]);
    expect(labels([])).toEqual([]);
  });

  it("a deployment that hides the catalog offers no action into it; every other action stays", () => {
    const all = new Set(PERMISSIONS);
    expect(actionsFor(all, false, false)).toEqual(actionsFor(all, false, true).filter((a) => !isShowcasePath(a.href)));
    expect(actionsFor(all, false, false).map((a) => a.label)).toEqual(["Create project", "Create user"]);
  });

  it("every action is a page below its item whose page permission pagePerm names (architecture.test.ts checks its page.tsx)", () => {
    for (const n of NAV) for (const a of n.actions ?? []) {
      expect(a.href.startsWith(`${n.href}/`)).toBe(true);
      expect(pagePerm(a.href)).not.toBeNull();
    }
  });
});

describe("listedChildren: the children under an item in the sidebar and the drawer", () => {
  const listed = (active: boolean) => NAV.map((n) => [n.label, listedChildren(n, active).map((c) => c.label)] as const).filter(([, cs]) => cs.length);
  it("closed: only Approvals' Waiting for me (D5); All requests, at the item's own address, adds nothing beside the Approvals link", () => {
    expect(listed(false)).toEqual([["Approvals", ["Waiting for me"]]]);
  });
  it("open: every child of the item, Approvals' All requests included", () => {
    expect(listed(true)).toEqual(NAV.filter((n) => n.children?.length).map((n) => [n.label, n.children!.map((c) => c.label)]));
    expect(listedChildren(NAV.find((n) => n.href === "/approvals")!, true).map((c) => c.label)).toEqual(["Waiting for me", "All requests"]);
  });
  it("the rule is the address, not the label: a closed item of views lists each view whose address differs from its own", () => {
    const item: NavItem = { href: "/things", label: "Things", icon: "ds", shortcut: "", group: "main", perm: null, children: [
      { href: "/things?state=open", label: "Open things" }, { href: "/things", label: "All things" }, { href: "/things?mine=1", label: "My things" },
    ] };
    expect(listedChildren(item, false).map((c) => c.label)).toEqual(["Open things", "My things"]);
    expect(listedChildren({ ...item, children: [{ href: "/things/sub", label: "Sub" }, { href: "/things?x=1", label: "X" }] }, false)).toEqual([]);
  });
});

describe("the AI-DLC language on /aidlc pages (design, after id mapping)", () => {
  const ALL = new Set(PERMISSIONS);
  const ID = { Work: "Kerja", "Ask AI": "Minta AI", Planning: "Perencanaan", Home: "Beranda", Decisions: "Keputusan", Requests: "Request", Security: "Keamanan", Projects: "Project", Help: "Bantuan", Audit: "Audit", "People and access": "Orang dan akses" };
  const work = (path: string, words: Record<string, string> | null) =>
    wordedSections(sidebarSections(navFor(ALL, false, false, false, false, false), false), words, path, false).find((s) => s.id === "aidlc")!;
  it("on an /aidlc page the WORK group and its items read in the viewer's AI-DLC language", () => {
    const s = work("/aidlc/projects/x", ID);
    expect([s.label, ...s.items.map((n) => n.label)]).toEqual(["Kerja", "Beranda", "Keputusan", "Project", "Bantuan"]);
    const ask = wordedSections(sidebarSections(navFor(ALL, false, false, false, false, false), false), ID, "/aidlc/projects/x", false).find((x) => x.id === "ask")!;
    expect([ask.label, ...ask.items.map((n) => n.label)]).toEqual(["Minta AI", "Perencanaan", "Request", "Keamanan"]);
    expect(wordedCrumbs(crumbs("/aidlc/decisions", ALL, false, false), ID, "/aidlc/decisions", false).map((c) => c.label)).toEqual(["Keputusan"]);
  });
  it("People and access (/users itself, F-B3) reads in it too, and its Roles tab's crumbs", () => {
    expect(work("/users", ID).label).toBe("Kerja");
    const words = { ...ID, Roles: "Peran" };
    const admin = new Set<NavPerm>([...PERMISSIONS, APP_ADMIN_PAGE]);
    expect(wordedCrumbs(crumbs("/aidlc/admin/roles", admin, false, false), words, "/aidlc/admin/roles", false).map((c) => c.label)).toEqual(["Orang dan akses", "Peran"]);
  });
  it("the Admin group reads in it too", () => {
    const admin = wordedSections(sidebarSections(navFor(ALL, false, false, false, false, false), false), ID, "/aidlc", false).find((s) => s.id === "access")!;
    expect(admin.items.map((n) => n.label)).toEqual(["Audit", "Orang dan akses"]);
  });
  it("elsewhere, or with no words (English), nothing changes; only nav labels are worded, never a page's own name", () => {
    expect(work("/settings", ID).label).toBe("Work");
    expect(work("/users/x", ID).label).toBe("Kerja");
    expect(work("/aidlc", null).items[0]!.label).toBe("Home");
    expect(wordedCrumbs([{ label: "Home", href: "/somewhere-else" }], ID, "/aidlc", false)).toEqual([{ label: "Home", href: "/somewhere-else" }]);
    expect(wordedSections([], ID, "/aidlc", false)).toEqual([]);
  });
  it("which pages are in the viewer's language: /aidlc always; /users and /audit and below in this product only (decision 6)", () => {
    expect(["/aidlc", "/aidlc/x", "/users", "/users/x/edit", "/audit/activity", "/audit/auth"].map((p) => inProductLanguage(p, false))).toEqual([true, true, true, true, true, true]);
    expect(["/aidlc", "/users", "/users/x", "/audit/activity"].map((p) => inProductLanguage(p, true))).toEqual([true, false, false, false]);
    expect(["/me/security", "/login", "/settings", "/usersx", "/auditing"].map((p) => inProductLanguage(p, false))).toEqual([false, false, false, false, false]);
  });
  it("a page header's scope reads in the AI-DLC language on those pages only; elsewhere it stays English", () => {
    const words = { ...ID, "Organization-wide": "Seluruh organisasi" };
    expect(wordedScope("Organization-wide", words, "/aidlc/admin/policy", false)).toBe("Seluruh organisasi");
    expect(wordedScope("Organization-wide", words, "/users", false)).toBe("Seluruh organisasi");
    expect(wordedScope("Organization-wide", words, "/users/x", false)).toBe("Seluruh organisasi");
    expect(wordedScope("Organization-wide", words, "/users/x", true)).toBe("Organization-wide");
    expect(wordedScope("Organization-wide", words, "/settings", false)).toBe("Organization-wide");
    expect(wordedScope("Organization-wide", null, "/aidlc/admin/policy", false)).toBe("Organization-wide");
    expect(wordedScope(null, words, "/aidlc", false)).toBeNull();
  });
});
