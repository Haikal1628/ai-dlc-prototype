import { actorName } from "@starterkit/shared/aidlc/names";
import type { AidlcSearchDto } from "@starterkit/shared/contracts/aidlc";
import { AIDLC_SEARCH_MAX_Q, AIDLC_SEARCH_MIN_Q } from "@starterkit/shared/aidlc/search";

/**
 * The AI-DLC search's rows in the palette (Q8, decision 28). Per the bar rules (PRD 12.4) a row has no "·" chain and no
 * "#number": a run is its title over its project (its number stays searchable); a person is their name over "<role> in
 * <project>", "+N more" when they are in several. A person opens that project's Members tab (no person page exists).
 */
export interface SearchRow { key: string; title: string; line: string; href: string }
type Role = AidlcSearchDto["people"][number]["role"];
const ROLE: Record<Role, string> = { Requester: "Requester", Owner: actorName("Owner"), Approver: actorName("Approver"), Admin: actorName("Admin"), Observer: "Observer" };

export function searchRows(d: AidlcSearchDto): { runs: SearchRow[]; projects: SearchRow[]; people: SearchRow[] } {
  return {
    runs: d.runs.map((x) => ({ key: `run:${x.id}`, title: x.title, line: x.projectName, href: `/aidlc/requests/${x.id}` })),
    projects: d.projects.map((x) => ({ key: `project:${x.id}`, title: x.name, line: "", href: `/aidlc/projects/${x.id}` })),
    people: d.people.map((x) => ({
      key: `person:${x.id}`, title: x.name, line: `${ROLE[x.role]} in ${x.projectName}${x.more ? `, +${x.more} more` : ""}`, href: `/aidlc/projects/${x.projectId}?tab=members`,
    })),
  };
}

/** What the server is asked for: the text trimmed, from 2 characters, cut at the contract's 80; else nothing. */
export function searchable(text: string): string | null {
  const t = text.trim();
  return t.length < AIDLC_SEARCH_MIN_Q ? null : t.slice(0, AIDLC_SEARCH_MAX_Q);
}
