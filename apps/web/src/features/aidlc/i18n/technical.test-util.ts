/**
 * The technical words the site says in plain words (PRD 12.9: "Istilah teknis di layar diganti kata biasa"; W7, 28 Dec
 * 2026): automatic checks, a checked change, a send-back, a re-plan, a small or a larger change, in the app; and a request is
 * a request, never also a run, and paused, not parked (PRD 12.6; Indonesian: diparkir). A technical name may follow the plain words in brackets (PRD 12.4). G1 and G2 have their own
 * list in plain-gates.test.ts.
 */
const NOUN = "this|the|a|an|another|each|every|next|no|new|all|parked|recorded|older";
const TECH = {
  en: new RegExp(`\\bCI\\b|\\bverified PR\\b|\\b(light|full) path\\b|\\bre-?works?\\b|\\breplans?\\b|\\bverdicts?\\b|\\bmerged?\\b|\\bparked\\b|\\b(${NOUN}) runs?\\b`, "i"),
  id: /\bCI\b|\bverified PR\b|\bjalur (ringan|penuh)\b|\bre-?work\b|\bre-?plan\b|\bverdict\b|\bmerged?\b|\bruns?\b|\btriage\b/i,
};
/** Not a sentence of the site: the words of the request "Set up deploy" sends, and a folder's full path. */
const OTHER = new Set(["run.deployText", "location.problem.fullPath"]);
/** The keys whose words still hold one, values to fill in left out. */
export const technical = (m: Record<string, string>, lang: "en" | "id") => Object.entries(m)
  .filter(([k, v]) => !OTHER.has(k) && TECH[lang].test(v.replace(/\{\w+\}/g, "").replace(/(?<=\w )\((CI|verdict)\)/g, ""))).map(([k]) => k);
