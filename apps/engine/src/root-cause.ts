/**
 * What the Solution Architect answers when the same criterion keeps failing (PRD 19.1 Q-2): root-cause.md in the run folder,
 * which the Software Engineer works from. Its first two lines say the cause and the other way in one sentence each; they go
 * in the log, so whoever follows the request reads what is being tried.
 */
export const CAUSE_LINE = "Cause:", WAY_LINE = "Another way:";

const lineAfter = (text: string, label: string): string => {
  const bare = (l: string) => l.replace(/^[\s#>*_-]+/, "").replaceAll("**", "");
  const at = text.split(/\r?\n/).map(bare).find((l) => l.toLowerCase().startsWith(label.toLowerCase()));
  return at?.slice(label.length).trim() ?? "";
};
/** Both sentences, or null when one is missing. */
export function rootCauseOf(text: string): { cause: string; way: string } | null {
  const cause = lineAfter(text, CAUSE_LINE), way = lineAfter(text, WAY_LINE);
  return cause && way ? { cause, way } : null;
}
