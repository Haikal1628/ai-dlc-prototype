"use client";

import { useId, useState } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import type { Page } from "@starterkit/shared/contracts/common";
import type { NotificationDto, NotificationPreferencesDto, NotificationSummaryDto } from "@starterkit/shared/contracts/notifications";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { CountBadge, EmptyState, ErrorState, Notice, Switch } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AlertsIcon, CheckIcon, ChevronRightIcon, FilterIcon } from "@starterkit/ui/ui/icons";
import { PopoverContent } from "@starterkit/ui/ui/popover";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@starterkit/ui/ui/tabs";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { notificationInbox } from "@/lib/shared/queries";

import { NotificationList } from "./notification-list";

/**
 * The open inbox, loaded with the bell's first hover, focus or press (AGENTS §9: only for a closed popover). It renders the
 * popover's own content, so the popover appears complete, with its focus and its motion, once this is here.
 */
export function NotificationPanel({ open, onClose, enabled, summary, preferences, refresh }: {
  open: boolean; onClose: () => void; enabled: boolean; summary: UseQueryResult<NotificationSummaryDto>;
  preferences: UseQueryResult<NotificationPreferencesDto>; refresh: () => Promise<void>;
}) {
  const router = useRouter();
  const [state, setState] = useState<"all" | "unread" | "archived">("all");
  const [page, setPage] = useState(1);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsId = useId();
  const [busy, setBusy] = useState<string | null>(null);
  const read = notificationInbox(state, page);
  const inbox = useQuery({ queryKey: read.key, queryFn: () => api<Page<NotificationDto>>(read.url), enabled: enabled && open,
    refetchOnWindowFocus: true });
  const loading = useDelayedFlag(open && enabled && inbox.isPending);
  const unread = summary.isError ? undefined : summary.data?.unread;
  async function act(key: string, change: () => Promise<unknown>, after?: () => void) {
    if (busy) return;
    setBusy(key);
    try { await change(); await refresh(); after?.(); }
    catch (e) { toast.error(errorText(e)); await refresh(); }
    finally { setBusy(null); }
  }
  const update = (item: NotificationDto, action: "read" | "unread" | "archive" | "restore", after?: () => void) => act(`${item.id}:${after ? "open" : action}`,
    () => api(`/api/notifications/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify({ action, version: item.version }) }), after);
  return <PopoverContent aria-label="Notifications" className="flex w-112 flex-col overflow-hidden p-0">
    <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-4 pb-2">
      <h2 className="text-title-3">Notifications</h2>
      <Button variant="secondary" size="sm" pending={busy === "all"} disabled={!unread || (!!busy && busy !== "all") || !summary.data}
        title={!unread ? "No unread notifications" : undefined}
        onClick={() => void act("all", () => api("/api/notifications/read-all", { method: "POST", body: JSON.stringify({ snapshot: summary.data!.snapshot }) }))}>
        <Icon icon={CheckIcon} className="size-3.5" />Mark all read
      </Button>
    </div>
    <Tabs value={state} onValueChange={value => { setState(value as typeof state); setPage(1); }} className="min-h-0 gap-0">
      <div className="shrink-0 px-4"><TabsList aria-label="Notification filter" variant="line">
        <TabsTrigger value="all">All</TabsTrigger>
        <TabsTrigger value="unread">Unread{!!unread && <CountBadge>{summary.data?.capped ? "99+" : unread}</CountBadge>}</TabsTrigger>
        <TabsTrigger value="archived">Archived</TabsTrigger>
      </TabsList></div>
      <TabsContent value={state} className="scroll-quiet min-h-0 max-h-96 overflow-y-auto" aria-busy={loading || undefined}>
        {!enabled ? <div className="p-4"><Notice>Change your password to open your notifications.</Notice></div>
          : inbox.isError || summary.isError ? <ErrorState title="Couldn't load notifications" cause="Try again to get your latest updates." onRetry={() => void refresh()} />
          : !inbox.data ? <div className="min-h-24 p-4">{loading && <div role="status" aria-label="Loading notifications" className="grid gap-5">
            {[0, 1, 2].map(row => <div key={row} className="flex gap-3"><Skeleton className="size-8 shrink-0 rounded-full" /><div className="grid flex-1 gap-2"><Skeleton className="h-3 w-3/4" /><Skeleton className="h-3 w-full" /><Skeleton className="h-2 w-1/2" /></div></div>)}
          </div>}</div>
          : <>
            {inbox.data.items.length === 0 && <EmptyState icon={AlertsIcon} title={state === "unread" ? "You're all caught up" : state === "archived" ? "No archived notifications" : "No notifications yet"}
              description={state === "archived" ? "Notifications you archive will appear here." : "New updates will appear here."} />}
            <NotificationList items={inbox.data.items} busy={busy} now={inbox.dataUpdatedAt}
              onUpdate={(item, action) => void update(item, action)}
              onOpen={item => { if (item.href) void update(item, "read", () => { onClose(); router.push(item.href!); }); else if (!item.readAt) void update(item, "read"); }} />
          </>}
      </TabsContent>
    </Tabs>
    {inbox.data && (page > 1 || inbox.data.total > page * inbox.data.pageSize) && <div className="flex items-center justify-between border-t border-line px-4 py-2">
      <Button variant="ghost" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-caption text-fg-3">Page {page}</span>
      <Button variant="ghost" size="sm" disabled={inbox.data.total <= page * inbox.data.pageSize} onClick={() => setPage(page + 1)}>Next</Button>
    </div>}
    <div className="shrink-0 border-t border-line bg-tray/40 p-2">
      <Button variant="ghost" size="sm" aria-expanded={settingsOpen} aria-controls={settingsId} className="w-full justify-start gap-2 text-fg-2"
        onClick={() => setSettingsOpen(!settingsOpen)}>
        <Icon icon={FilterIcon} className="size-4" />Notification settings
        <Icon icon={ChevronRightIcon} className={settingsOpen ? "ml-auto size-4 rotate-90" : "ml-auto size-4"} />
      </Button>
      <div id={settingsId} hidden={!settingsOpen}>
        <div className="flex items-center justify-between gap-3 px-2 pt-3 pb-2">
          <span className="text-body-sm text-fg-2">Animate unread bell</span>
          <Switch aria-label="Animate unread bell" checked={preferences.data?.animateBell !== false} disabled={!preferences.data || (!!busy && busy !== "motion")} aria-busy={busy === "motion" || undefined} readOnly={busy === "motion"}
            onChange={() => void act("motion", () => api("/api/notifications/preferences", { method: "PUT", body: JSON.stringify({ ...preferences.data, animateBell: !preferences.data?.animateBell }) }))} />
        </div>
      </div>
    </div>
  </PopoverContent>;
}
