import { existsSync, readFileSync, rmSync } from "node:fs";
import type { PreviewRead } from "@starterkit/shared/aidlc/deploy";
import { BROWSER_COMMAND, type BrowserCheck, type BrowserRun } from "./browser";
import { previewFolder, readPreview, readPreviewSlot, serveRun, stopRunPreview, type Served } from "./deploy";
import type { Screen } from "../tools/screen-steps";

/**
 * The pages of a project with a server of its own, for the browser check (PRD 19.1 Q-3): opened from its files such a page is
 * empty or does not open at all, so QA judged it without having seen it. The app starts as it does for the final approval:
 * from a clean checkout, on 127.0.0.1 alone, without a key, and with `AIDLC_RUN_ID`, by which its start command knows to fill
 * itself with example data. It is stopped by its own PID whatever happens.
 */
type Settings = Extract<PreviewRead, { ok: true }>;
/** `own`: this change writes them, so the deploy check tries them too and says what is wrong with them. */
export interface ServerSettings { read: Settings; own: boolean }
/** How the version `sha` starts: as it says itself when that is valid, else as `main` (or the commit it is measured by) says. Null: the project has no server. */
export async function serverSettings(repo: string, main: string, sha: string): Promise<ServerSettings | null> {
  const [now, was] = await Promise.all([readPreview(repo, sha), readPreview(repo, main)]);
  const read = now?.ok ? now : was?.ok ? was : null;
  return read && { read, own: !was?.ok || !Bun.deepEquals(read.preview, was.preview) };
}

export interface ServerPages {
  repo: string; home: string; id: number; dir: string; out: string; pollMs: number; signal?: AbortSignal; check: BrowserCheck;
  /** The version to open, how it starts, and the version before the change (null: nothing to compare with). */
  sha: string; settings: ServerSettings; before: string | null;
  also: string[]; screens?: Screen[]; notes: string[]; guessed: boolean;
  /** An app for phones: only at phone size. */
  phone?: boolean;
  /** Pictures of the screens and nothing else (`With.only`). */
  only?: true;
}
/** `instead`: the server says nothing about this change, so the pages are opened from their files, with this said. */
export type ServerRun = BrowserRun | { instead: string | null };

const LAST = 1_500;
const PAGE = "/";
const failed = (why: string, ms: number, pass = false): BrowserRun =>
  ({ command: { command: `${BROWSER_COMMAND} (the app on its own server)`, exit: pass ? 0 : 1, ms, tail: why }, pass, shots: [] });

/** Starts one version of a run's app, lets `work` use it, and stops it. `left` hears of a server that would not stop. */
export async function onServer<T>(o: Pick<ServerPages, "repo" | "home" | "id" | "pollMs" | "signal">, sha: string, how: Settings, work: (app: Served) => Promise<T>, left: (said: string) => void): Promise<T> {
  // One that an earlier try left (a crash) stops first: a run has one server at a time.
  if (!(await stopRunPreview(o.repo, o.home, o.id))) throw new Error(`an earlier server of this run (process ${readPreviewSlot(o.home, o.id)?.pid}) did not stop`);
  try {
    return await work(await serveRun({ repo: o.repo, home: o.home, id: o.id, sha, ...how.preview, timeoutSec: how.healthTimeoutSec, pollMs: o.pollMs, signal: o.signal }));
  } finally {
    if (!(await stopRunPreview(o.repo, o.home, o.id))) left(`NOTE The app's server did not stop after the check (process ${readPreviewSlot(o.home, o.id)?.pid}).`);
  }
}

export async function openOnServer(o: ServerPages): Promise<ServerRun> {
  const t0 = performance.now(), took = () => Math.max(1, Math.round(performance.now() - t0));
  const on = <T>(sha: string, how: Settings, work: (app: Served) => Promise<T>) => onServer(o, sha, how, work, (said) => { left = said; });
  /** The version before the change on its own server, as it says itself or else as the change does; null when it does not start. */
  const earlier = async <T>(work: (app: Served) => Promise<T>): Promise<T | null> => {
    if (!o.before) return null;
    const how = await readPreview(o.repo, o.before);
    return on(o.before, how?.ok ? how : o.settings.read, async (app) => (app.healthy ? work(app) : null));
  };
  const line = o.settings.read.preview.command.join(" ");
  let left = "";
  /** Said wherever this ends: a server that would not stop is still there for a person to see. */
  const told = <R extends ServerRun>(r: R): R => ("command" in r && left ? { ...r, command: { ...r.command, tail: `${left}\n${r.command.tail}` } } : r);
  try {
    const got = await on(o.sha, o.settings.read, async (app) => {
      if (!app.healthy) return { app };
      const server = new URL(app.url).origin;
      const run = await o.check(o.dir, PAGE, o.out, { server, ...(o.phone ? { phone: true } : {}), also: o.also, ...(o.screens ? { screens: o.screens } : {}), notes: o.notes, guessed: o.guessed, ...(o.only ? { only: o.only } : {}) }, o.signal);
      const log = `${previewFolder(o.home, o.id)}.log`;
      return { app, run, said: !run.pass && existsSync(log) ? readFileSync(log, "utf8").trim().slice(-LAST) : "" };
    });
    if (o.signal?.aborted) return told(got.run ?? { instead: null });
    const { app, run } = got;
    if (!run) {
      if (app.taken) throw new Error("another program took its port just as it started");
      if (o.settings.own) return { instead: null };
      const why = app.why ?? `Its health address ${app.status === null ? "did not answer" : `answered ${app.status}`} within ${o.settings.read.healthTimeoutSec} seconds.`;
      if (!(await earlier(async () => true))) return { instead: `The app's own server ("${line}") does not start on this computer, also without this change (${why}), so its pages were not opened there.` };
      return told(failed([...(app.run.tail ? [`The last lines of "${line}":\n${app.run.tail.slice(-LAST)}`] : []), `PROBLEM The app no longer starts with this change: "${line}". ${why}`].join("\n"), took()));
    }
    const found = run.found;
    if (!found?.length) return told(run);
    // What the page had before this change is not this change's to repair.
    const then = await earlier((old) => o.check(o.dir, PAGE, `${o.out}-before`, { server: new URL(old.url).origin, ...(o.phone ? { phone: true } : {}), also: [...o.also, ...(o.screens ?? []).flatMap((s) => (s.page && !s.page.startsWith("#") ? [s.page] : []))], guessed: true }, o.signal));
    const known = new Set(then?.found?.map((f) => f.what) ?? []), open = found.filter((f) => !known.has(f.what));
    const tail = found.filter((f) => known.has(f.what)).reduce((t, f) => t.replace(`PROBLEM ${f.said}`, () => `NOTE There before this change: ${f.said}`), run.command.tail);
    return told({
      ...run, pass: open.length === 0, found: open,
      command: { ...run.command, exit: open.length ? 1 : 0, ms: took(), tail: open.length && got.said ? `The last lines of the app's server:\n${got.said}\n${tail}` : tail },
    });
  } catch (e) {
    const why = `the app's own server could not be started: ${(e as Error).message}`;
    return { ...failed(`The browser check could not run: ${why}`, took()), command: { ...failed("", took()).command, exit: 3, tail: `The browser check could not run: ${why}` }, broken: why };
  } finally {
    rmSync(`${o.out}-before`, { recursive: true, force: true });
  }
}
