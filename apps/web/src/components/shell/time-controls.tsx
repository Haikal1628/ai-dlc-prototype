"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { notifyManager, useIsFetching, useQueryClient } from "@tanstack/react-query";
import { DateRangeControl, RefreshControl } from "@starterkit/ui/ds";
import { timeWordsOf, useKitT } from "@starterkit/ui/ds/kit-words";
import { useScreenT } from "../screen-words";
import { TIME_WORDS } from "@/lib/shared/words/shell-words";
import { moveTimeRange } from "@starterkit/ui/lib/time-range";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ChevronLeftIcon, ChevronRightIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { patchTimeSearch, refreshInterval, refreshScope, timeRange, timeWindowDays } from "@/lib/shared/time-controls";

export function TimeControls({ placement = "header" }: { placement?: "header" | "list" }) {
  const path = usePathname(), sp = useSearchParams(), client = useQueryClient();
  const scope = refreshScope(path), days = timeWindowDays(path), scoped = days !== null;
  const k = useKitT(), t = useScreenT(TIME_WORDS);
  const range = timeRange(sp, days ?? 7, undefined, timeWordsOf(k));
  const interval = refreshInterval(sp.get("refresh"));
  // a page reads one module or several: every query whose key starts with one of them
  const ofScope = (q: { queryKey: readonly unknown[] }) => !!scope?.includes(q.queryKey[0] as string);
  // The shell can hydrate before the page's queries subscribe. An early refresh must not silently do nothing.
  // The cache reports a query added while its component renders: batched, the note arrives after that render.
  const active = useSyncExternalStore(useCallback(notify => client.getQueryCache().subscribe(notifyManager.batchCalls(notify)), [client]),
    () => client.getQueryCache().findAll({ predicate: ofScope, type: "active" }).length > 0, () => false);
  const fetching = useIsFetching({ predicate: ofScope }) > 0;
  const [hidden, setHidden] = useState(false), [offline, setOffline] = useState(false);
  useEffect(() => {
    const sync = () => { setHidden(document.hidden); setOffline(!navigator.onLine); };
    sync(); document.addEventListener("visibilitychange", sync); window.addEventListener("online", sync); window.addEventListener("offline", sync);
    return () => { document.removeEventListener("visibilitychange", sync); window.removeEventListener("online", sync); window.removeEventListener("offline", sync); };
  }, []);
  const paused = !scope ? t("time.pausedForm") : !active ? t("time.notReady") : offline ? t("time.pausedOffline") : hidden ? t("time.pausedHidden") : undefined;
  useEffect(() => {
    if (placement === "list" || !scope || !interval || paused) return;
    const timer = window.setInterval(() => {
      if (document.hidden || !navigator.onLine || document.querySelector('[role="dialog"], [data-state="open"][role="menu"]') || client.isFetching({ predicate: ofScope })) return;
      void client.refetchQueries({ predicate: ofScope, type: "active" });
    }, interval * 1000);
    return () => window.clearInterval(timer);
  }, [scope, interval, paused, client, placement]); // eslint-disable-line react-hooks/exhaustive-deps -- ofScope follows scope
  function update(patch: Record<string, string>, replace = false) {
    const next = patchTimeSearch(new URLSearchParams(sp.toString()), patch);
    window.history[replace ? "replaceState" : "pushState"](null, "", `${path}${next.size ? `?${next}` : ""}`);
  }
  async function refresh() {
    if (!scope || fetching || paused) return;
    try { await client.refetchQueries({ predicate: ofScope, type: "active" }, { throwOnError: true }); toast(t("time.refreshed")); }
    catch { toast.error(t("time.refreshFailed"), { description: t("time.refreshFailedText") }); }
  }
  function apply(value: { start: string; end: string }) { update({ ...value, range: "", from: "", to: "" }); }
  function move(direction: -1 | 1) { const next = moveTimeRange(range.selection, direction, Date.now()); if (next) apply(next); }
  const refreshProps = { interval, onInterval: (value: number) => update({ refresh: value ? String(value) : "" }, true), onRefresh: () => void refresh(), busy: fetching, paused };
  if (!scope || (placement === "list" && (path === "/" || path === "/me/sessions"))) return null;
  // On the phone the interval button is 44 px: "Off" and "10s" fit, "Paused" stuck out of it, so there it is the arrow alone.
  return <div className={placement === "list" ? "flex min-w-0 items-center gap-2 md:hidden [&_[data-slot=refresh-control]>button]:w-11 [&_[data-slot=refresh-control]>button]:justify-center [&_[data-slot=refresh-paused]]:hidden" : "flex h-8 w-full min-w-0 items-center justify-end gap-2"} aria-label={t("time.controls")}>
    {scoped && <>
      <Button variant="secondary" size="icon" aria-label={t("time.previous")} className="max-md:hidden" onClick={() => move(-1)}><Icon icon={ChevronLeftIcon} /></Button>
      <DateRangeControl label={range.label} value={range.selection} onChange={apply} refresh={refreshProps} />
      <Button variant="secondary" size="icon" aria-label={t("time.next")} className="max-md:hidden" onClick={() => move(1)}><Icon icon={ChevronRightIcon} /></Button>
    </>}
    {!scoped && <RefreshControl {...refreshProps} />}
  </div>;
}
