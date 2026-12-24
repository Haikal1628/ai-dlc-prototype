"use client";

import type { ReactNode } from "react";
import type { NotificationPreferencesDto } from "@starterkit/shared/contracts/notifications";
import { Switch, TimeInput } from "@starterkit/ui/ds";

type Set = Partial<Pick<NotificationPreferencesDto, "animateBell" | "email" | "quietStart" | "quietEnd">>;

/** The new quiet hours after one of the two times was typed; null when there is nothing to save (cleared, unchanged, equal). */
export function quietHours(value: NotificationPreferencesDto, field: "quietStart" | "quietEnd", time: string): Set | null {
  const next = { quietStart: value.quietStart, quietEnd: value.quietEnd, [field]: time };
  return !time || time === value[field] || next.quietStart === next.quietEnd ? null : next;
}

/** The person's own notification choices, in the bell's "Notification settings". Each one is saved as it changes. */
export function NotificationSettings({ value, busy, bell = true, onSave }: { value: NotificationPreferencesDto | undefined; busy: string | null; bell?: boolean; onSave: (key: string, set: Set) => void }) {
  const quiet = !!value?.quietStart, locked = (key: string) => !value || (!!busy && busy !== key);
  const row = (key: string, label: string, checked: boolean, set: Set, hint?: string) => <Row label={label} hint={hint}>
    <Switch aria-label={label} checked={checked} disabled={locked(key)} aria-busy={busy === key || undefined} readOnly={busy === key} onChange={() => onSave(key, set)} />
  </Row>;
  // A time is saved when its field is left, so typing one is one change.
  const time = (field: "quietStart" | "quietEnd", label: string) => <TimeInput key={value![field]} aria-label={label} defaultValue={value![field]!} disabled={locked("quiet")} readOnly={busy === "quiet"}
    onBlur={(e) => { const set = quietHours(value!, field, e.target.value); if (set) onSave("quiet", set); else e.target.value = value![field]!; }} />;
  return <div className="grid gap-1 pt-2 pb-1">
    {bell && row("motion", "Animate unread bell", value?.animateBell !== false, { animateBell: value?.animateBell === false })}
    {row("email", "Email", value?.email !== false, { email: value?.email === false }, "Decisions waiting for you, urgent updates and a daily summary.")}
    {value?.email && row("quiet", "Quiet hours", quiet, quiet ? { quietStart: null, quietEnd: null } : { quietStart: "21:00", quietEnd: "07:00" }, "Emails wait until these hours end.")}
    {value?.email && quiet && <div className="flex flex-wrap items-center gap-2 px-2 pb-2">
      <span className="w-32">{time("quietStart", "Quiet hours start")}</span><span className="text-body-sm text-fg-3">to</span><span className="w-32">{time("quietEnd", "Quiet hours end")}</span>
      <span className="shrink-0 text-caption text-fg-3">{value.timeZone}</span>
    </div>}
  </div>;
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="flex items-center justify-between gap-3 px-2 py-1">
    <div className="grid min-w-0 gap-0.5"><span className="text-body-sm text-fg-2">{label}</span>{hint && <span className="text-caption text-fg-3">{hint}</span>}</div>
    {children}
  </div>;
}
