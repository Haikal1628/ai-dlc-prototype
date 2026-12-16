"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Avatar, Brand } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { Drawer, DrawerClose, DrawerContent, DrawerTrigger } from "@starterkit/ui/ui/drawer";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@starterkit/ui/ui/dropdown-menu";
import { Icon, type IconData } from "@starterkit/ui/ui/icon";
import {
  AddIcon, AlertsIcon, ChevronsUpDownIcon, CloseIcon, FileIcon, WaitIcon, MenuIcon, OverviewIcon, ResetIcon, SidebarCollapseIcon, SidebarExpandIcon, AiRequestsIcon, ErrorIcon,
  ThemeDarkIcon, ThemeLightIcon,
} from "@starterkit/ui/ui/icons";
import { ScrollArea } from "@starterkit/ui/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@starterkit/ui/ui/tooltip";
import { CrumbList } from "@/components/shell/crumb-list";
import { RailTooltip } from "@/components/shell/sidebar-rail-menu";
import { PATHS, PEOPLE, PERSONS, active, find, href, mine, ref, setViewer, sorted, waiting, waitingCount, type World } from "./model";
import { useAidlc, useHydrated } from "./store";
import { Note } from "./ui";

/**
 * The starter kit's app frame, rebuilt for the prototype (the kit's own Sidebar, TopBar and AccountMenu read the
 * signed-in user, permissions and the API; this one has none). Same classes, sizes and parts as
 * components/shell/{app-shell,sidebar,top-bar,mobile-nav,account-menu}.tsx: the sidebar on --bg, 248 px from 1280 px
 * and collapsible to the 64 px rail (always the rail 768–1279), the content in one sheet with the 56 px top bar,
 * below 768 px a drawer from the top bar's menu button. Only the destinations are the prototype's.
 */

interface Item { href: string; label: string; icon: IconData; badge?: string | null; match?: (path: string) => boolean }
interface Section { id: string; label: string; items: Item[] }

/** The fixed destinations, then the requests still moving (newest first, at most six), each with what waits on it. */
function sections(w: World): Section[] {
  const n = waitingCount(w);
  const live = sorted(w).filter(active).slice(0, 6);
  const main: Section = { id: "main", label: "AI-DLC", items: [
    { href: PATHS.new, label: "Request baru", icon: AddIcon },
    { href: PATHS.overview, label: "Overview", icon: OverviewIcon },
    { href: PATHS.inbox, label: "Inbox", icon: AlertsIcon, badge: n ? String(n) : null },
    { href: PATHS.list, label: "Requests", icon: FileIcon, match: (p) => p === PATHS.list },
  ] };
  if (!live.length) return [main];
  return [main, { id: "live", label: "Sedang berjalan", items: live.map((r) => ({
    href: href.request(r.id), label: `${ref(r)} · ${r.title}`, icon: r.stage === "rejected" ? ErrorIcon : waiting(r) ? WaitIcon : AiRequestsIcon,
    badge: r.stage === "rejected" ? "ditolak" : mine(w, r) ? "menunggu" : null,
    match: (p) => p === href.request(r.id) || p.startsWith(`${href.request(r.id)}/`),
  })) }];
}

/** Breadcrumb from the path: Requests / #id title / the gate or release page. */
function crumbs(path: string, w: World): { label: string; href?: string }[] {
  if (path === PATHS.overview) return [{ label: "Overview" }];
  if (path === PATHS.inbox) return [{ label: "Inbox" }];
  if (path === PATHS.list) return [{ label: "Requests" }];
  if (path === PATHS.new) return [{ label: "Requests", href: PATHS.list }, { label: "Request baru" }];
  const m = path.match(/^\/aidlc\/requests\/(\d+)(?:\/(g1|g2))?$/);
  if (!m) return [];
  const id = Number(m[1]), r = find(w, id), name = r ? `${ref(r)} · ${r.title}` : `#${id}`;
  const page = { g1: "Setujui spec + rencana", g2: "Setujui PR" }[m[2] as "g1"];
  return page ? [{ label: "Requests", href: PATHS.list }, { label: name, href: href.request(id) }, { label: page }] : [{ label: "Requests", href: PATHS.list }, { label: name }];
}

/** WF = the AI-DLC tool's own functional requirements. */
function foot(path: string): [string, string] | null {
  if (path === PATHS.overview) return ["WF-03 · WF-05 · klarifikasi di-batch, pengaju tidak menyetujui sendiri", "Manusia hanya muncul untuk menjawab pertanyaan dan memutuskan di gate. PoC berakhir di PR terverifikasi."];
  if (path === PATHS.new) return ["WF-01 · WF-02 · request jadi issue, dibaca sebagai input tidak tepercaya", "Draft hanya di browser ini sampai dikirim."];
  if (path === PATHS.inbox) return ["WF-03 · WF-05 · satu inbox untuk semua gate", "Pertanyaan yang tidak wajib memakai default aman."];
  if (/\/g1$/.test(path)) return ["WF-04 · WF-06 · gate terkunci pada hash, hanya manusia yang menyetujui", "Perubahan material pada spec membatalkan approval."];
  if (/\/g2$/.test(path)) return ["WF-06 · WF-08 · manusia bukan pengaju memutuskan PR", "Approval terikat commit persisnya. Merge dilakukan manual di GitHub."];
  if (/^\/aidlc\/requests\/\d+$/.test(path)) return ["WF-07 · WF-08 · satu penulis kode di sandbox tanpa secret production", "Kegagalan verifikasi memicu rework otomatis dengan effort lebih tinggi, maks 2×."];
  return null;
}

// The sidebar's collapsed state, kept in this browser like the kit's own (which keeps it in the prefs cookie).
const SIDE_KEY = "aidlc-sidebar";
const sideListeners = new Set<() => void>();
const readSide = () => { try { return window.localStorage.getItem(SIDE_KEY) === "collapsed"; } catch { return false; } };
function writeSide(collapsed: boolean) {
  try { window.localStorage.setItem(SIDE_KEY, collapsed ? "collapsed" : "expanded"); } catch { /* storage off: this visit only */ }
  sideListeners.forEach((l) => l());
}
const subscribeSide = (l: () => void) => { sideListeners.add(l); return () => { sideListeners.delete(l); }; };
const useCollapsed = () => useSyncExternalStore(subscribeSide, readSide, () => false);

/**
 * What waits on an item: the Inbox count beside its label; a gate waiting for the developer (amber) or refused (red) as
 * a dot, so the label is never cut. In the rail every badge is a dot on the icon. The link's name carries the word.
 */
function Badge({ text, compact }: { text: string; compact?: boolean }) {
  const tone = text === "ditolak" ? "bg-dlc-bad" : "bg-dlc-gate";
  if (compact) return <span aria-hidden="true" className={cn("absolute top-1 right-1 size-2 rounded-full", tone)} />;
  if (/^\d+$/.test(text)) return <span aria-hidden="true" className="ml-auto rounded-full bg-dlc-gate-soft px-1.5 text-caption font-medium text-dlc-gate-note">{text}</span>;
  return <span aria-hidden="true" className={cn("ml-auto size-2 shrink-0 rounded-full", tone)} />;
}

function Sidebar({ mark, wordmark }: { mark: ReactNode; wordmark: ReactNode }) {
  const path = usePathname();
  const { w, ready } = useAidlc();
  const collapsed = useCollapsed();
  const SECTIONS = sections(ready ? w : { reqs: [], next: 0, draft: null, viewer: "Dimas" });
  // Labels keep `hidden` in the rail (never animated out); on expand they fade in as the width opens.
  const label = (cls: string) => (collapsed ? "hidden" : cn(cls, "animate-reveal-in"));
  const square = collapsed ? "mx-auto size-9" : "max-xl:mx-auto max-xl:size-9";
  return (
    <aside id="app-sidebar" aria-label="Main navigation" className={cn("animate-shell-side motion-safe:transition-sidebar sticky top-0 flex h-svh w-16 shrink-0 flex-col px-3 py-4 max-md:hidden", !collapsed && "xl:w-62")}>
      <div className={cn("flex h-9 items-center justify-center px-1.5", !collapsed && "xl:justify-start")}>
        <Brand collapsed={collapsed} mark={mark} wordmark={<><span className="contents xl:hidden">{mark}</span><span className="hidden xl:contents">{wordmark}</span></>} />
      </div>
      <div aria-hidden="true" className="mx-1.5 mt-3 border-t border-line" />
      <nav aria-label="Menu" className="mt-1 flex min-h-0 flex-1 flex-col">
        <ScrollArea className="-mx-1 px-1" thumbClassName="-right-2">
          {SECTIONS.map((sec, si) => (
            <div key={sec.id} role="group" aria-labelledby={`nav-section-${sec.id}`} className={cn("grid gap-0.5", si > 0 && "mt-2")}>
              {si > 0 && <div aria-hidden="true" className={cn("mx-2 mb-2 border-t border-line", !collapsed && "xl:hidden")} />}
              <span key={`${sec.id}-${collapsed}`} id={`nav-section-${sec.id}`} className={cn("eyebrow hidden px-2.5 py-1 text-fg-3", label("xl:block"))}>{sec.label}</span>
              {sec.items.map((n) => {
                const on = n.match ? n.match(path) : path === n.href;
                const badge = n.badge ?? null;
                return (
                  <RailTooltip key={n.href} label={n.label} className={cn(!collapsed && "xl:hidden")}>
                    <Link href={n.href} aria-label={badge ? `${n.label}, ${badge}` : n.label} aria-current={on ? "page" : undefined}
                      className={cn("relative flex h-9 items-center justify-center gap-2.5 rounded-md border px-2.5 text-body text-fg-2 transition-colors duration-(--dur-fast)",
                        square, !collapsed && "xl:h-8 xl:justify-start xl:text-body-sm",
                        on ? "border-line bg-raised text-fg" : "border-transparent hover:bg-tray hover:text-fg")}>
                      <Icon icon={n.icon} className="size-4 shrink-0" />
                      <span key={`label-${collapsed}`} className={cn("hidden min-w-0 flex-1 truncate", label("xl:inline"))}>{n.label}</span>
                      {badge && <span className={collapsed ? "contents" : "contents xl:hidden"}><Badge text={badge} compact /></span>}
                      {badge && !collapsed && <span className="hidden xl:contents"><Badge text={badge} /></span>}
                    </Link>
                  </RailTooltip>
                );
              })}
            </div>
          ))}
        </ScrollArea>
      </nav>
      <div className="grid gap-2 border-t border-line pt-3">
        <AccountMenu compact={collapsed} />
      </div>
    </aside>
  );
}

/** The kit's account menu, holding what the prototype has: the theme and the demo reset (asked twice). */
function AccountMenu({ compact, drawer }: { compact?: boolean; drawer?: boolean }) {
  const { w, ready, reset, save } = useAidlc();
  const me = ready ? w.viewer : "Dimas";
  const { resolvedTheme, setTheme } = useTheme();
  const dark = useHydrated() && resolvedTheme === "dark";
  const [open, setOpen] = useState(false);
  const [tip, setTip] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const trigger = (
    <DropdownMenuTrigger asChild>
      <button type="button" aria-label={`${me}, account menu`}
        className={cn("flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-md px-1.5 text-left outline-none hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary data-[state=open]:bg-tray", drawer ? "justify-start" : !compact && "xl:justify-start")}>
        <Avatar name={me} seed={me.toLowerCase()} size={32} />
        <span className={cn("hidden min-w-0 flex-1 leading-tight", drawer ? "grid" : !compact && "xl:grid")}>
          <span className="truncate text-body-sm font-medium text-fg">{me}</span>
          <span className="truncate text-caption text-fg-3">{PEOPLE[me]} · pengaju atau approver</span>
        </span>
        <Icon icon={ChevronsUpDownIcon} className={cn("hidden size-4 shrink-0 text-fg-3", drawer ? "block" : !compact && "xl:block")} />
      </button>
    </DropdownMenuTrigger>
  );
  return (
    <DropdownMenu open={open} onOpenChange={(o) => { setOpen(o); setTip(false); if (!o) setConfirm(false); }}>
      {drawer ? trigger : (
        <Tooltip open={tip && !open} onOpenChange={setTip}>
          <TooltipTrigger asChild><div className="grid">{trigger}</div></TooltipTrigger>
          <TooltipContent side="right" className={cn(!compact && "xl:hidden")}>{me}</TooltipContent>
        </Tooltip>
      )}
      <DropdownMenuContent align="start" side="top" className="w-64">
        <DropdownMenuLabel className="grid leading-tight">
          <span className="text-body-sm font-medium text-fg">{me} · {PEOPLE[me]}</span>
          <span className="text-caption font-normal text-fg-3">Data simulasi · tanpa login</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-caption font-normal text-fg-3">Lihat sebagai</DropdownMenuLabel>
        {PERSONS.map((p) => (
          <DropdownMenuItem key={p} disabled={p === me} onSelect={() => save(setViewer(w, p))}>
            <Avatar name={p} seed={p.toLowerCase()} size={24} />{p} · {PEOPLE[p]}{p === me ? " (sekarang)" : ""}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setTheme(dark ? "light" : "dark")}>
          <Icon icon={dark ? ThemeLightIcon : ThemeDarkIcon} className="size-4" />{dark ? "Ganti ke terang" : "Ganti ke gelap"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {confirm ? (
          <>
            <DropdownMenuLabel className="text-caption font-normal text-fg-3">Semua request di browser ini dihapus.</DropdownMenuLabel>
            <DropdownMenuItem className="text-down-ink" onSelect={() => { setConfirm(false); reset(); }}><Icon icon={ResetIcon} className="size-4" />Ya, hapus semua request</DropdownMenuItem>
            <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setConfirm(false); }}>Batal</DropdownMenuItem>
          </>
        ) : (
          <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setConfirm(true); }}><Icon icon={ResetIcon} className="size-4" />Hapus semua request</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const ICON_BUTTON = "inline-grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-fg-2 hover:bg-tray hover:text-fg";

function MobileNav({ wordmark }: { wordmark: ReactNode }) {
  const path = usePathname();
  const { w, ready } = useAidlc();
  const SECTIONS = sections(ready ? w : { reqs: [], next: 0, draft: null, viewer: "Dimas" });
  return (
    <Drawer closeOn={path}>
      <DrawerTrigger asChild>
        <button type="button" aria-label="Open navigation" className={cn(ICON_BUTTON, "-ml-1 md:pointer-fine:hidden xl:hidden")}>
          <Icon icon={MenuIcon} className="size-5" />
        </button>
      </DrawerTrigger>
      <DrawerContent title="Navigation">
        <div className="flex h-14 shrink-0 items-center justify-between pr-3 pl-4">
          {wordmark}
          <DrawerClose asChild>
            <button type="button" aria-label="Close navigation" className={ICON_BUTTON}><Icon icon={CloseIcon} className="size-4" /></button>
          </DrawerClose>
        </div>
        <nav aria-label="Menu" className="scroll-quiet flex-1 overflow-y-auto px-3 pb-4">
          {SECTIONS.map((sec, si) => (
            <div key={sec.id} role="group" aria-labelledby={`drawer-section-${sec.id}`} className={cn("grid gap-0.5", si > 0 && "mt-4")}>
              <span id={`drawer-section-${sec.id}`} className="eyebrow px-2.5 pt-2 pb-2 text-fg-3">{sec.label}</span>
              {sec.items.map((n) => {
                const on = n.match ? n.match(path) : path === n.href;
                const badge = n.badge ?? null;
                return (
                  <DrawerClose key={n.href} asChild>
                    <Link href={n.href} aria-label={badge ? `${n.label}, ${badge}` : n.label} aria-current={on ? "page" : undefined}
                      className={cn("relative flex h-11 items-center gap-3 rounded-md border px-2.5 text-body text-fg-2",
                        on ? "border-line bg-raised text-fg" : "border-transparent hover:bg-tray hover:text-fg")}>
                      <Icon icon={n.icon} className="size-4 shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{n.label}</span>
                      {badge && <Badge text={badge} />}
                    </Link>
                  </DrawerClose>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="border-t border-line p-3 pb-safe"><AccountMenu drawer /></div>
      </DrawerContent>
    </Drawer>
  );
}

function TopBar({ mark, wordmark }: { mark: ReactNode; wordmark: ReactNode }) {
  const path = usePathname();
  const collapsed = useCollapsed();
  const { w } = useAidlc();
  const sidebarLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";
  const items = crumbs(path, w);
  return (
    <div data-shell-header className="xl:relative flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-line px-6 max-md:sticky max-md:top-0 max-md:z-30 max-md:gap-x-2 max-md:gap-y-0 max-md:min-h-(--topbar-h) max-md:bg-sheet max-md:px-3 max-md:pt-safe">
      <MobileNav wordmark={wordmark} />
      <span className="contents md:hidden">{mark}</span>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button type="button" variant="secondary" size="icon" className="absolute top-1/2 left-0 z-10 hidden -translate-x-1/2 -translate-y-1/2 xl:inline-flex"
            aria-label={sidebarLabel} aria-expanded={!collapsed} aria-controls="app-sidebar" onClick={() => writeSide(!collapsed)}>
            <Icon icon={collapsed ? SidebarExpandIcon : SidebarCollapseIcon} className="size-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{sidebarLabel}</TooltipContent>
      </Tooltip>
      {items.length === 0 ? <div className="flex-1" /> : (
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1 max-md:min-h-14 max-md:content-center">
          <CrumbList items={items} sub={items.length > 1} navHref={(h) => h} />
        </nav>
      )}
      <span className="inline-flex h-8 shrink-0 items-center rounded-md border border-line bg-card px-2.5 text-body-sm text-fg-2 max-md:hidden">Mobile Platform · data simulasi</span>
    </div>
  );
}

export function AidlcShell({ children, mark, wordmark }: { children: ReactNode; mark: ReactNode; wordmark: ReactNode }) {
  const pathname = usePathname();
  const { ready, flash } = useAidlc();
  const ft = foot(pathname);
  return (
    <div lang="id" className="app-shell flex min-h-svh bg-bg px-safe">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:shadow-overlay">Skip to content</a>
      <Sidebar mark={mark} wordmark={wordmark} />
      <div className="animate-shell-sheet my-2 mr-2 ml-2 flex min-h-sheet min-w-0 flex-1 flex-col rounded-xl bg-sheet ring-1 ring-line max-md:m-0 max-md:min-h-svh max-md:rounded-none max-md:ring-0">
        <TopBar mark={mark} wordmark={wordmark} />
        <main id="content" aria-busy={!ready} className={cn("flex min-w-0 flex-1 flex-col px-section pt-section pb-zone max-md:px-gutter max-md:pt-gutter", !ready && "invisible")}>
          <div className="grid w-full min-w-0 gap-section">
            {flash && flash.path === pathname && (
              <div className="animate-in fade-in duration-(--dur-enter)" role="status">
                {flash.bad ? <Note tone="bad">{flash.text}</Note> : <Note tone="done">{flash.text}</Note>}
              </div>
            )}
            {children}
            {ft && (
              <footer className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5 border-t border-line pt-3.5 text-body-sm text-fg-3">
                <b className="font-semibold text-fg-2">{ft[0]}</b><span>{ft[1]}</span>
              </footer>
            )}
            <p className="text-center text-caption text-fg-3">
              <b className="font-semibold text-fg-2">Data simulasi</b> · request tersimpan di browser ini; agent, repo, dan CI disimulasikan, tidak ada yang benar-benar dijalankan
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
