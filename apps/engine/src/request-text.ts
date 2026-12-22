/**
 * Request text as agents and the run's files get it (PRD SEC-08): an HTML comment is invisible where Markdown is shown, so
 * it can carry words no person saw when they sent or approved the request. Each one becomes a visible mark, so neither
 * the agent nor a reader takes the text for whole; one that never closes hides the rest, as a browser reads it. The
 * request itself is kept as sent.
 */
export const HIDDEN = "(hidden comment removed)";
export const visibleText = (s: string): string => s.replace(/<!--[\s\S]*?(?:-->|$)/g, HIDDEN);
