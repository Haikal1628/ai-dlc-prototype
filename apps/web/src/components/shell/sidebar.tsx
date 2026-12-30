"use client";

import { useReportNavigation, useReportSpaceId } from "./use-report-navigation";
import { Kbd } from "@starterkit/ui/ds/kbd";
import { Brand } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { ScrollArea } from "@starterkit/ui/ui/scroll-area";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type MouseEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import type { Page } from "@starterkit/shared/contracts/common";
import { api } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { usePrefs } from "@/lib/client/prefs-context";
import { activeChild, listedChildren, NAV, navFor, sidebarCurrent, sidebarSections, spaceEntry, wordedSections } from "@/lib/shared/nav";
import { useNavWords } from "./nav-words";
import { viewHref } from "@/lib/shared/prefs";
import { navPath } from "@/lib/shared/back-list";
import { HELP_PANEL_ID, HELP_STATE, HELP_TOGGLE, type HelpState } from "@/lib/shared/help-event";
import { spaceOptions } from "@/lib/shared/queries";
import { goKeys } from "@/lib/shared/shortcuts";
import { markNavigation } from "./arrival-focus";
import { NavGlyph } from "./nav-icon";
import { AccountMenu } from "./account-menu";
import { LangSwitch } from "./lang-switch";
import { RailTooltip, SidebarRailMenu } from "./sidebar-rail-menu";

/**
 * Help v2: the Help item opens the panel once the panel is on the page (it marks `data-help-ready` on <html>); before
 * that, or with a modifier for a new tab, the link opens /aidlc/help. The panel says whether it is open (aria-expanded).
 */
function openPanel(e: MouseEvent<HTMLAnchorElement>) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || !("helpReady" in document.documentElement.dataset)) return;
  e.preventDefault();
  window.dispatchEvent(new Event(HELP_TOGGLE));
}
function useHelpOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setOpen((e as CustomEvent<HelpState>).detail.open);
    window.addEventListener(HELP_STATE, on);
    return () => window.removeEventListener(HELP_STATE, on);
  }, []);
  return open;
}

/** The caller's spaces (the switcher's list, prefetched by the (main) layout; useSpaces reads the same key). */
function useSpaceList() {
  const { key, url } = spaceOptions();
  return useQuery({ queryKey: key, queryFn: () => api<Page<{ id: string }>>(url) }).data;
}

/**
 * True once the caller's spaces are known to be none. Unknown (loading, failed) counts as having one, so the nav never
 * drops a group on a hiccup.
 */
export function useNoSpace(): boolean {
  return useSpaceList()?.total === 0;
}

/**
 * Where a navigation link goes: `viewHref` (the view last left there), and for a space entry (/spaces) straight to the
 * space page its entry would redirect to (`spaceEntry`, from the same list), so a click never stops on the redirect's
 * empty page. The entry itself while the list is unknown.
 */
export function useNavHref(): (href: string) => string {
  const { prefs } = usePrefs();
  const spaces = useSpaceList()?.items;
  const reports = useReportSpaceId();
  const mappings = useReportSpaceId("mapping.view");
  const current = /^\/spaces\/([^/]+)/.exec(usePathname())?.[1] ?? null;
  return useCallback((href) => {
    if (href === "/mappings") return viewHref(mappings ? `/spaces/${encodeURIComponent(mappings)}/mappings` : href, prefs);
    if (href === "/reports") return viewHref(reports ? `/spaces/${encodeURIComponent(reports)}/reports` : href, prefs);
    const page = NAV.find((n) => n.href === href)?.space;
    return viewHref((page && spaces && spaceEntry(page, spaces, prefs.space, current && decodeURIComponent(current))) || href, prefs);
  }, [prefs, spaces, current, reports, mappings]);
}

/**
 * Sidebar. 248 px from 1280 px (`xl`), collapsible to the 64 px icon rail (preference per viewer, kept in a cookie);
 * 768–1279 px it is always the rail, so the page never scrolls sideways; below 768 px it is not shown and the same
 * sections open from the top bar's menu button (MobileNav, a drawer). Sections come from
 * `navFor(perms, useNoSpace(), showcase)`: a link the viewer cannot open is not shown, nor a space's pages while they are in no
 * space. An item's `children` (views of its page, or pages
 * below it such as /ds/forms) open under it, on a guide line, while its page or one below it is open in the expanded
 * sidebar (≥ 1280 px); in the rail the item is a menu button listing them (SidebarRailMenu). Account controls live in the sidebar footer. The logo nodes come
 * from the server (AppShell), so the wordmark's path data stays out of the client bundle; `space` (the space switcher)
 * sits under them. Its links mark the route change they start (`markNavigation`, from Link `onNavigate`), so arrival
 * focus moves only off the link that asked.
 */
/**
 * Sidebar v4 (PRD 0.83, the product frame): `floating` draws it as a card on the grey ground, its group headings in small
 * spaced capitals and the current item as a card with a thin line; `top` (the project picker and search) takes the
 * logo's place and `extra` (NOW, the kill switch row, PROJECTS) follows the menu groups.
 */
export function Sidebar({ mark, wordmark, space, navBadges, role, floating, top, extra }: { mark: ReactNode; wordmark: ReactNode; space?: ReactNode; navBadges?: Partial<Record<string, ReactNode>>; role?: ReactNode; floating?: boolean; top?: ReactNode; extra?: ReactNode }) {
  const path = usePathname();
  const sp = useSearchParams();
  // A detail page opened from a list marks that list (design, 18 Dec 2026), the same one its back link names.
  const marked = navPath(path, sp.get("from"));
  const { perms, showcase, starter } = useAuth();
  const { prefs } = usePrefs();
  const navHref = useNavHref();
  const reports = useReportNavigation();
  const mappings = useReportNavigation("mapping.view");
  const sections = wordedSections(sidebarSections(navFor(perms, useNoSpace(), showcase, reports, mappings, starter), starter), useNavWords(), path, starter);
  // Sidebar v4 floats with no top bar, so no toggle: it is always expanded (the rail stays below 1280 px).
  const collapsed = !floating && prefs.sidebar === "collapsed";
  // Labels keep `hidden` in the rail (never animated out); on expand they fade in as the width opens.
  const label = (cls: string) => (collapsed ? "hidden" : cn(cls, "animate-reveal-in"));
  // The rail (below 1280 px, or collapsed): every control is a centred 36 px square; expanded, a full-width row.
  const square = collapsed ? "mx-auto size-9" : "max-xl:mx-auto max-xl:size-9";
  const helpOpen = useHelpOpen();
  const group = (s: (typeof sections)[number], si: number) => (
    <div key={s.id} role="group" aria-labelledby={s.label ? `nav-section-${s.id}` : undefined} aria-label={s.label ? undefined : "Main"} className={cn("grid gap-0.5", si > 0 && "mt-2")}>
      {/* The rail has no group labels: a hairline separates the groups instead. */}
      {si > 0 && <div aria-hidden="true" className={cn("mx-2 mb-2 border-t border-line", !collapsed && "xl:hidden")} />}
      {/* Hidden in the rail, still names the group (aria-labelledby reads hidden text). */}
      {s.label && <span key={`${s.id}-${collapsed}`} id={`nav-section-${s.id}`} className={cn("hidden px-3.5 pt-3 pb-1.5 text-caption text-fg-3", floating && "font-medium tracking-wide uppercase", label("xl:block"))}>{s.label}</span>}
      {s.items.map((n) => {
        // An item that opens a panel (Help v2) is never current: the panel is not a page.
        const active = !n.opens && sidebarCurrent(marked, n);
        const child = active ? activeChild(n, marked, sp) : null;
        const badge = navBadges?.[n.href];
        return (
          <div key={n.href} data-current={active && !(child && !collapsed) ? "" : undefined} className="group/nav relative grid gap-0.5">
          {n.children?.length ? <SidebarRailMenu item={n} active={active} child={child} collapsed={collapsed} /> : null}
          {(!n.children?.length || !collapsed) && (
            <RailTooltip label={<>{n.label}{n.shortcut && <Kbd keys={goKeys(n.shortcut)} />}</>} className={cn(!collapsed && "xl:hidden")}>
              {/* aria-label: the text label is hidden in the rail; the link keeps its name. */}
              {/* With a child view open (expanded sidebar), the child carries the highlight and the item just reads fg. */}
              <Link href={navHref(n.href)} onNavigate={() => markNavigation(navHref(n.href))} aria-label={n.label} aria-current={active && !(child && !collapsed) ? "page" : undefined}
                {...(n.opens ? { "aria-expanded": helpOpen, "aria-controls": HELP_PANEL_ID, onClick: openPanel } : null)}
                className={cn("relative flex h-9 items-center justify-center gap-3 rounded-lg px-2.5 text-body font-medium text-fg-2 transition-colors duration-(--dur-fast)",
                  square, !collapsed && "xl:h-10.5 xl:justify-start xl:px-3.5",
                  !!n.children?.length && "hidden xl:flex",
                  active ? (floating ? "bg-card text-fg shadow-xs ring-1 ring-line" : "bg-action text-action-fg") : "hover:bg-tray hover:text-fg",
                  active && child && !collapsed && "xl:bg-transparent xl:text-fg")}>
                <NavGlyph icon={n.icon} duo={floating} className="size-5 shrink-0" />
                <span key={`label-${collapsed}`} className={cn("hidden min-w-0 flex-1 truncate", label("xl:inline"))}>{n.label}</span>
              </Link>
            </RailTooltip>
          )}
          {/* A count beside the item (PRD 12.4: decisions waiting on Home), after the link so the link keeps its
              name; the badge brings its own words for screen readers. Rail: on the square's corner. */}
          {/* The rail shows the number alone (its word is `nav-badge-word`). */}
          {badge && <span data-slot="nav-badge" className={cn("pointer-events-none absolute top-0 right-0 [&_.nav-badge-word]:hidden", !collapsed && "xl:top-1/2 xl:right-3.5 xl:-translate-y-1/2 xl:[&_.nav-badge-word]:inline")}>{badge}</span>}
          {listedChildren(n, active).length > 0 && !collapsed && (
            <div className="nav-tree ml-4.5 hidden gap-0.5 pl-3 xl:grid">
              {listedChildren(n, active).map((c) => (
                <Link key={c.href} href={c.href} onNavigate={() => markNavigation(c.href)} aria-current={c === child ? "page" : undefined}
                  className={cn("relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-body-sm font-medium text-fg-2 transition-colors duration-(--dur-fast)",
                    c === child ? "bg-action text-action-fg" : "hover:bg-tray hover:text-fg")}>
                  <span aria-hidden="true" className="nav-tree-branch" /><NavGlyph icon={c.icon} className="size-4 shrink-0" /><span className="min-w-0 truncate">{c.label}</span>
                </Link>
              ))}
            </div>
          )}
          </div>
        );
      })}
    </div>
  );
  return (
    <aside id="app-sidebar" data-print="hide" aria-label="Main navigation" className={cn("animate-shell-side motion-safe:transition-sidebar flex w-16 shrink-0 flex-col px-3 py-4 max-md:hidden", floating ? "h-full rounded-xl bg-sheet shadow-xs" : "sticky top-0 h-svh", !collapsed && "xl:w-62")}>
      {top ?? (
        <div className={cn("flex h-9 items-center justify-center px-1.5", !collapsed && "xl:justify-start")}>
          {/* Below 1280 px the sidebar is always the rail, so the expanded slot keeps the mark until xl. */}
          <Brand collapsed={collapsed} mark={mark}
            wordmark={<><span className="contents xl:hidden">{mark}</span><span className="hidden xl:contents">{wordmark}</span></>} />
        </div>
      )}
      {space && <div className="mt-3">{space}</div>}
      <nav data-slot="sidebar-nav" aria-label="Menu" className="mt-5 flex min-h-0 flex-1 flex-col">
        {/* WORK never scrolls away (PRD 1.15): only what is below it does. */}
        {floating && sections[0] && <div className="shrink-0">{group(sections[0], 0)}</div>}
        <ScrollArea className="-mx-1 px-1" thumbClassName="-right-2">
        {(floating ? sections.slice(1) : sections).map((s, i) => group(s, floating ? i + 1 : i))}
        {extra}
        </ScrollArea>
      </nav>
      <div className="grid gap-2 border-t border-line pt-3">
        {/* The AI-DLC language, above the account row (PRD 1.11 §12.1); hidden in the rail, where the account menu has it. */}
        <div className={cn("hidden", !collapsed && "xl:block")}><LangSwitch collapsed={collapsed} /></div>
        <AccountMenu compact={collapsed} roleLabel={role} />
      </div>
    </aside>
  );
}
