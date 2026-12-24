import { actorName } from "@starterkit/shared/aidlc/names";

/**
 * The AI-DLC search's words in the palette (Q8, Q18b). English is the source and lives here; the signed-in layout passes
 * the viewer's other language from the AI-DLC dictionary (`searchWordsOf`, built on the server like `navWordsOf`), so
 * the shell imports no feature and no dictionary reaches the client's JS. Placeholders: {role}, {project}, {n}.
 */
export interface SearchWords {
  placeholder: string; none: string; heading: string; failed: string; retry: string; busy: string;
  requests: string; projects: string; people: string; pages: string; help: string; shortcuts: string; personIn: string; more: string;
  roles: { Requester: string; Owner: string; Approver: string; Admin: string; Observer: string; Member: string };
}
export const SEARCH_WORDS_EN: SearchWords = {
  placeholder: "Search requests, projects, people, pages",
  none: "No requests, projects, people or pages match.",
  heading: "Requests, projects and people",
  failed: "Couldn't search requests, projects and people. Check your connection, then retry.",
  retry: "Retry the search",
  busy: "Searching requests, projects and people",
  requests: "Requests", projects: "Projects", people: "People", pages: "Pages", help: "Help", shortcuts: "Keyboard shortcuts",
  personIn: "{role} in {project}", more: ", +{n} more",
  roles: { Requester: "Requester", Owner: actorName("Owner"), Approver: actorName("Approver"), Admin: actorName("Admin"), Observer: "Observer", Member: "Member" },
};
export const fillWords = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m));
