"use client";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { RefreshIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";

/**
 * What a view of a run's events leaves out (`useRunEvents`): pages that failed, with the way to try again, a new page still
 * loading, or the middle of a very long run. Nothing for a whole log. `steps`: also what that means for the steps' numbers.
 */
export function EventsNote({ cut, missing, steps = false, onRetry }: { cut: boolean; missing: "loading" | "failed" | null; steps?: boolean; onRetry: () => void }) {
  const t = useT();
  const loading = useDelayedFlag(missing === "loading");
  const text = missing === "failed" ? t("run.eventsMissing") : cut ? t("run.activityCut") : null;
  if (!text) return loading ? <p role="status" className="m-0 text-caption text-fg-3">{t("run.eventsNewer")}</p> : null;
  return (
    <div data-slot="events-note" className="flex flex-wrap items-center gap-3">
      <p role={missing === "failed" ? "alert" : undefined} className="m-0 text-body-sm text-fg-2">{steps ? `${text} ${t("run.eventsSteps")}` : text}</p>
      {missing === "failed" && <Button variant="secondary" size="sm" onClick={onRetry}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>}
    </div>
  );
}
