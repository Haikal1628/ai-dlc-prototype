"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { NotificationPreferencesDto } from "@starterkit/shared/contracts/notifications";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { NOTIFICATION_PREFERENCES, NOTIFICATIONS_KEY } from "@/lib/shared/queries";

/**
 * Saves the person's notification choices, one at a time. The answer is what is stored now, so a switch takes the next
 * press as soon as it shows this one; waiting for the whole inbox to be read again lost a quick second press.
 */
export function useSavePreferences(current: NotificationPreferencesDto | undefined, onSaved?: () => void) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  async function save(key: string, set: Partial<NotificationPreferencesDto>) {
    if (busy) return;
    setBusy(key);
    try {
      const saved = await api<NotificationPreferencesDto>(NOTIFICATION_PREFERENCES.url, { method: "PUT", body: JSON.stringify({ ...current, ...set }) });
      // a read that began before this change would put the old choice back
      await qc.cancelQueries({ queryKey: NOTIFICATION_PREFERENCES.key });
      qc.setQueryData(NOTIFICATION_PREFERENCES.key, saved);
      onSaved?.();
    } catch (e) {
      toast.error(errorText(e));
      await qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
    } finally { setBusy(null); }
  }
  return { busy, save };
}
