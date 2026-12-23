import { EVENT_TITLES } from "./event-titles";
import type { LogEv } from "./run";
import { templates } from "./templates";

/**
 * Sending an approved merge to the project's source (F-A5, PRD 0.74): a project made from a folder on this computer or
 * from GitHub gets main sent back after each merge, never forced. Each outcome is one Orchestrator entry in the run's
 * log, after its "Merged": the sentence is fixed (read back by `pushOf` so a screen says it in its language) and, when a
 * commit was sent or found there, the commit is the entry's version. That entry is also the done marker: a merge with
 * none after it still needs a send.
 */
export const PUSH_TEXT = {
  sent: "Merged and sent to {source} as {sha}.",
  reached: "Merged and sent to {source}: {sha} was already there.",
  moved: "Merged here, but not sent to {source}: it has changes made outside {app} since. Bring them into this project's main, then send again.",
  dirty: "Merged here, but not sent to {source}: that folder has changes that aren't committed. Commit or put them aside there, then send again.",
  unreachable: "Merged here, but not sent to {source}: it couldn't be reached. Check that it is still there, then send again.",
  githubOff: "Merged here. Sending to GitHub is turned off on this server.",
} as const;
export type PushKey = keyof typeof PUSH_TEXT;

const T = templates(PUSH_TEXT);
export const pushText = T.text;
export const pushOf = T.of;

const TITLE: Record<PushKey, string> = { sent: EVENT_TITLES.pushed, reached: EVENT_TITLES.pushed, githubOff: EVENT_TITLES.pushOff, moved: EVENT_TITLES.pushFailed, dirty: EVENT_TITLES.pushFailed, unreachable: EVENT_TITLES.pushFailed };
const TITLES = new Set([EVENT_TITLES.pushed, EVENT_TITLES.pushFailed, EVENT_TITLES.pushOff] as string[]);

export function pushEntry(key: PushKey, vars: Record<string, string>, at: number, sha?: string): LogEv {
  return { actor: "Orchestrator", title: TITLE[key], text: pushText(key, vars), at, ...(sha ? { version: sha } : {}) };
}

type Entry = Pick<LogEv, "title" | "text">;
/** The last outcome after the run's last merge, or null (no merge, or none yet). */
export function pushOutcome(log: readonly Entry[]): { key: PushKey; vars: Record<string, string> } | null {
  const merge = log.findLastIndex((e) => e.title === EVENT_TITLES.merged);
  if (merge < 0) return null;
  const last = log.slice(merge + 1).findLast((e) => TITLES.has(e.title));
  return last ? pushOf(last.text) : null;
}
export const needsPush = (log: readonly Entry[]): boolean => log.some((e) => e.title === EVENT_TITLES.merged) && pushOutcome(log) === null;
/** Send again: only after an outcome that didn't reach the source. */
export function mayPushAgain(log: readonly Entry[]): boolean {
  const o = pushOutcome(log);
  return o !== null && o.key !== "sent" && o.key !== "reached";
}
