import { isUuid } from "./prefs";
import { RESULTS_RANGES, type ResultsRange } from "@starterkit/shared/aidlc/admin-results";

/**
 * Insights (Results Q9, Spending Q10): the tabs' shared URL state (`project`, `range`). An unknown value is the default (all projects, 30 days), so the server's prefetch and the browser ask the same.
 * The kind is always live (decision 34: no Practice mode), asked explicitly so the API never picks practice runs.
 */
export type InsightsState = { projectId: string | null; range: ResultsRange; kind: "live" };
export function insightsState(sp: URLSearchParams): InsightsState {
  const project = sp.get("project"), range = sp.get("range");
  return {
    projectId: isUuid(project) ? project : null,
    range: (RESULTS_RANGES as readonly string[]).includes(range ?? "") ? (range as ResultsRange) : "30d",
    kind: "live",
  };
}
