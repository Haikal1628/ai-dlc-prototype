import type { AidlcSearchDto } from "@starterkit/shared/contracts/aidlc";
import { AIDLC_SEARCH_MAX_Q, AIDLC_SEARCH_MIN_Q } from "@starterkit/shared/aidlc/search";
import { fillWords, SEARCH_WORDS_EN, type SearchWords } from "./aidlc-search-words";

/**
 * The AI-DLC search's rows in the palette (Q8, decision 28). Per the bar rules (PRD 12.4) a row has no "·" chain and no
 * "#number": a run is its title over its project (its number stays searchable); a person is their name over "<role> in
 * <project>", "+N more" when they are in several. A person opens that project's Members tab (no person page exists).
 */
export interface SearchRow { key: string; title: string; line: string; href: string }

export function searchRows(d: AidlcSearchDto, w: SearchWords = SEARCH_WORDS_EN): { runs: SearchRow[]; projects: SearchRow[]; people: SearchRow[] } {
  return {
    runs: d.runs.map((x) => ({ key: `run:${x.id}`, title: x.title, line: x.projectName, href: `/aidlc/requests/${x.id}` })),
    projects: d.projects.map((x) => ({ key: `project:${x.id}`, title: x.name, line: "", href: `/aidlc/projects/${x.id}` })),
    people: d.people.map((x) => ({
      key: `person:${x.id}`, title: x.name, line: fillWords(w.personIn, { role: w.roles[x.role], project: x.projectName }) + (x.more ? fillWords(w.more, { n: x.more }) : ""), href: `/aidlc/projects/${x.projectId}?tab=members`,
    })),
  };
}

/** What the server is asked for: the text trimmed, from 2 characters, cut at the contract's 80; else nothing. */
export function searchable(text: string): string | null {
  const t = text.trim();
  return t.length < AIDLC_SEARCH_MIN_Q ? null : t.slice(0, AIDLC_SEARCH_MAX_Q);
}
