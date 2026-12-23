"use client";

import { ChunkBoundary } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Kbd } from "@starterkit/ui/ds/kbd";
import { Drawer, DrawerClose, DrawerContent, DrawerTrigger } from "@starterkit/ui/ui/drawer";
import { Icon } from "@starterkit/ui/ui/icon";
import { CloseIcon, MenuIcon, SearchIcon } from "@starterkit/ui/ui/icons";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { type ReactNode, useRef } from "react";
import { AccountMenu } from "./account-menu";
import { openPalette } from "./command-palette";

// The list is only seen once the drawer opens: its own chunk, asked for on the first touch, hover or focus of the button.
const loadList = () => import("./mobile-nav-list").then((m) => m.MobileNavList);
const MobileNavList = dynamic(loadList, { ssr: false, loading: () => <div className="flex-1" /> });

const ICON_BUTTON = "inline-grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-fg-2 hover:bg-tray hover:text-fg";

/**
 * Phone navigation (below 768 px, and on a touch tablet up to 1279 px, where the rail's hover labels can't be read; from 1280 the full sidebar has them; the top bar's
 * menu button): the sidebar's sections in a drawer from the left
 * (packages/ui `Drawer`, a deferred chunk). Items are 44 px. It closes on any route change (`closeOn`), on a tap on an
 * item (also the current page), on Escape and on the scrim; focus then returns to the menu button. `space`: the full
 * space switcher, under the logo.
 */
export function MobileNav({ wordmark, space }: { wordmark: ReactNode; space?: ReactNode }) {
  const path = usePathname();
  const paletteNext = useRef(false);
  return (
    <Drawer closeOn={path}>
      <DrawerTrigger asChild>
        <button type="button" aria-label="Open navigation" onPointerEnter={() => void loadList().catch(() => {})} onFocus={() => void loadList().catch(() => {})} className={cn(ICON_BUTTON, "-ml-1 md:pointer-fine:hidden xl:hidden")}>
          <Icon icon={MenuIcon} className="size-5" />
        </button>
      </DrawerTrigger>
      <DrawerContent title="Navigation" onCloseAutoFocus={() => {
        // Let the drawer restore its trigger before opening another focus trap; Escape then returns there.
        if (paletteNext.current) { paletteNext.current = false; setTimeout(openPalette); }
      }}>
        <div className="flex h-14 shrink-0 items-center justify-between pr-3 pl-4">
          {wordmark}
          <DrawerClose asChild>
            <button type="button" aria-label="Close navigation" className={ICON_BUTTON}><Icon icon={CloseIcon} className="size-4" /></button>
          </DrawerClose>
        </div>
        {space && <div className="px-3 pb-3">{space}</div>}
        <div className="px-3 pb-2">
          <DrawerClose asChild>
            <button type="button" onClick={() => { paletteNext.current = true; }} aria-label="Go to a page or task" aria-keyshortcuts="Meta+K Control+K"
              className="flex h-11 w-full cursor-pointer items-center gap-2 rounded-md border border-line bg-card px-2.5 text-body-sm text-fg-2">
              <Icon icon={SearchIcon} className="size-4 shrink-0" /><span>Go to a page or task</span><span className="ml-auto"><Kbd keys={["⌘", "K"]} /></span>
            </button>
          </DrawerClose>
        </div>
        <ChunkBoundary><MobileNavList /></ChunkBoundary>
        <div className="border-t border-line p-3 pb-safe"><AccountMenu drawer /></div>
      </DrawerContent>
    </Drawer>
  );
}
