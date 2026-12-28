import path from "node:path";
import { healthPassed } from "@starterkit/shared/aidlc/deploy";
import type { LiveCheck, LiveWhy } from "@starterkit/shared/aidlc/live-check";
import { ADDRESS_TAKEN, answers, deployDir, isLoopback, isOwn, launch, readReleaseDeploy, readSlot, stopOwn, writeSlot, type Secrets } from "./deploy";
import { liveTree } from "./live-folder";

/**
 * Production between releases (PRD 8.6): a server the engine started for a release ends with the computer, and nothing else
 * would start it again. One look asks its health address; when its own process is gone, the same version is started again in
 * the same folder, with the same command, settings and keys as its release. A server that runs without answering is left alone
 * and only reported: stopping it could lose what it is at. What a deploy script put live is not the engine's to start.
 *
 * The caller never looks while a release or a rollback is changing production.
 */
export interface LiveLook {
  repo: string; home: string; secrets: Secrets;
  /** A person turned it off: its server is stopped, and stays so while this holds. */
  off?: boolean;
  /** What the last look saw. */
  was: LiveCheck | null;
  now: () => number; pollMs?: number; signal?: AbortSignal;
}
/** Minutes to wait after a start that did not last, before the next one: a version that cannot run is not started for ever. */
const WAIT_MIN = [1, 2, 5, 10, 30];
/** Up this long after a start, it counts as well again. */
const STEADY_MS = 10 * 60_000;

/** Null: no version is live here. */
export async function checkLive(o: LiveLook): Promise<LiveCheck | null> {
  const slot = readSlot(o.home, "production");
  if (!slot?.sha) return null;
  const now = o.now(), was = o.was?.run === slot.run && o.was.sha === slot.sha ? o.was : null;
  const base = { run: slot.run, sha: slot.sha, at: now, restartedAt: was?.restartedAt ?? null, tries: was?.tries ?? 0, next: was?.next ?? null, missed: false };
  const well = (more: Partial<LiveCheck> = {}): LiveCheck => ({ ...base, ok: true, since: was?.ok ? was.since : now, why: null, detail: null, ...more });
  const down = (why: LiveWhy, detail: string | null, more: Partial<LiveCheck> = {}): LiveCheck => ({ ...base, ok: false, since: was && !was.ok && (was.why === "off") === (why === "off") ? was.since : now, why, detail, ...more });
  if (o.off && slot.pid != null) {
    if (!(await stopOwn(slot))) throw new Error(`The live app (process ${slot.pid}) did not stop.`);
    return down("off", null, { restartedAt: null, tries: 0, next: null });
  }

  // Nothing can be said without them, so what was known stays, and the caller logs why.
  const read = await readReleaseDeploy(o.repo, slot.sha);
  if (!read?.ok) throw new Error(`The deploy settings of ${slot.sha.slice(0, 7)} could not be read.`);
  const { production: p, healthTimeoutSec: timeoutSec } = read.deploy;
  const status = await answers(p.health, o.signal);
  if (o.signal?.aborted) return o.was;
  if (healthPassed(status)) return well(base.restartedAt !== null && now - base.restartedAt >= STEADY_MS ? { tries: 0, next: null } : {});
  if (slot.pid == null || (await isOwn(slot))) return was?.ok && !was.missed ? well({ missed: true, at: was.at }) : down("unhealthy", status === null ? null : String(status));

  if (base.next !== null && now < base.next) return down(was?.why ?? "failed", was?.ok ? "It was started again, and stopped again." : was?.detail ?? null);
  const missing = p.secrets.filter((n) => o.secrets(n) === undefined);
  if (missing.length) return down("key", missing.join(", "));
  const tried = { tries: base.tries + 1, next: now + WAIT_MIN[Math.min(base.tries, WAIT_MIN.length - 1)]! * 60_000 };
  let dir: string;
  // Its folder is as its release left it; one that was emptied or deleted by hand is made again. What gives way there is told
  // in the log of the next release.
  try { ({ dir } = await liveTree(o.repo, o.home, slot.sha, slot.dir, `${new Date(now).toISOString().slice(0, 19).replaceAll(":", "-")}-start-${slot.run}`)); }
  catch { return down("failed", "Its folder could not be made ready.", tried); }
  if (o.signal?.aborted) return o.was;
  const keys = Object.fromEntries(p.secrets.map((n) => [n, o.secrets(n)!]));
  const out = await launch({
    cwd: dir, command: p.command, url: p.health, target: "production", step: "production", timeoutSec, checkFree: isLoopback(p.health),
    extraEnv: { ...keys, AIDLC_DEPLOY_SHA: slot.sha }, secrets: Object.values(keys), logFile: path.join(deployDir(o.home), `start-run-${slot.run}.log`),
    homeDir: path.join(deployDir(o.home), "home-production"), pollMs: o.pollMs ?? 1000, signal: o.signal,
    // Kept once it has ended too: a slot with a process that is gone is one to start again.
    onStart: (pid, startedAt) => writeSlot(o.home, "production", { ...slot, dir, pid, startedAt }),
  });
  // The worker is shutting down: what it had started is stopped, and the next one starts it.
  if (o.signal?.aborted) return o.was;
  if (!out.failed && out.health.ok) return was?.why === "off" ? well({ at: o.now(), since: o.now() }) : well({ ...tried, at: o.now(), since: o.now(), restartedAt: o.now() });
  if (out.failed?.startsWith(ADDRESS_TAKEN)) return down("taken", null);
  return down("failed", (out.failed ?? `It started, but did not answer as healthy (${out.health.status ?? "no answer"}).`).slice(0, 300), { ...tried, at: o.now() });
}
