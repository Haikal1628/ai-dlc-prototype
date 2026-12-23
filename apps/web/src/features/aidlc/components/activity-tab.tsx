"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo, type ReactNode } from "react";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Actor } from "@starterkit/shared/aidlc/run";
import { Panel } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { activityFilter } from "../activity";
import { activityEntries } from "../activity-entries";
import type { Names } from "../detail-model";
import { useT } from "../i18n/lang";
import { useNow } from "../store";
import { useAidlcActivity } from "../use-activity";
import { ActivityFeed } from "./activity-feed";
import { EventsNote } from "./events-note";

/** The run page's Activity tab, loaded when it opens (Flow is the default): the log's lines, filtered by the address. */
export default function ActivityTab({ tabs, space, id, log, names, retryAt, onOpenWork }: {
  /** The run page's Flow / Activity / Files, the head of this card. */
  tabs?: ReactNode;
  space: string; id: string; log: readonly RunEvent[]; names: Names;
  /** When the broken live stream is tried again; null while it is up. */
  retryAt: number | null; onOpenWork: (actor: Actor) => void;
}) {
  const t = useT();
  const now = useNow();
  const pathname = usePathname();
  const search = useSearchParams();
  const filter = useMemo(() => activityFilter(new URLSearchParams(search.toString())), [search]);
  const activity = useAidlcActivity(space, id, filter);
  const feed = activityEntries(log, names);
  const feedRows = filter.actor ? feed.rows.filter((r) => r.actor === filter.actor) : feed.rows;
  return (
    <Panel title={t("run.activity")} tabs={tabs} size="roomy" actions={(
      <span className="flex items-center gap-3 text-caption text-fg-3">
        {feed.demo && <span title={t("act.demoTip")} className="rounded-sm bg-tray px-2 py-0.5 text-fg-2">{t("act.demo")}</span>}
        {t("act.newest")}
      </span>
    )}>
      {/* Q5: the stream broke; what is shown stays, and it says when it tries again. */}
      {retryAt && (
        <p data-slot="live-paused" role="status" className="m-0 flex items-center gap-2 text-body-sm text-fg-2">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-fg-3" />
          {t("run.livePaused", { s: Math.max(1, Math.ceil((retryAt - (now || retryAt)) / 1000)) })}
        </p>
      )}
      {filter.actor && (
        <p className="m-0 flex flex-wrap items-center gap-2 text-body-sm text-fg-2">
          {t("run.filtered", { actor: t.actor(filter.actor) })}
          <Link href={`${pathname}?tab=activity`} className="font-medium text-fg underline underline-offset-4">{t("run.showAll")}</Link>
        </p>
      )}
      {activity.error && !activity.view
        ? (
          <div className="grid justify-items-start gap-3">
            <p role="alert" className="m-0 text-body text-fg">{t("run.activityFailed")}</p>
            <Button variant="secondary" onClick={activity.refetch}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
          </div>
        )
        : !activity.view
          ? <p aria-busy="true" className="m-0 text-body-sm text-fg-3">{t("run.activity")}</p>
          : activity.view.rows.length === 0
            ? <p className="m-0 text-body-sm text-fg-2">{t("run.activityEmpty")}</p>
            : <ActivityFeed rows={feedRows} now={now} onOpenDoc={() => onOpenWork("Planner")} onOpenFile={() => onOpenWork("Builder")} />}
      <EventsNote cut={activity.truncated} missing={activity.missing} onRetry={activity.refetch} />
    </Panel>
  );
}
