"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActionMenu, type Column, DataTable, Notice, Panel, RelativeTime } from "@starterkit/ui/ds";
import { SecureIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import type { Page } from "@starterkit/shared/contracts/common";
import type { TrustedDeviceDto } from "@starterkit/shared/contracts/me";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api, errorText } from "@/lib/client/api";
import { focusHeadingIfLost } from "@/lib/client/focus-fallback";
import { useScreenT, type ScreenT } from "./screen-words";
import { DEVICES_WORDS } from "@/lib/shared/words/shell-words";

const columns = (w: ScreenT<keyof typeof DEVICES_WORDS>): Column<TrustedDeviceDto>[] => [
  { key: "label", header: w("devices.device"), mobile: "title", cell: (d) => <span className="font-medium text-fg">{d.label}</span> },
  { key: "ip", header: w("devices.ip"), mobile: "meta", cell: (d) => <span className="font-mono text-mono">{d.ip}</span> },
  { key: "lastUsedAt", header: w("devices.lastUsed"), mobile: "meta", cell: (d) => <RelativeTime at={Date.parse(d.lastUsedAt)} /> },
  { key: "expiresAt", header: w("devices.trustEnds"), mobile: "hidden", cell: (d) => <RelativeTime at={Date.parse(d.expiresAt)} /> },
];

/**
 * One user's trusted devices: browsers that sign in with the one-time code only. At most 5 per user, so one
 * page (`read`, prefetched by the page) holds them all. `revoke`: the DELETE path of a device, or null when the viewer
 * may not revoke; `blocked` disables Remove with its reason (actor rank).
 */
export function TrustedDevicesPanel({ read, revoke, blocked, description, emptyHint, enabled = true }: {
  read: { key: readonly unknown[]; url: string };
  revoke: ((id: string) => string) | null;
  blocked?: string | null;
  description: string;
  emptyHint: string;
  enabled?: boolean;
}) {
  const qc = useQueryClient();
  const w = useScreenT(DEVICES_WORDS), title = w("devices.title");
  const q = useQuery({ queryKey: read.key, queryFn: () => api<Page<TrustedDeviceDto>>(read.url), enabled });
  const [removing, setRemoving] = useState<TrustedDeviceDto | null>(null);
  /** None: the section is its one header line saying so (ui-standard §1b); the first device brings the table back. */
  const empty = q.data?.total === 0 && !q.error;
  return (
    <>
      <Panel flush={!empty} icon={SecureIcon} title={title} description={empty ? w("devices.none", { hint: emptyHint }) : description} count={empty ? undefined : q.data?.total}
        notice={q.error && q.data && <Notice tone="warn" live>{w("devices.stale")}</Notice>}>
        {empty ? undefined : <>
          <DataTable label={title} columns={columns(w)} rows={q.data?.items ?? []} rowKey={(d) => d.id} loading={q.isPending && enabled} skeletonRows={2}
            rowActions={revoke ? (d) => <ActionMenu label={w("devices.actions", { name: d.label })}
              actions={[{ id: "remove", label: w("devices.remove"), destructive: true, disabled: !!blocked, hint: blocked ?? undefined, onSelect: () => setRemoving(d) }]} /> : undefined}
            error={q.error && !q.data ? { title: w("devices.loadFailed"), cause: errorText(q.error), onRetry: () => void q.refetch() } : null}
            empty={{ icon: SecureIcon, title: w("devices.empty"), description: emptyHint }} />
        </>}
      </Panel>
      {/* Loaded on the first Remove trust: the dialog stays out of the page's first load (AGENTS.md §9). */}
      {removing && revoke && <LazyConfirmActionDialog open onOpenChange={(o) => { if (!o) setRemoving(null); }} auditFields={false} reasons={[]}
        title={w("devices.removeTitle")} description={`${removing.label} · ${removing.ip}`}
        impact={[w("devices.removeImpact1"), w("devices.removeImpact2")]}
        actionLabel={w("devices.remove")} destructive onCloseAutoFocus={focusHeadingIfLost(title)}
        onConfirm={async () => {
          await api(revoke(removing!.id), { method: "DELETE" });
          toast(w("devices.removed", { name: removing!.label }));
          await qc.invalidateQueries({ queryKey: read.key });
        }} />}
    </>
  );
}
