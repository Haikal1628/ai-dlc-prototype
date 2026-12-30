import type { EVENT_TITLES } from "./event-titles";
import type { LogEv, RunState } from "./run";
import { templates } from "./templates";

/**
 * Sending an approved merge to the project's source (F-A5, PRD 0.74): a project made from a folder on this computer or
 * from GitHub gets main sent back after each merge, never forced. Each outcome is one Orchestrator entry in the run's
 * log, after its "Merged": the sentence is fixed (read back by `pushOf` so a screen says it in its language) and, when a
 * commit was sent or found there, the commit is the entry's version. That entry is also the done marker: a merge with
 * none after it still needs a send. To GitHub nothing goes by itself (Alvien, 29 Dec 2026): the entry after the merge
 * asks (`asking`), and a person pushes it or holds it (`held`).
 */
export const PUSH_TEXT = {
  sent: "Merged and sent to {source} as {sha}.",
  reached: "Merged and sent to {source}: {sha} was already there.",
  moved: "Merged here, but not sent to {source}: it and this project both changed. In {source} (for GitHub, in a clone of it), run git pull {copy} main, then send again.",
  dirty: "Merged here, but not sent to {source}: that folder has changes that aren't committed. Commit or put them aside there, then send again.",
  unreachable: "Merged here, but not sent to {source}: it couldn't be reached. Check that it is still there, then send again.",
  githubOff: "Merged here. Sending to GitHub is turned off on this server.",
  noAccess: "Merged here, but not sent to {source}: this computer sends only to GitHub repositories of {owner}.",
  asking: "Merged here. Push it to {source}, or hold it?",
  held: "Merged here and held by {who}: not sent to {source}. It goes along when a later request is pushed.",
  noCopy: "Merged here, but not sent to {source}: this project's folder is missing on the server.",
} as const;
export type PushKey = keyof typeof PUSH_TEXT;

const T = templates(PUSH_TEXT);
export const pushText = T.text;
export const pushOf = T.of;

/** Written out and held to the list by the compiler: the request page opens with this file, and the whole list would come with it. */
const NAMED = {
  merged: "Merged", pushed: "Pushed to the remote", pushFailed: "Push failed", pushOff: "Not sent", pushAsked: "Push or hold", pushHeld: "Push held", tookSource: "Took changes from the source",
} as const satisfies Pick<typeof EVENT_TITLES, "merged" | "pushed" | "pushFailed" | "pushOff" | "pushAsked" | "pushHeld" | "tookSource">;
const TITLE: Record<PushKey, string> = { sent: NAMED.pushed, reached: NAMED.pushed, githubOff: NAMED.pushOff, noAccess: NAMED.pushOff, asking: NAMED.pushAsked, held: NAMED.pushHeld, moved: NAMED.pushFailed, dirty: NAMED.pushFailed, unreachable: NAMED.pushFailed, noCopy: NAMED.pushFailed };
const TITLES = new Set([NAMED.pushed, NAMED.pushFailed, NAMED.pushOff, NAMED.pushAsked, NAMED.pushHeld] as string[]);

export function pushEntry(key: PushKey, vars: Record<string, string>, at: number, sha?: string): LogEv {
  return { actor: "Orchestrator", title: TITLE[key], text: pushText(key, vars), at, ...(sha ? { version: sha } : {}) };
}

type Entry = Pick<LogEv, "title" | "text">;
/** The last outcome after the run's last merge, or null (no merge, or none yet). */
export function pushOutcome(log: readonly Entry[]): { key: PushKey; vars: Record<string, string> } | null {
  const merge = log.findLastIndex((e) => e.title === NAMED.merged);
  if (merge < 0) return null;
  const last = log.slice(merge + 1).findLast((e) => TITLES.has(e.title));
  return last ? pushOf(last.text) : null;
}
export const needsPush = (log: readonly Entry[]): boolean => log.some((e) => e.title === NAMED.merged) && pushOutcome(log) === null;
/** Outcomes a second try can't change on its own: a server setting or an owner, so the screen offers no Send again for them. */
export const NO_RETRY: readonly PushKey[] = ["githubOff", "noAccess"];
/** A person pressed Push (or Send again) or Hold and the job has not written its outcome yet: what, who and when. Every page shows it. */
export interface PushAsked { what: "push" | "hold"; who: string; at: number }
/** Past this a push takes longer than usual: the page says so, and that it goes on by itself. */
export const PUSH_LATE_MS = 60_000;
/** Push, hold or send again: only after an outcome that didn't reach the source. */
export function mayPushAgain(log: readonly Entry[]): boolean {
  const o = pushOutcome(log);
  return o !== null && o.key !== "sent" && o.key !== "reached";
}
/** A merge with no outcome yet is still going to be sent for this many days after the run's last change: as far back as the server looks. */
export const SEND_DAYS = 7;
/**
 * What is left of sending the run's merge to where the project's code lives (`source`; null: nowhere, the merge is all):
 * "due" while it goes on its own, "failed" once a person has to act (push or hold it, or put something right and send it
 * again), else null: a held one was decided.
 */
export function sendLeft(log: readonly Entry[], source: string | null, changedAt: number, now: number): "due" | "failed" | null {
  const o = pushOutcome(log);
  if (o) return mayPushAgain(log) && !NO_RETRY.includes(o.key) && o.key !== "held" ? "failed" : null;
  return source !== null && needsPush(log) && now - changedAt < SEND_DAYS * 86_400_000 ? "due" : null;
}

/**
 * Taking the source's changes (F-A5, design 23 Dec 2026): before a run starts and before an approved merge is applied, the
 * project's main moves on to the source's main when that is a fast-forward, never a merge commit; the engine then syncs a
 * run waiting to merge and checks it again. One line in the run's log says it, with the number of new commits.
 * `tookStarter`/`tookTheirs`: before any run had a branch, the app's own starter commit was the only difference, so main
 * restarted from the source's and the starter was made again on top, or dropped since the source has its own settings.
 */
export const TAKE_TEXT = {
  took: "Took {source}'s latest main into this project (new commits: {n}).",
  tookSettings: "Took {source}'s latest main into this project (new commits: {n}). It changes the project's settings (.aidlc/project.json), so the final approval is asked again once the checks pass.",
  tookStarter: "Took {source}'s latest main into this project (new commits: {n}) and made {app}'s starter settings again on top.",
  tookTheirs: "Took {source}'s latest main into this project (new commits: {n}). It has its own .aidlc/project.json, so {app}'s starter settings were dropped.",
} as const;
export type TakeKey = keyof typeof TAKE_TEXT;
const TK = templates(TAKE_TEXT);
export const takeText = TK.text;
export const takeOf = TK.of;
export const takeEntry = (key: TakeKey, vars: Record<string, string>, at: number, sha?: string): LogEv =>
  ({ actor: "Orchestrator", title: NAMED.tookSource, text: takeText(key, vars), at, ...(sha ? { version: sha } : {}) });

export const PROJECT_SETTINGS = ".aidlc/project.json";
/**
 * The source changed the project's settings while this run waited to merge: the engine's sync re-checks it under the new
 * settings, so the settings count as a file main changed meanwhile and the final approval is asked again (`mergeAfterSync`),
 * never kept silently under rules other than the ones it was approved under.
 */
export function settingsAskedAgain<R extends RunState>(r: R): R {
  if (!r.synced || r.synced.overlap.includes(PROJECT_SETTINGS)) return r;
  return { ...r, synced: { ...r.synced, overlap: [...r.synced.overlap, PROJECT_SETTINGS] } };
}
