/**
 * How the version in production is doing, as the worker last saw it (PRD 8.6). The release's own health check says only that
 * it answered once: the computer may have been restarted since. Pure: no I/O. The engine looks (`live-watch.ts`), the API
 * keeps it with the project, the run page and the notice read it.
 */

/**
 * Why it is not well. `unhealthy`: it runs, or is not the engine's to start, and its address does not answer as healthy;
 * `failed`: it had stopped and starting it again failed; `taken`: another program answers at its address; `key`: a deploy key
 * it needs is not set; `off`: a person turned it off (`LiveOff`), and it stays off until one turns it on or releases again.
 */
export const LIVE_WHY = ["unhealthy", "failed", "taken", "key", "off"] as const;
export type LiveWhy = (typeof LIVE_WHY)[number];
/** A person turned the live app off: who, when and why. */
export interface LiveOff { by: string; at: number; reason: string }
/** Turned off or on by a person, and the worker has not done it yet. */
export const liveMoving = (off: object | null | undefined, c: Pick<LiveCheck, "why"> | null | undefined): boolean => Boolean(off) !== (c?.why === "off");
export interface LiveCheck {
  /** The request whose version is in production, and its commit. */
  run: number; sha: string;
  ok: boolean;
  /** When it was looked at (for one that is well: when it last answered), and since when it is as it is now. */
  at: number; since: number;
  why: LiveWhy | null;
  /** The HTTP status, the command's failure (keys masked) or the names of the keys; null when there is nothing to add. */
  detail: string | null;
  /** When the worker last started it again after it had stopped. */
  restartedAt: number | null;
  /** How often in a row it was started again without staying up, and no try before `next`. */
  tries: number; next: number | null;
  /** One look without a healthy answer: said only when the next one finds the same. */
  missed: boolean;
}

/** How often the worker looks. */
export const LIVE_LOOK_MS = 30_000;
/** Older than this, nobody is looking any more: the worker is off. */
export const LIVE_STALE_MS = 3 * 60_000;
/** Down this long, people are told: a restart of the computer alone is over sooner. */
export const LIVE_TELL_MS = 3 * 60_000;
export const liveStale = (c: Pick<LiveCheck, "at">, now: number): boolean => now - c.at > LIVE_STALE_MS;
/** Whether people should hear of it now: down for a while, by nobody's choice, and still being looked at. */
export const liveDown = (c: LiveCheck | null | undefined, now: number): c is LiveCheck => !!c && !c.ok && c.why !== "off" && now - c.since >= LIVE_TELL_MS && !liveStale(c, now);
