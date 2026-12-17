import type { ReactNode } from "react";
import { NewOrderMark, NewOrderWordmark } from "@/components/brand";
import { ArrivalFocus } from "./arrival-focus";
import { CommandPalette } from "./command-palette";
import { Sidebar } from "./sidebar";
import { TitleAsideProvider } from "./title-aside";
import { ListToolbarProvider, TopBar } from "./top-bar";

/**
 * App frame (decision 33): the sidebar and the top bar (56 px, 72 px from xl) sit on the sheet; the content sits on the
 * canvas, its top-left corner rounded (`--radius-canvas`); content padding 21 top / 21 sides / 34 bottom, filling the width
 * (no cap: with the sidebar collapsed or on a wide screen the content uses the room instead of leaving it empty).
 * Below 768 px (design-system §0): no sidebar (the top bar's menu opens it as a drawer), the sheet fills the window
 * edge to edge and the content padding is 16 px. Safe-area insets left and right (a phone on its side). The sidebar
 * and the nav read the viewer from `useAuth`. `space` / `drawerSpace`: the space switcher (a feature, so the layout
 * passes it in) under the logo in the sidebar and in the phone drawer.
 */
/**
 * The product's own frame (PRD 12.4, passed in by the layout while the starter modules are hidden): `bar` fills the top
 * bar in place of the breadcrumb, search and bell; `banner` sits under the bar across the sheet (the kill switch);
 * `navBadges` puts a count beside a sidebar item (by its href); `role` names the viewer's role on the name card;
 * `titleAside` sits beside every page title that names no status of its own (the mode, PRD 0.55).
 */
export type ShellSlots = { bar?: ReactNode; banner?: ReactNode; navBadges?: Partial<Record<string, ReactNode>>; role?: ReactNode; titleAside?: ReactNode };

export function AppShell({ children, space, drawerSpace, notifications, bar, banner, navBadges, role, titleAside }: { children: ReactNode; space?: ReactNode; drawerSpace?: ReactNode; notifications?: ReactNode } & ShellSlots) {
  return (
    <div className="app-shell flex min-h-svh bg-sheet px-safe">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:shadow-overlay">Skip to content</a>
      {/* Mark 28 px in the 64 px rail; wordmark 104 px in the 248 px sidebar header. */}
      <Sidebar space={space} navBadges={navBadges} role={role} mark={<NewOrderMark className="size-7" />} wordmark={<NewOrderWordmark className="w-28" />} />
      {/* decision 33: the sidebar and the top bar sit on the sheet; the content on the canvas, its top-left corner rounded */}
      <div data-lift-title={bar ? "" : undefined} className="flex min-h-svh min-w-0 flex-1 flex-col">
        <TopBar notifications={notifications} bar={bar} space={drawerSpace} mark={<NewOrderMark className="size-7" />} wordmark={<NewOrderWordmark className="w-28" />} />
        <div className="animate-shell-sheet flex min-w-0 flex-1 flex-col rounded-tl-canvas bg-canvas max-md:rounded-none print:rounded-none print:bg-sheet">
          {banner}
          <main id="content" className="flex min-w-0 flex-1 flex-col px-section pt-section pb-zone max-md:px-gutter max-md:pt-gutter print:p-0">
            <ListToolbarProvider><TitleAsideProvider value={titleAside}><div className="grid w-full min-w-0 gap-section">{children}</div></TitleAsideProvider></ListToolbarProvider>
          </main>
        </div>
      </div>
      <CommandPalette />
      <ArrivalFocus />
    </div>
  );
}
