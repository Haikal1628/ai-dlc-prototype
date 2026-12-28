"use client";

import { Icon } from "@starterkit/ui/ui/icon";
import { WarningIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { useNow } from "../store";
import { useBar } from "../top-bar";
import { useWorker } from "../use-worker";
import { agoText } from "./status-line";

/**
 * The line on top of every page while the worker is off (PRD 12.0: never silent without a status): since when, what waits,
 * and who can start it. For anyone with a project, or who may make one; nobody else waits for anything.
 */
export default function WorkerLine() {
  const { q, projects } = useBar();
  const { off, at } = useWorker(true);
  return off && (projects.length > 0 || q.data?.canCreateProject) ? <Line at={at} /> : null;
}

function Line({ at }: { at: number | null }) {
  const t = useT(), now = useNow();
  return (
    <div data-slot="worker-line" role="status" className="flex items-start gap-2 border-b border-line bg-down-soft px-section py-1.5 text-body-sm text-down-ink first:rounded-t-xl">
      <Icon icon={WarningIcon} className="mt-0.5 size-3.5 shrink-0" />
      <p className="m-0 min-w-0">{at === null ? t("worker.never") : t("worker.off", { ago: agoText(t, Math.max(0, now - at)) })} {t("worker.who")}</p>
    </div>
  );
}
