/**
 * At most this many pages of 100 events are read (1,000 events). A longer run is cut in the middle, and says so: its first
 * page (the request, the path, the agent list) and its latest ones. The API lists events in the order written, so a page
 * already read never changes when new events arrive.
 */
export const ACTIVITY_MAX_PAGES = 10;
/** The pages read after the first: all of them, or the latest ones of a run past the cap. */
export function eventPages(total: number): number[] {
  const pages = Math.ceil(total / 100), from = Math.max(2, pages - ACTIVITY_MAX_PAGES + 2);
  return Array.from({ length: Math.max(0, pages - from + 1) }, (_, i) => from + i);
}
