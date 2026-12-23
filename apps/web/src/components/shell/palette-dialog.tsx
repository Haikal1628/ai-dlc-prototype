"use client";

import { useReportNavigation } from "./use-report-navigation";
import { activeElement, focusBack, Kbd, returnTarget } from "@starterkit/ui/ds";
import { Command, CommandCount, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@starterkit/ui/ui/command";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, ShortcutsIcon } from "@starterkit/ui/ui/icons";
import { Dialog, DialogContent, DialogTitle } from "@starterkit/ui/ui/dialog";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { isActive, wordedSections } from "@/lib/shared/nav";
import { useNavWords, useSearchWords } from "./nav-words";
import { AidlcSearchGroups } from "./aidlc-search";
import { useAuth } from "@/lib/client/auth-context";
import { actionsFor, navFor } from "@/lib/shared/nav";
import { leaveHeld } from "@/lib/client/use-leave-guard";
import { goKeys } from "@/lib/shared/shortcuts";
import { markNavigation } from "./arrival-focus";
import { openShortcuts } from "./command-palette";
import { NavGlyph } from "./nav-icon";
import { useNavHref } from "./sidebar";

const PLACEHOLDER = "Search pages";
const SEARCH_BUTTON = '[data-shell-header] button[aria-label="Go to a page or task"]';

/**
 * The ⌘K dialog (cmdk). Loaded on first open by CommandPalette, so cmdk is not in any route's first load. On a phone it
 * hangs from the top edge (`phone="top"`), its results at most half the screen, so the keyboard doesn't cover them.
 * Focus: closed without going anywhere (Esc, ⌘K, a click outside), it returns to what had it when the palette opened
 * (Radix would look for a DialogTrigger, which the palette has none of, and leave it on the body), else, when that is
 * gone or hidden (a sidebar link after the window narrowed), to the top bar's search button or the page heading
 * (focusBack); after a page on another path is chosen it is left to ArrivalFocus, which puts it on the new page's
 * heading. A choice on the current path (the page itself, another view of it) changes no route, so it returns focus
 * like Esc; a choice a dirty form holds hands its return target to the Leave question, decided when Stay closes it.
 * Actions (`actionsFor`, declared on their NAV item) only navigate: their page's own guard decides.
 */
export function PaletteDialog({ open, onOpenChange, noSpace }: { open: boolean; onOpenChange: (o: boolean) => void; noSpace: boolean }) {
  const router = useRouter();
  const path = usePathname();
  // On /aidlc the palette also finds requests, projects and people (Q8, decision 28), in the viewer's language (Q18b).
  const aidlc = isActive(path, "/aidlc");
  const words = useSearchWords();
  const navWords = useNavWords();
  const placeholder = aidlc ? words.placeholder : PLACEHOLDER;
  const [text, setText] = useState("");
  const [selected, setSelected] = useState("");
  const { perms, showcase, starter } = useAuth();
  const reports = useReportNavigation();
  const mappings = useReportNavigation("mapping.view");
  const navHref = useNavHref();
  const actions = actionsFor(perms, noSpace, showcase, starter);
  const opener = useRef<HTMLElement | null>(null);
  const leaving = useRef(false);
  const go = (href: string) => {
    const to = navHref(href);
    leaving.current = new URL(to, location.href).pathname !== location.pathname;
    onOpenChange(false);
    // Stay's target is decided when Stay closes the question (the opener may be hidden by then, as Esc's is).
    const from = opener.current;
    if (!leaveHeld(to, () => returnTarget(from, document, { fallbacks: [SEARCH_BUTTON] }))) { markNavigation(to); router.push(to); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent phone="top" showCloseButton={false} className="top-24 translate-y-0 p-0 md:max-w-xl"
        onOpenAutoFocus={() => { opener.current = activeElement(); leaving.current = false; setText(""); }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // Not when the focus is already elsewhere: the shortcut list opened from the palette holds it.
          if (!leaving.current && document.activeElement === document.body) focusBack(opener.current, document, { fallbacks: [SEARCH_BUTTON] });
        }}>
        <DialogTitle className="sr-only">Go to a page or task</DialogTitle>
        <Command label="Command palette" value={selected} onValueChange={setSelected}>
          <CommandInput placeholder={placeholder} aria-label={placeholder} value={text} onValueChange={setText} />
          <CommandCount />
          <CommandList className="max-md:max-h-[50dvh]">
            {!aidlc && <CommandEmpty>No pages or actions match.</CommandEmpty>}
            {aidlc && <AidlcSearchGroups text={text} go={go} select={setSelected} />}
            <CommandGroup heading={aidlc ? words.pages : "Pages"}>
              {/* A submenu's pages follow their item ("Design system / Forms"); a child on the item's own path is the item. Both match the item's `keywords`. */}
              {wordedSections(navFor(perms, noSpace, showcase, reports, mappings, starter), navWords, path, starter).flatMap((s) => s.items).flatMap((n) => [n, ...(n.children ?? []).filter((c) => c.href !== n.href)
                .map((c) => ({ href: c.href, label: `${n.label} / ${c.label}`, keywords: n.keywords, icon: n.icon, shortcut: "" }))]).map((n) => (
                <CommandItem key={n.href} value={`${n.label} ${n.href}`} keywords={n.keywords && [...n.keywords]} onSelect={() => go(n.href)}>
                  <NavGlyph icon={n.icon} />{n.label}{n.shortcut && <span className="ml-auto"><Kbd keys={goKeys(n.shortcut)} /></span>}
                </CommandItem>
              ))}
            </CommandGroup>
            {actions.length > 0 && (
              <CommandGroup heading="Actions">
                {actions.map((a) => (
                  <CommandItem key={a.href} value={`${a.label} ${a.href}`} onSelect={() => go(a.href)}>
                    <Icon icon={AddIcon} />{a.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            <CommandGroup heading={aidlc ? words.help : "Help"}>
              <CommandItem value={aidlc ? words.shortcuts : "Keyboard shortcuts"} onSelect={() => { onOpenChange(false); openShortcuts(); }}>
                <Icon icon={ShortcutsIcon} />{aidlc ? words.shortcuts : "Keyboard shortcuts"}<span className="ml-auto"><Kbd keys={["?"]} /></span>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
