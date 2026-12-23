"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { AdminCreatorDto, AdminPeoplePage } from "@starterkit/shared/contracts/aidlc-admin";
import { Switch } from "@starterkit/ui/ui/switch";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { useT } from "../i18n/lang";
import type { PersonRow } from "./people-model";

/**
 * "Can create projects" in the People table (PRD 0.74, mockup new-project frame 3), an app Admin's list only. An app
 * Admin always may: the switch is on and disabled, "Always, as Admin". Anyone else: a switch that saves at once with its
 * own toast and goes back with the reason when the save fails. An inactive person can be turned off, not on.
 */
export function CreatorCell({ p, def }: { p: PersonRow; def: { key: string; path: string } }) {
  const t = useT();
  const qc = useQueryClient();
  // The value being saved, shown until the answer comes; null: the row's.
  const [saving, setSaving] = useState<boolean | null>(null);
  const label = t("admin.creator.label", { name: p.name });
  if (p.adminRole) {
    return (
      <span className="flex items-center gap-2 whitespace-nowrap text-body-sm text-fg-2">
        <Switch checked disabled label={label} onChange={() => undefined} />{t("admin.creator.always")}
      </span>
    );
  }
  const on = saving ?? !!p.creator;
  const blocked = !on && !p.isActive;
  const noteId = `creator-off-${p.id}`;
  async function turn(next: boolean) {
    if (saving !== null) return;
    setSaving(next);
    try {
      const dto = await api<AdminCreatorDto>(`/api/aidlc/admin/creators/${encodeURIComponent(p.id)}`, { method: "PUT", body: JSON.stringify({ on: next }) });
      // Every loaded page of the list shows the saved value at once; the rest reads it when it loads.
      qc.setQueriesData<AdminPeoplePage>({ predicate: (q) => q.queryKey[0] === def.key && String(q.queryKey[1]).startsWith(def.path) },
        (page) => page && { ...page, items: page.items.map((x) => (x.id === p.id ? { ...x, creator: dto.on } : x)) });
      toast.success(t(next ? "admin.creator.turnedOn" : "admin.creator.turnedOff", { name: p.name }));
    } catch (e) {
      toast.error(`${t("admin.creator.failed", { name: p.name })} ${errorText(e)}`);
    } finally {
      setSaving(null);
    }
  }
  return (
    <span className="grid gap-0.5">
      <span className="flex items-center gap-2 whitespace-nowrap text-body-sm text-fg">
        <Switch checked={on} label={label} disabled={blocked} describedBy={blocked ? noteId : undefined}
          className={saving !== null ? "motion-safe:animate-pulse" : undefined} onChange={(next) => void turn(next)} />
        {t(on ? "admin.creator.on" : "admin.creator.off")}
      </span>
      {blocked && <span id={noteId} className="max-w-48 text-caption text-fg-3">{t("admin.creator.inactive")}</span>}
    </span>
  );
}
