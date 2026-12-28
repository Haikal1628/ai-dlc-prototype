import { type LiveCheck, liveMoving, liveStale } from "@starterkit/shared/aidlc/live-check";
import type { AidlcProjectDto } from "@starterkit/shared/contracts/aidlc";
import { agoText } from "./components/status-line";
import type { T } from "./i18n";

export type LiveSeen = Pick<LiveCheck, "ok" | "at" | "since" | "why" | "detail" | "restartedAt">;
export type LiveOffSeen = NonNullable<NonNullable<AidlcProjectDto["liveApp"]>["off"]>;
/** `reason`: why a person turned it off, in their words. `bad`: something is wrong, by nobody's choice. */
export interface LiveWords { text: string; help: string | null; detail: string | null; reason: string | null; bad: boolean }

/**
 * What the worker's last look at the live app says (PRD 8.6), for "In production" and the project's page: the sentence, what
 * to do about it, and the bare facts behind it. Turned off by a person comes first; null when nobody has looked yet.
 */
export function liveWords(t: T, c: LiveSeen | null, now: number, off: LiveOffSeen | null = null): LiveWords | null {
  const ago = (at: number) => agoText(t, Math.max(0, now - at));
  const say = (text: string, help: string | null = null, more: Partial<LiveWords> = {}): LiveWords => ({ text, help, detail: null, reason: null, bad: false, ...more });
  if (liveMoving(off, c)) {
    const late = c ? liveStale(c, now) : off !== null && liveStale(off, now);
    if (late) return say(t(off ? "liveNow.offLate" : "liveNow.onLate"), t("liveNow.lateHelp"), { bad: true });
    return say(t(off ? "liveNow.turningOff" : "liveNow.turningOn"));
  }
  if (off) return say(off.byName ? t("liveNow.offBy", { person: off.byName, ago: ago(off.at) }) : t("liveNow.off", { ago: ago(off.at) }), t("liveNow.offHelp"), { reason: off.reason });
  if (!c) return null;
  if (liveStale(c, now)) return say(t("liveNow.stale", { ago: ago(c.at) }), t("liveNow.staleHelp"), { bad: true });
  if (c.ok) return say(t("rollback.live", { ago: ago(c.at) }), c.restartedAt === null ? null : t("liveNow.restarted", { ago: ago(c.restartedAt) }));
  // `off` without a person who turned it off is on its way up, said above.
  const why = c.why === null || c.why === "off" ? "unhealthy" : c.why;
  return say(t(`liveNow.${why}`, { ago: ago(c.since), names: c.detail ?? "" }), t(`liveNow.${why}Help`), {
    bad: true, detail: why === "failed" ? c.detail : why === "unhealthy" && c.detail ? t("liveNow.status", { status: c.detail }) : null,
  });
}
