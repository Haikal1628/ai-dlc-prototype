"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { AdminCreatorDto } from "@starterkit/shared/contracts/aidlc-admin";
import { Panel } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { Switch } from "@starterkit/ui/ui/switch";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText, retryUnlessNotFound } from "@/lib/client/api";
import { aidlcAdminCreator } from "@/lib/shared/queries";

/**
 * The page's own words: Edit user is a users page, below /users, so it stays English like its form (c4e5cf17), whatever
 * the viewer's AI-DLC language.
 */
const WORDS = {
  title: "Can create projects",
  text: "Lets this person create AI-DLC projects. Turning it off leaves the projects they already made.",
  always: "Admins can always create projects.",
  on: "On",
  turnedOn: "This person can now create projects.",
  turnedOff: "This person can no longer create projects. Their projects stay.",
  failed: "Couldn't change project access.",
  loadFailed: "Couldn't load project access.",
  retry: "Retry",
} as const;

/**
 * "Can create projects" on Edit user (PRD 0.74, design 23 Dec 2026), for an app Admin in the product only: a switch that
 * saves at once with its own toast, apart from the form's Save; a failed save puts it back and says why. An app Admin
 * always may, so their row reads On with the reason instead of a switch.
 */
export function CreatorSwitch({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const def = aidlcAdminCreator(userId);
  const q = useQuery({ queryKey: def.key, queryFn: ({ signal }) => api<AdminCreatorDto>(def.url, { signal }), retry: retryUnlessNotFound });
  const skeleton = useDelayedFlag(!q.data && !q.error);
  // The value being saved, shown until the answer comes; null: the server's.
  const [saving, setSaving] = useState<boolean | null>(null);
  async function turn(on: boolean) {
    if (saving !== null) return;
    setSaving(on);
    try {
      const next = await api<AdminCreatorDto>(def.url, { method: "PUT", body: JSON.stringify({ on }) });
      qc.setQueryData(def.key, next);
      toast.success(on ? WORDS.turnedOn : WORDS.turnedOff);
    } catch (e) {
      toast.error(`${WORDS.failed} ${errorText(e)}`);
      await qc.invalidateQueries({ queryKey: def.key });
    } finally {
      setSaving(null);
    }
  }
  const noteId = `creator-${userId}`;
  return (
    <Panel title={WORDS.title}>
      <div data-slot="creator-switch" className="flex items-start justify-between gap-6">
        <p id={noteId} className="m-0 max-w-prose text-body-sm text-fg-2">
          {q.data?.appAdmin ? WORDS.always : WORDS.text}
        </p>
        {q.error && !q.data ? (
          <span role="alert" className="grid justify-items-end gap-1 text-body-sm text-fg-2">
            {WORDS.loadFailed}
            <Button size="sm" variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{WORDS.retry}</Button>
          </span>
        ) : !q.data ? (
          <Skeleton className={skeleton ? "h-7 w-11 rounded-full" : "invisible h-7 w-11"} />
        ) : q.data.appAdmin ? (
          <span className="shrink-0 text-body-sm font-medium text-fg">{WORDS.on}</span>
        ) : (
          <Switch checked={saving ?? q.data.on} label={WORDS.title} describedBy={noteId}
            className={saving !== null ? "motion-safe:animate-pulse" : undefined} onChange={(next) => void turn(next)} />
        )}
      </div>
    </Panel>
  );
}
