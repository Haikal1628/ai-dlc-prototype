"use client";

import dynamic from "next/dynamic";
import { useState, type ComponentProps } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { NotificationPreferencesDto, NotificationSummaryDto } from "@starterkit/shared/contracts/notifications";
import { ChunkBoundary, CountBadge } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AlertsIcon } from "@starterkit/ui/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@starterkit/ui/ui/popover";
import { api } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { NOTIFICATIONS_KEY, NOTIFICATION_PREFERENCES, NOTIFICATION_SUMMARY } from "@/lib/shared/queries";

import type { NotificationPanel as Panel } from "./notification-panel";
import { useLiveNotifications } from "./use-live-notifications";

/** The inbox itself (tabs, list, settings) stays out of every page's first load; hover or focus on the bell fetches it. */
const loadPanel = () => import("./notification-panel");
const NotificationPanel = dynamic<ComponentProps<typeof Panel>>(() => import("./notification-panel").then((m) => m.NotificationPanel, missing), { ssr: false });
/** A panel that failed to load says so inside the popover, never in the top bar around the bell. */
function missing(error: unknown) {
  const Fail = () => { throw error; };
  return function NotificationPanelMissing() {
    return <PopoverContent aria-label="Notifications" className="w-112"><ChunkBoundary><Fail /></ChunkBoundary></PopoverContent>;
  };
}

/** Global recipient-owned inbox. Opening the panel never marks unread items as read. */
export function NotificationBell() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  // Kept once opened: the closing motion, and the chosen tab and page, live in the panel.
  const [used, setUsed] = useState(false);
  const enabled = !user.mustChangePassword;
  const preferences = useQuery({ queryKey: NOTIFICATION_PREFERENCES.key, queryFn: () => api<NotificationPreferencesDto>(NOTIFICATION_PREFERENCES.url), enabled });
  useLiveNotifications(enabled && preferences.data?.liveUpdates !== false);
  const summary = useQuery({ queryKey: NOTIFICATION_SUMMARY.key, queryFn: () => api<NotificationSummaryDto>(NOTIFICATION_SUMMARY.url), enabled,
    refetchOnWindowFocus: true });
  const unread = summary.isError ? undefined : summary.data?.unread;
  const ringing = !!unread && preferences.data?.animateBell !== false;
  const label = unread === undefined ? "Notifications" : `Notifications, ${summary.data?.capped ? "99+" : unread} unread`;
  async function refresh() { await qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }); }
  return <Popover open={open} onOpenChange={next => { setOpen(next); if (next) setUsed(true); }}>
    <PopoverTrigger asChild>
      <Button variant="secondary" size="icon" data-slot="notification-bell" aria-label={label} title={label} className="relative shrink-0"
        onPointerEnter={() => void loadPanel().catch(() => {})} onFocus={() => void loadPanel().catch(() => {})}>
        <Icon icon={AlertsIcon} className="size-4" data-notification-ringing={ringing ? "true" : undefined} />
        {!!unread && <span data-slot="notification-count" aria-hidden="true" className="absolute -top-1.5 -right-1.5"><CountBadge className="bg-down-ink text-card">{summary.data?.capped ? "99+" : unread}</CountBadge></span>}
        {summary.isError && <span className="absolute top-0 right-0 size-2 rounded-full bg-degraded-ink" aria-hidden="true" />}
      </Button>
    </PopoverTrigger>
    {used && <NotificationPanel open={open} onClose={() => setOpen(false)} enabled={enabled} summary={summary} preferences={preferences} refresh={refresh} />}
  </Popover>;
}
