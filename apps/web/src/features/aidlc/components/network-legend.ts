import type { LegendItem } from "@starterkit/ui/ds";
import { statusTone } from "@/lib/shared/categories";
import type { T } from "../i18n";

/**
 * The run flow's status legend, behind its Panel's legend button (PRD 0.57). Its own file, so the run page reads it
 * without loading the network view, which arrives on demand.
 */
export function networkLegend(t: T, { mine, parked }: { mine: boolean; parked: number }): LegendItem[] {
  return [
    { health: statusTone("done"), label: t("net.legend.done") },
    { health: statusTone("running"), label: t("net.legend.working"), description: t("net.legend.system") },
    { health: statusTone("check"), label: t(mine ? "net.legend.waiting" : "net.legend.waitingOn") },
    { health: statusTone("parked"), label: t("net.legend.parked", { n: parked }) },
    { health: statusTone("nothing"), label: t("net.legend.todo") },
    { health: statusTone("skipped"), label: t("net.legend.unassigned") },
  ];
}
