import { isUuid } from "./prefs";
import { RESULTS_KINDS, RESULTS_RANGES, type ResultsKind, type ResultsRange } from "@starterkit/shared/aidlc/admin-results";

/**
 * Insights (Results Q9, Spending Q10): the tabs' shared URL state (`project`, `range`, `kind`). An unknown value is the default (all projects, 30 days, the kind the API picks), so the server's prefetch and the browser ask the same.
 */
export type InsightsState = { projectId: string | null; range: ResultsRange; kind: ResultsKind | null };
export function insightsState(sp: URLSearchParams): InsightsState {
  const project = sp.get("project"), range = sp.get("range"), kind = sp.get("kind");
  return {
    projectId: isUuid(project) ? project : null,
    range: (RESULTS_RANGES as readonly string[]).includes(range ?? "") ? (range as ResultsRange) : "30d",
    kind: (RESULTS_KINDS as readonly string[]).includes(kind ?? "") ? (kind as ResultsKind) : null,
  };
}
