"use client";

import { useQuery } from "@tanstack/react-query";
import type { NotificationPreferencesDto } from "@starterkit/shared/contracts/notifications";
import { ErrorState, Panel } from "@starterkit/ui/ds";
import { toast } from "@starterkit/ui/ui/toast";
import { api } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { NOTIFICATION_PREFERENCES } from "@/lib/shared/queries";
import { NotificationSettings } from "./notification-settings";
import { useSavePreferences } from "./save-preferences";

/** The person's notification choices on their profile: the same ones as in the bell, for the pages that have no bell (AI-DLC). */
export function NotificationsCard() {
  const { starter } = useAuth();
  const q = useQuery({ queryKey: NOTIFICATION_PREFERENCES.key, queryFn: () => api<NotificationPreferencesDto>(NOTIFICATION_PREFERENCES.url) });
  const { busy, save } = useSavePreferences(q.data, () => toast("Notification settings saved."));
  return (
    <Panel size="roomy" title="Notifications" description="How the app reaches you. Each change is saved right away.">
      {q.isError && !q.data ? <ErrorState title="Couldn't load your notification settings" cause="Try again to change them." onRetry={() => void q.refetch()} />
        : <div className="-mx-2"><NotificationSettings value={q.data} busy={busy} bell={starter} onSave={(key, set) => void save(key, set)} /></div>}
    </Panel>
  );
}
