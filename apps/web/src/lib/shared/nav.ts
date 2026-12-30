import type { PermissionName } from "@starterkit/shared/permissions";

/**
 * The AI-DLC admin pages (Q9 on, PRD "Area admin") open for the app's Admins: the global role Admin or Superadmin
 * (`isAppAdmin`), a role, not a permission. The nav reads it as this one extra name in the viewer's set (AuthProvider adds
 * it, the page guard checks the roles for it), so every list below keeps one way of asking "may they open it".
 */
export const APP_ADMIN_PAGE = "appAdmin" as const;
export type NavPerm = PermissionName | typeof APP_ADMIN_PAGE;
import { canonicalSelection } from "@starterkit/shared/filter-selection";

export type NavIcon = "insights" | "home" | "decisions" | "requests" | "plans" | "security" | "help" | "dashboard" | "users" | "roles" | "permissions" | "activity" | "signin" | "ds" | "profile" | "projects" | "members" | "integrations" | "approvals" | "workflows" | "reports" | "mappings" | "settings";
export type NavGroup = "aidlc" | "ask" | "main" | "space" | "access" | "configuration" | "audit" | "personal";
/**
 * `shortcut` is "" for an item without one; `perm` null = every signed-in user. `children`, listed under the item in
 * the sidebar while its section is open: views of its own page (same path, a filter in the query) or pages below it
 * (a sub-route: another path), which share the item's permission (`pagePerm`) and breadcrumb. Children that are all
 * views of the item's own page, at an address of their own, are listed at all times (`listedChildren`: Approvals' Waiting for me).
 * `space`: a page every space has, at /spaces/<id>/<space>; `href` is its entry, which opens the current space's
 * (app/(main)/spaces/page.tsx), and the item is active on that page and below it.
 * `actions`: tasks the page search offers under "Actions", each only a link to a page below the item ("Create user" →
 * /users/new), shown by that page's own permission (`pagePerm`, `actionsFor`); its route still guards it.
 * `keywords`: other words the page search finds the item by (a former label).
 * `showcase`: the design-system catalog, shown only while the deployment exposes it (config DESIGN_SYSTEM_PAGES; its
 * pages answer 404 otherwise, `catalogHidden` in page-guard.ts).
 * `starter`: a module of the starter kit this product does not use, shown only while the deployment turns them on (config
 * STARTER_MODULES; its pages answer 404 otherwise, `starterHidden` in page-guard.ts). Users, Roles and Activity log stay:
 * AI-DLC members are picked from the users they create.
 */
export type NavItem = {
  href: string; label: string; keywords?: readonly string[]; icon: NavIcon; shortcut: string; group: NavGroup; perm: NavPerm | null; children?: readonly NavChild[];
  /** Opens a panel instead of a page once the panel is there (Help v2); the href stays the fallback page. Never current. */
  opens?: "help";
  space?: SpacePage; actions?: readonly NavAction[]; showcase?: true; starter?: true;
  /**
   * Only while the deployment hides the starter modules (this product): the page search lists it, the sidebar never does
   * (the Admin group's menus are fixed, `adminMenus`). Its page and permission stay in both modes (`pagePerm`).
   */
  product?: true;
  /** A tab of another item's page (`href`): the breadcrumb names that page, then the tab (`label`). */
  tabOf?: { href: string; label: string };
  /** Other pages that belong to this item (a tab of it with its own address): active, crumb and permission as its own. */
  also?: readonly string[];
  /**
   * Pages where only the sidebar shows this item as current: another item owns them (crumb, permission), but a viewer who
   * sees this item and not that one reaches them from here (Audit's App activity tab, Q11).
   */
  litOn?: readonly string[];
};
/** A palette action: a verb + object label and the page it opens (architecture.test.ts: a real page guarded by pagePerm). */
export type NavAction = { href: string; label: string };
/** The pages every space has (/spaces/<id>/<page>). */
export const SPACE_PAGES = ["members", "reports", "mappings"] as const;
export type SpacePage = (typeof SPACE_PAGES)[number];
export type NavChild = { href: string; label: string; icon?: NavIcon };
export type NavSection = { id: NavGroup; label: string; items: NavItem[] };

export const NAV: readonly NavItem[] = [
  // AI-DLC (PRD 12.4 and 1.53, mockup tiga-menu): Work holds Home, Decisions, Projects and Help; Ask AI what a person asks
  // the AI for: a product's plan, one change, or a security check. A run (/aidlc/requests/…) is Requests'.
  { href: "/aidlc", label: "Home", icon: "home", shortcut: "G H", group: "aidlc", perm: null },
  { href: "/aidlc/decisions", label: "Decisions", icon: "decisions", shortcut: "G C", group: "aidlc", perm: null },
  { href: "/aidlc/projects", label: "Projects", icon: "projects", shortcut: "G J", group: "aidlc", perm: null },
  { href: "/aidlc/help", label: "Help", icon: "help", shortcut: "G L", group: "aidlc", perm: null, opens: "help" },
  { href: "/aidlc/plans", label: "Planning", keywords: ["Plans", "PRD"], icon: "plans", shortcut: "G G", group: "ask", perm: null },
  { href: "/aidlc/requests", label: "Requests", icon: "requests", shortcut: "G Q", group: "ask", perm: null },
  { href: "/aidlc/security", label: "Security", keywords: ["CVE", "Scan", "Secrets"], icon: "security", shortcut: "G Y", group: "ask", perm: null },
  { href: "/", label: "Dashboard", icon: "dashboard", shortcut: "G D", group: "main", perm: null, starter: true },
  { href: "/projects", label: "Projects", icon: "projects", shortcut: "", group: "main", perm: "project.view", starter: true, actions: [{ href: "/projects/new", label: "Create project" }] },
  { href: "/approvals", label: "Approvals", icon: "approvals", shortcut: "G V", group: "main", perm: null, starter: true, children: [
    { href: "/approvals?mine=1", label: "Waiting for me" }, { href: "/approvals", label: "All requests" },
  ] },
  { href: "/spaces", label: "Members", icon: "members", shortcut: "G E", group: "space", perm: null, space: "members", starter: true },
  { href: "/reports", label: "Reports", icon: "reports", shortcut: "", group: "space", perm: null, space: "reports", starter: true },
  { href: "/mappings", label: "API mappings", icon: "mappings", shortcut: "", group: "space", perm: null, space: "mappings", starter: true },
  // The AI-DLC admin pages (Q9, PRD "Area admin", decision 33 mockup): Insights for now; each menu appears with its page.
  { href: "/aidlc/admin/metrics", label: "Insights", keywords: ["Results", "Metrics", "Spending", "Costs"], icon: "insights", shortcut: "G I", group: "access", perm: APP_ADMIN_PAGE, also: ["/aidlc/admin/costs"] },
  // Audit (Q11): Run decisions, for the app's Admins. Its App activity tab is the activity log, which keeps its own page
  // and permission (audit.view).
  { href: "/aidlc/admin/audit", label: "Audit", keywords: ["Run decisions", "Who decided"], icon: "activity", shortcut: "G T", group: "access", perm: APP_ADMIN_PAGE, litOn: ["/audit/activity"] },
  // Settings (Q12): the kill switch card over Ground rules, AI helpers and the kill switch's history, for the app's Admins.
  { href: "/aidlc/admin/policy", label: "Settings", keywords: ["Ground rules", "AI helpers", "Kill switch history"], icon: "settings", shortcut: "G N", group: "access", perm: APP_ADMIN_PAGE, also: ["/aidlc/admin/agents", "/aidlc/admin/kill-history"] },
  { href: "/users", label: "Users", icon: "users", shortcut: "G U", group: "access", perm: "user.view", actions: [{ href: "/users/new", label: "Create user" }] },
  // People and access / Roles (F-B3): a tab of People and access for the app's Admins, so this product only; the page
  // search finds it under that name, apart from the starter kit's Roles.
  { href: "/aidlc/admin/roles", label: "People and access / Roles", keywords: ["Who can do what"], icon: "roles", shortcut: "", group: "access", perm: APP_ADMIN_PAGE, product: true, tabOf: { href: "/users", label: "Roles" } },
  { href: "/roles", label: "Roles", icon: "roles", shortcut: "G R", group: "access", perm: "role.view" },
  { href: "/permissions", label: "Permissions", icon: "permissions", shortcut: "G P", group: "access", perm: "permission.view", starter: true },
  { href: "/workflows", label: "Workflows", icon: "workflows", shortcut: "G W", group: "configuration", perm: "workflow.view", starter: true, children: [
    { href: "/workflows", label: "Workflows" }, { href: "/workflows/rules", label: "Approval rules" },
  ] },
  // Named "Open API" until W2-2 (G O kept, D8: existing shortcuts stay); the page search still finds it by that name.
  { href: "/integrations", label: "Integrations", keywords: ["Open API"], icon: "integrations", shortcut: "G O", group: "configuration", perm: "integration.view", starter: true, children: [
    { href: "/integrations", label: "Connectors" }, { href: "/integrations/calls", label: "Call log" },
  ] },
  { href: "/audit/activity", label: "Activity log", icon: "activity", shortcut: "G A", group: "audit", perm: "audit.view" },
  { href: "/audit/auth", label: "Sign-in log", icon: "signin", shortcut: "G S", group: "audit", perm: "audit.view" },
  { href: "/ds", label: "Design system", icon: "ds", shortcut: "", group: "personal", perm: null, showcase: true, starter: true, children: [
    { href: "/ds", label: "Overview" }, { href: "/ds/foundations", label: "Foundations" }, { href: "/ds/components", label: "Components" },
    { href: "/ds/forms", label: "Forms" }, { href: "/ds/feedback", label: "Feedback" }, { href: "/ds/data", label: "Data display" },
    { href: "/ds/visuals", label: "Illustrations" }, { href: "/ds/motion", label: "Motion" },
  ] },
  { href: "/me", label: "Profile", icon: "profile", shortcut: "G M", group: "personal", perm: null },
];

/** Every group's heading, in sidebar order; a Record, so a NavGroup without a heading fails typecheck instead of hiding its items. */
const GROUPS: Record<NavGroup, string> = { aidlc: "AI-DLC", ask: "Ask AI", main: "Main", space: "Space", access: "Access", configuration: "Configuration", audit: "Audit", personal: "Personal" };

/**
 * Sidebar sections for these permissions: items the user cannot open are left out, then empty groups. `noSpace` (the
 * caller is in no space) drops every page of a space, which all need one, unless they hold space.manage: /spaces is
 * where they create one. `showcase` false (the deployment hides the catalog) drops the catalog item. `starter` false (the
 * deployment hides the starter modules) drops them, and Users, Roles and Activity log, all that is left of Access and
 * Audit, share one "Admin" heading.
 */
export function navFor(perms: ReadonlySet<NavPerm>, noSpace: boolean, showcase: boolean, reports = false, mappings = false, starter = true): NavSection[] {
  const dropSpace = noSpace && !perms.has("space.manage");
  const groupOf = (n: NavItem): NavGroup => (!starter && n.group === "audit" ? "access" : n.group);
  return (Object.keys(GROUPS) as NavGroup[])
    .map((id) => ({
      id, label: !starter && id === "access" ? "Admin" : GROUPS[id],
      items: NAV.filter((n) => groupOf(n) === id && (n.space !== "reports" || reports) && (n.space !== "mappings" || mappings) && !(dropSpace && n.space) && !(n.showcase && !showcase) && !(n.starter && !starter) && !(n.product && starter) && (n.perm === null || perms.has(n.perm)))
        .map((n) => (starter ? n : adminNamed(n, perms))),
    }))
    .filter((s) => s.items.length > 0);
}

/**
 * The sidebar's sections. While the deployment hides the starter modules (this product, PRD 12.4, mockup bar-atas) the
 * AI-DLC items are the "Work" group (Sidebar v4, PRD 0.83) and Profile leaves the sidebar: it is in the name card's menu, and the page search
 * still finds it. Otherwise the sections as they are.
 */
export function sidebarSections(sections: NavSection[], starter: boolean): NavSection[] {
  if (starter) return sections;
  // Sidebar v4 (PRD 0.83): the AI-DLC items are the WORK group. The Admin group (Q9, PRD "Area admin") holds four menus
  // only, Insights, Audit, People and access, Settings, each once a real page is behind it: Roles is a tab of People
  // and access (Q13), so it leaves the sidebar here and the page search still finds it.
  return sections.filter((s) => s.id !== "personal").map((s) => (s.id === "aidlc" ? { ...s, label: "Work" } : s.id === "access" ? {
    ...s, items: adminMenus(s.items),
  } : s)).filter((s) => s.items.length > 0);
}

/**
 * The Admin group's menus in the mockup's order (area-admin); until Q13 People and access opens the users list. Audit is
 * the app Admins' Run decisions page (Q11); someone who may read the activity log but is no app Admin keeps that log as
 * their Audit, so the menu never shows twice.
 */
const ADMIN_MENUS: readonly string[] = ["/aidlc/admin/metrics", "/aidlc/admin/audit", "/audit/activity", "/users", "/aidlc/admin/policy"];
const adminMenus = (items: NavItem[]): NavItem[] => {
  const shown = items.filter((n) => ADMIN_MENUS.includes(n.href));
  const audit = shown.some((n) => n.href === "/aidlc/admin/audit");
  return shown.filter((n) => !(audit && n.href === "/audit/activity")).sort((a, b) => ADMIN_MENUS.indexOf(a.href) - ADMIN_MENUS.indexOf(b.href));
};
/** The names those pages go by while the starter modules are hidden: in the sidebar, the page search and the breadcrumb. */
const ADMIN_LABEL: Readonly<Record<string, string>> = { "/audit/activity": "Audit", "/users": "People and access" };
/**
 * The pages a menu keeps current here though it doesn't own them: App activity's Sign-ins segment (/audit/auth, Q38),
 * and People and access's Roles tab (F-B3); neither has a menu of its own.
 */
const ADMIN_LIT: Readonly<Record<string, readonly string[]>> = { "/aidlc/admin/audit": ["/audit/auth"], "/audit/activity": ["/audit/auth"], "/users": ["/aidlc/admin/roles"] };
/** The two logs App activity shows as one Audit page (Q38). */
const APP_ACTIVITY = new Set(["/audit/activity", "/audit/auth"]);
/** An app Admin has Run decisions as Audit (Q11), so the activity log keeps its own name for them: one "Audit" in the page search. */
const adminNamed = (n: NavItem, perms: ReadonlySet<NavPerm>): NavItem => {
  const lit = ADMIN_LIT[n.href] ? { ...n, litOn: [...n.litOn ?? [], ...ADMIN_LIT[n.href]!] } : n;
  return ADMIN_LABEL[n.href] && !(n.href === "/audit/activity" && perms.has(APP_ADMIN_PAGE)) ? { ...lit, label: ADMIN_LABEL[n.href]! } : lit;
};

/**
 * The product's pages speak the viewer's AI-DLC language (decision 18): there the WORK, Ask AI and Admin groups' headings and
 * items, and the breadcrumb's nav crumbs, take `words` (English label → the viewer's word, from the AI-DLC catalog; null
 * in English). Elsewhere the app stays English. Only nav labels change, never a page's own name.
 */
const PRODUCT_GROUPS: ReadonlySet<NavGroup> = new Set(["aidlc", "ask", "access"]);
const AIDLC_HREFS = new Set(NAV.filter((n) => PRODUCT_GROUPS.has(n.group)).map((n) => n.href));
/**
 * Whether the page at `path` is in the viewer's language: /aidlc and below, and in this product (`starter` false: the
 * deployment hides the starter modules) also People and access and the activity and sign-in logs, /users and /audit
 * and every page below them (Alvien's decision 6). The starter kit's own screens stay English.
 */
export const inProductLanguage = (path: string, starter: boolean) =>
  isActive(path, "/aidlc") || (!starter && (isActive(path, "/users") || isActive(path, "/audit")));
/** What `<html lang>` says of the page at `path`, so a screen reader pronounces it right (WCAG 3.1.1). */
export const pageLang = (path: string, starter: boolean, lang: "en" | "id") => (inProductLanguage(path, starter) ? lang : "en");
/** A tab's crumb (People and access / Roles) has no link of its own, but is a nav word all the same. */
const TAB_LABELS = new Set(NAV.flatMap((n) => (n.tabOf ? [n.tabOf.label] : [])));
export function wordedSections(sections: NavSection[], words: Readonly<Record<string, string>> | null, path: string, starter: boolean): NavSection[] {
  if (!words || !inProductLanguage(path, starter)) return sections;
  return sections.map((s) => !PRODUCT_GROUPS.has(s.id) ? s : {
    ...s, label: words[s.label] ?? s.label, items: s.items.map((n) => ({ ...n, label: words[n.label] ?? n.label })),
  });
}
/** A page header's scope ("Organization-wide") in the viewer's AI-DLC language, on the pages `inProductLanguage` names. */
export function wordedScope(scope: string | null, words: Readonly<Record<string, string>> | null, path: string, starter: boolean): string | null {
  return scope && words && inProductLanguage(path, starter) ? words[scope] ?? scope : scope;
}
export function wordedCrumbs(list: Crumb[], words: Readonly<Record<string, string>> | null, path: string, starter: boolean): Crumb[] {
  if (!words || !inProductLanguage(path, starter)) return list;
  return list.map((c) => ((c.href ? AIDLC_HREFS.has(c.href) : TAB_LABELS.has(c.label)) && words[c.label] ? { ...c, label: words[c.label]! } : c));
}

/** The palette actions of the items the viewer sees (navFor), each only when its own page's permission is held. */
export function actionsFor(perms: ReadonlySet<NavPerm>, noSpace: boolean, showcase: boolean, starter = true): NavAction[] {
  return navFor(perms, noSpace, showcase, false, false, starter).flatMap((s) => s.items).flatMap((n) => n.actions ?? []).filter((a) => {
    const need = pagePerm(a.href);
    return need === null || perms.has(need);
  });
}

/** Whether the path is the catalog's page or below it (page-guard `catalogHidden` answers 404 there while the deployment hides it). */
export const isShowcasePath = (pathname: string) => NAV.some((n) => n.showcase && isActive(pathname, n.href));
/** Whether the path is a starter module's page or below it (page-guard `starterHidden` answers 404 there while the deployment hides them). */
export const isStarterPath = (pathname: string) => !!navItemOf(clean(pathname))?.starter;

/** `exact`: active only on its own path. "/" is always exact. */
export function isActive(pathname: string, href: string, exact = false): boolean {
  const p = pathname.split(/[?#]/)[0] ?? "/";
  return href === "/" || exact ? p === href : p === href || p.startsWith(`${href}/`);
}

/**
 * The space page a space entry (/spaces) opens: the space of the page being viewed, else the remembered one (prefs
 * `space`) while it is in the list, else the first (the list is name A–Z). Null: none. The entry page redirects by it
 * on the server, and the navigation links straight to it once the switcher's list is in, so a client navigation never
 * shows the redirect's empty page.
 */
export function spaceEntry(page: SpacePage, spaces: readonly { id: string }[], remembered: string | null, current: string | null = null): string | null {
  const id = (spaces.find((s) => s.id === current) ?? spaces.find((s) => s.id === remembered) ?? spaces[0])?.id;
  return id ? `/spaces/${encodeURIComponent(id)}/${page}` : null;
}

/** Whether the path is on nav item `n`'s page: its href or below; a space page only its own entry and /spaces/<id>/<space>[/…]. */
export function onItem(pathname: string, n: Pick<NavItem, "href" | "space" | "also">): boolean {
  // A deeper item's pages are its own (/aidlc/projects is Projects, not Home); so are another item's `also` pages.
  const own = (o: Pick<NavItem, "href" | "also">) => [o.href, ...(o.also ?? [])].some((h) => isActive(pathname, h));
  if (!n.space) return own(n) && !NAV.some((o) => o !== n && [o.href, ...(o.also ?? [])].some((h) => h.startsWith(`${n.href}/`) && isActive(pathname, h)));
  const p = clean(pathname);
  return p === n.href || new RegExp(`^/spaces/[^/]+/${n.space}(/|$)`).test(p);
}

export type Crumb = { label: string; href?: string; icon?: NavIcon };

/**
 * The child of `item` the URL shows, or null. A sub-route child (its path differs from the item's): on its path or
 * below it; sibling sub-routes are not nested in each other. A child on the item's own path, only on that exact path:
 * the one whose query matches on every key its siblings filter by (other parameters such as the sort aside; a child
 * without the key matches its absence).
 */
/**
 * The children the sidebar and the drawer list under item `n`: all of them while its page is open (`active`). Closed,
 * an item whose children are only views of its own page (Approvals: Waiting for me, All requests) still lists each view
 * with an address of its own, a destination of its own (D5: Waiting for me); a view at the item's own address (All
 * requests, /approvals) adds nothing beside the item's link, so it waits until the item is open. Any other item lists
 * none while closed. The rail lists children in the item's menu, all of them.
 */
export function listedChildren(n: NavItem, active: boolean): readonly NavChild[] {
  const children = n.children ?? [];
  if (active) return children;
  return children.every((c) => c.href.split("?")[0] === n.href) ? children.filter((c) => c.href !== n.href) : [];
}

export function activeChild(item: NavItem, pathname: string, sp: URLSearchParams): NavChild | null {
  const p = clean(pathname);
  const own = (c: NavChild) => c.href.split("?")[0] === item.href;
  if (p !== item.href) return item.children?.find((c) => !own(c) && isActive(p, c.href.split("?")[0]!)) ?? null;
  const views = item.children?.filter(own) ?? [];
  const q = (c: NavChild) => new URLSearchParams(c.href.split("?")[1] ?? "");
  const keys = [...new Set(views.flatMap((c) => [...q(c).keys()]))];
  return views.find((c) => keys.every((k) => JSON.stringify(canonicalSelection(q(c).getAll(k))) === JSON.stringify(canonicalSelection(sp.getAll(k))))) ?? null;
}

const clean = (pathname: string) => (pathname.split(/[?#]/)[0] ?? "/").replace(/\/+$/, "") || "/";
/** The nav page a path belongs to (longest href wins, so /audit/auth is not /audit). */
/** Current in the sidebar: its own pages, or a page it is lit on. */
export const sidebarCurrent = (pathname: string, n: NavItem): boolean => onItem(pathname, n) || !!n.litOn?.some((h) => isActive(pathname, h));

const navItemOf = (p: string) => [...NAV].sort((a, b) => b.href.length - a.href.length).find((n) => onItem(p, n));

/**
 * Top bar breadcrumb: the nav page the path belongs to, only when the viewer may open it (and not the catalog while
 * the deployment hides it, `showcase` false), so a page the role can't open ("Page not found") doesn't name itself in
 * the breadcrumb. A sub-page adds its own crumbs (PageHeader's trail).
 */
export function crumbs(pathname: string, perms: ReadonlySet<NavPerm>, showcase: boolean, starter = true): Crumb[] {
  if (clean(pathname) === "/spaces") return []; // the no-space screen: "Members" would name a page the caller can't open
  const top = navItemOf(clean(pathname));
  if (!top || (top.showcase && !showcase) || (top.starter && !starter) || (top.perm !== null && !perms.has(top.perm))) return [];
  // App activity (Q38): with the starter modules hidden both logs are one page, Audit, whoever opens it.
  const named = (n: NavItem) => (starter ? n.label : APP_ACTIVITY.has(n.href) ? "Audit" : adminNamed(n, perms).label);
  // A tab (Roles of People and access): its page, a link only for a viewer who may open it, then the tab.
  const page = top.tabOf && NAV.find((n) => n.href === top.tabOf!.href);
  if (top.tabOf && page) return [{ label: named(page), href: page.perm === null || perms.has(page.perm) ? page.href : undefined, icon: page.icon }, { label: top.tabOf.label }];
  return [{ label: named(top), href: top.href, icon: top.icon }];
}

/**
 * True on a page below its nav page (/users/<id>, /me/security): the nav crumb links back, the page's own trail
 * follows. A space's page (/spaces/<id>/members) is its nav page itself: the space is named in the switcher, not the
 * breadcrumb.
 */
export const isSubPage = (pathname: string) => {
  const p = clean(pathname);
  const top = navItemOf(p);
  return !!top && top.href !== p && !top.also?.includes(p) && !/^\/spaces\/[^/]+\/[^/]+$/.test(p);
};

/**
 * The permission a signed-in page needs, by path: its nav page's, with the finer rules of sub-pages (/users/new needs
 * user.create, /users/<id>/edit user.edit). The (main) layout answers a real 404 with it before streaming starts;
 * each page.tsx guards with the same (architecture.test.ts compares them), which covers client navigations.
 */
export function pagePerm(pathname: string): NavPerm | null {
  const p = clean(pathname);
  if (/^\/spaces\/[^/]+\/reports\/destinations$/.test(p)) return "integration.manage";
  if (/^\/spaces\/[^/]+\/mappings\/bindings$/.test(p)) return "integration.manage";
  if (p === "/users/new") return "user.create";
  if (/^\/users\/[^/]+\/edit$/.test(p)) return "user.edit";
  if (p === "/projects/new") return "project.create";
  if (/^\/projects\/[^/]+\/edit$/.test(p)) return "project.edit";
  return navItemOf(p)?.perm ?? null;
}
