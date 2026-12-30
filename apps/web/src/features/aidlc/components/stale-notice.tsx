"use client";
import { Notice } from "@starterkit/ui/ds";
import { formatTime } from "@starterkit/ui/lib/format";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";

/**
 * The one stale pattern on every AI-DLC data region (ui-standard §3, PRD catalog of states): a refresh failed, the data
 * shown stays, and the notice says from when, with Refresh now (pending while it reads). `q` is the region's query.
 */
export function StaleNotice({ q }: { q: { dataUpdatedAt: number; isFetching: boolean; refetch: () => unknown } }) {
  const t = useT();
  return (
    <Notice tone="warn" live>
      <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
        {t("data.staleAt", { time: formatTime(q.dataUpdatedAt) })}
        <Button variant="secondary" size="sm" pending={q.isFetching} onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{t("data.refreshNow")}</Button>
      </span>
    </Notice>
  );
}
