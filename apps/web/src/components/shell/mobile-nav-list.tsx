"use client";

import { cn } from "@starterkit/ui/lib/cn";
import { DrawerClose } from "@starterkit/ui/ui/drawer";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/client/auth-context";
import { activeChild, listedChildren, navFor, sidebarCurrent } from "@/lib/shared/nav";
import { markNavigation } from "./arrival-focus";
import { NavGlyph } from "./nav-icon";
import { useNavHref, useNoSpace } from "./sidebar";
import { useReportNavigation } from "./use-report-navigation";

/** The phone drawer's sections and items: loaded with the drawer (mobile-nav.tsx), never in a route's first load. */
export function MobileNavList() {
  const path = usePathname();
  const sp = useSearchParams();
  const { perms, showcase, starter } = useAuth();
  const reports = useReportNavigation();
  const mappings = useReportNavigation("mapping.view");
  const navHref = useNavHref();
  const noSpace = useNoSpace();
  return (
    <nav data-slot="sidebar-nav" aria-label="Menu" className="scroll-quiet flex-1 overflow-y-auto px-3 pb-4">
      {navFor(perms, noSpace, showcase, reports, mappings, starter).map((s, si) => (
        <div key={s.id} role="group" aria-labelledby={`drawer-section-${s.id}`} className={cn("grid gap-0.5", si > 0 && "mt-4")}>
          <span id={`drawer-section-${s.id}`} className="eyebrow px-2.5 pt-2 pb-2 text-fg-3">{s.label}</span>
          {s.items.map((n) => {
            const active = sidebarCurrent(path, n);
            const child = active ? activeChild(n, path, sp) : null;
            return (
              <div key={n.href} className="grid gap-0.5">
              <DrawerClose asChild>
                <Link href={navHref(n.href)} onNavigate={() => markNavigation(navHref(n.href))} aria-current={active && !child ? "page" : undefined}
                  className={cn("relative flex h-11 items-center gap-3 rounded-md border px-2.5 text-body text-fg-2",
                    active && !child ? "border-line bg-raised text-fg" : active ? "border-transparent text-fg" : "border-transparent hover:bg-tray hover:text-fg")}>
                  <NavGlyph icon={n.icon} className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{n.label}</span>
                </Link>
              </DrawerClose>
              {listedChildren(n, active).length > 0 && (
                <div className="nav-tree ml-4.5 grid gap-0.5 pl-3">
                  {listedChildren(n, active).map((c) => (
                    <DrawerClose key={c.href} asChild>
                      <Link href={c.href} onNavigate={() => markNavigation(c.href)} aria-current={c === child ? "page" : undefined}
                        className={cn("relative flex h-11 items-center gap-3 rounded-md border px-2.5 text-body text-fg-2",
                          c === child ? "border-line bg-raised text-fg" : "border-transparent hover:bg-tray hover:text-fg")}>
                        <span aria-hidden="true" className="nav-tree-branch" /><NavGlyph icon={c.icon} className="size-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{c.label}</span>
                      </Link>
                    </DrawerClose>
                  ))}
                </div>
              )}
              </div>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
