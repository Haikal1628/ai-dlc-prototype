import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ProductScreen, ScreenNow } from "@starterkit/shared/aidlc/product";
import type { Seen } from "../tools/browser-check";
import type { BrowserCheck, BrowserRun } from "./browser";
import { head } from "./git";
import { opensAsPhone } from "./phone-app";
import { openOnServer, serverSettings } from "./server-pages";

/** One spelling for an address: a server may leave out the ending, the index.html or the last slash. */
const plain = (p: string) => {
  const [, page = "", rest = ""] = /^([^?#]*)(.*)$/.exec(p)!;
  let name = page;
  try { name = decodeURIComponent(page); } catch { /* as it stands */ }
  return `/${name.replace(/^\/+/, "").replace(/(?:^|\/)index\.html?$|\.html?$/i, "").replace(/\/+$/, "")}${rest.replace(/^#\/?$/, "")}`;
};
/** An address of a sign-in. "masuk" and "session" only as a whole part: `/barang-masuk` is a list of goods that came in. */
const SIGN_IN = /(?:^|[/#_-])(?:log-?in|sign-?in|auth|sso)(?=$|[/?#_-])|(?:^|[/#])(?:masuk|sessions?)(?=$|[/?#])/i;
/**
 * Why a picture is not of the screen that was asked for; null: it is. An app may add a language before the address (`/id/stock`) or send
 * its first page on to the one people start at, but never to its sign-in.
 */
function notIt(asked: string, s: Seen): string | null {
  const want = plain(asked), got = plain(s.at), parts = (p: string) => /^([^?#]*)(.*)$/.exec(p)!.slice(1) as [string, string];
  const [page, rest] = parts(want), [gotPage, gotRest] = parts(got), place = (p: string) => p.replace(/\?[^#]*/g, "");
  if (s.status !== null && s.status >= 400) return `The app answered ${s.status} at ${asked}, so there is no picture of it.`;
  if (SIGN_IN.test(place(got)) && !SIGN_IN.test(place(want))) return `The app asks for a sign-in at ${asked}, so there is no picture of it.`;
  // Only the address itself counts: what follows it may name the page one was on (`/start?next=/stock`).
  if (want === "/" || got === want || ((gotPage === page || (page !== "/" && gotPage.endsWith(page))) && (!want.includes("#") || gotRest === rest))) return null;
  return `The app opened ${s.at.slice(0, 80)} instead of ${asked}, so there is no picture of it.`;
}

export interface NowOptions { repo: string; home: string; id: number; /** The project's files on the run's branch. */ dir: string; main: string; pollMs: number; signal?: AbortSignal; check: BrowserCheck }
/**
 * Pictures of the screens as the app shows them today, for a new look of an app that exists (PRD 19.8 D-4): a person sees both side
 * by side. Taken on the app's own server, else from its plain pages; nobody signs in, so a screen behind a sign-in has none. Never
 * throws: a screen without a picture says why, and the new look is made all the same.
 */
export async function screensNow(o: NowOptions, screens: readonly ProductScreen[], out: string): Promise<ScreenNow[]> {
  const none = (why: string) => screens.map((s) => ({ screen: s.id, pictures: [], why }));
  const tmp = mkdtempSync(path.join(tmpdir(), "aidlc-now-")), shots = path.join(tmp, "shots");
  try {
    const sha = await head(o.dir), server = await serverSettings(o.repo, o.main, sha), whole = (s: ProductScreen) => s.path!.replace(/^\/+/, ""), file = (s: ProductScreen) => whole(s).replace(/[?#].*$/, "");
    const opens = screens.filter((s) => s.path && (server || (/\.html?$/i.test(file(s)) && existsSync(path.join(o.dir, file(s))))));
    if (!opens.length) return none(screens.some((s) => s.path) && !server ? "The project does not say how its app starts, so its screens could not be opened." : "Nobody could tell at which address this screen opens.");
    let r: BrowserRun;
    if (server) {
      const on = await openOnServer({ repo: o.repo, home: o.home, id: o.id, dir: o.dir, out: shots, pollMs: o.pollMs, signal: o.signal, check: o.check, sha, settings: { ...server, own: false }, before: null, also: opens.map((s) => s.path!).filter((p) => p !== "/"), notes: [], guessed: true, phone: await opensAsPhone(o.repo, sha) });
      if ("instead" in on) return none(on.instead ?? "The app did not start.");
      r = on;
    } else {
      // The page it starts with is a file; what comes after one ("#/stock") is an address inside it, opened besides.
      const first = file(opens[0]!);
      r = await o.check(o.dir, first, shots, { also: [...new Set(opens.map(whole))].filter((p) => p !== first), guessed: true }, o.signal);
    }
    if (r.broken !== undefined) return none(`The browser could not open the app: ${r.broken}`);
    mkdirSync(out, { recursive: true });
    return screens.map((s) => {
      if (!opens.includes(s)) return { screen: s.id, pictures: [], why: "Nobody could tell at which address this screen opens." };
      // A page the plan names as a file may stand at a shorter address on the server: the same one first, else one it ends in.
      const asked = s.path!, want = plain(asked), all = r.seen ?? [], same = all.filter((x) => plain(x.page) === want);
      const mine = same.length || !server || !/\.html?$/i.test(file(s)) ? same : all.filter((x) => plain(x.page) !== "/" && want.endsWith(plain(x.page)));
      const pictures = new Set<string>();
      let why = "The browser took no picture of it.";
      for (const x of mine) {
        const f = r.shots.find((p) => path.basename(p) === x.shot), look = /-(desktop|phone)-(light|dark)\.png$/.exec(x.shot), other = notIt(asked, x);
        if (other) { why = other; continue; }
        if (!f || !look) continue;
        const name = `${s.id}-${look[1]}-${look[2]}.png`;
        cpSync(f, path.join(out, name));
        pictures.add(name);
      }
      return pictures.size ? { screen: s.id, pictures: [...pictures].sort() } : { screen: s.id, pictures: [], why };
    });
  } catch (e) {
    return none(`The app could not be opened: ${(e as Error).message}`);
  } finally {
    try { rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the system's own temp folder */ }
  }
}
