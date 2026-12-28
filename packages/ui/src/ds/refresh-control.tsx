"use client";

import { Button } from "../ui/button";
import { Icon } from "../ui/icon";
import { RefreshIcon, ChevronDownIcon } from "../ui/icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "../ui/dropdown-menu";
import { useDelayedFlag } from "../motion";
import { useKitT } from "./kit-words";

export const REFRESH_INTERVALS = [0, 10, 30, 60, 300] as const;
export type RefreshInterval = number;

/** One shared split control. The caller owns scheduling, query scope and pause policy. */
export function RefreshControl({ interval, onInterval, onRefresh, busy, paused }: {
  interval: RefreshInterval; onInterval: (value: RefreshInterval) => void; onRefresh: () => void;
  busy: boolean; paused?: string;
}) {
  const shownBusy = useDelayedFlag(busy);
  const k = useKitT();
  return <div data-slot="refresh-control" className="flex h-8 shrink-0 items-center rounded-md border border-line bg-card" title={paused}>
    <Button variant="ghost" size="icon" aria-label={k("kit.refreshNow")} aria-busy={shownBusy || undefined} disabled={busy || !!paused} onClick={onRefresh} className="h-full rounded-r-none border-0">
      <Icon icon={RefreshIcon} className={shownBusy ? "motion-safe:animate-spin" : undefined} />
    </Button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button type="button" variant="ghost" aria-label={k("kit.autoRefreshInterval")} disabled={!!paused} className="h-full w-22 justify-between rounded-l-none border-0 border-l border-line text-body-sm">
        {paused ? <span data-slot="refresh-paused">{k("kit.paused")}</span> : interval === 0 ? k("kit.off") : interval < 60 ? `${interval}s` : `${interval / 60}m`}<Icon data-slot="disclosure-icon" icon={ChevronDownIcon} className="size-3" />
      </Button></DropdownMenuTrigger>
      <DropdownMenuContent lang={k.lang} aria-label={k("kit.autoRefreshInterval")} className="w-44">
        <DropdownMenuRadioGroup value={String(interval)} onValueChange={(value) => onInterval(Number(value) as RefreshInterval)}>
          {REFRESH_INTERVALS.map((n) => <DropdownMenuRadioItem key={n} value={String(n)}>{n === 0 ? k("kit.off") : n < 60 ? k("kit.everySeconds", { n }) : n === 60 ? k("kit.everyMinute") : k("kit.everyMinutes", { n: n / 60 })}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {paused && <span className="sr-only">{paused}</span>}
  </div>;
}
