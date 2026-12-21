import { isUuid } from "./prefs";
import { RESULTS_KINDS, RESULTS_RANGES, type ResultsKind, type ResultsRange } from "@starterkit/shared/aidlc/admin-results";

/**
 * Insights / Results (Q9): the page's URL state (`project`, `range`, `kind`), read by `aidlcAdminResults`. An unknown value
 * is the default (all projects, 30 days, the kind the API picks), so the server's prefetch and the browser ask the same.
 */
export type AdminResultsState = { projectId: string | null; range: ResultsRange; kind: ResultsKind | null };
export function adminResultsState(sp: URLSearchParams): AdminResultsState {
  const project = sp.get("project"), range = sp.get("range"), kind = sp.get("kind");
  return {
    projectId: isUuid(project) ? project : null,
    range: (RESULTS_RANGES as readonly string[]).includes(range ?? "") ? (range as ResultsRange) : "30d",
    kind: (RESULTS_KINDS as readonly string[]).includes(kind ?? "") ? (kind as ResultsKind) : null,
  };
}
