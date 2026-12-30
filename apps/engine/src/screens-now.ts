import type { ProductScreen } from "@starterkit/shared/aidlc/product";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import type { Screen } from "../tools/screen-steps";
import type { BrowserRun } from "./browser";
import type { ServerRun } from "./server-pages";

/**
 * The screens of an app as they are now, before it gets a new look (PRD 19.8, D-4): one picture each per size and theme, named
 * as those of the new pages are ("stock-desktop-light.png"), so the two lie side by side. A screen without one is named with
 * why, never left out in silence. Never throws for what an app does: the new look can be made without these pictures.
 */
export interface NowShots { pictures: string[]; unseen: { screen: string; why: string }[] }
export type ScreensNow = (screens: readonly ProductScreen[], out: string) => Promise<NowShots>;
/** Opens these screens and nothing else, with their pictures in `out`; a string: why none could be opened. */
export type OpenScreens = (screens: Screen[], out: string) => Promise<BrowserRun | string>;

const NO_ADDRESS = "it has no address of its own to open";
export async function takeScreens(all: readonly ProductScreen[], out: string, open: OpenScreens): Promise<NowShots> {
  const asked = all.filter((s) => s.page), raw = `${out}-raw`;
  const why = new Map(all.filter((s) => !s.page).map((s) => [s.id, NO_ADDRESS]));
  const pictures: string[] = [];
  mkdirSync(out, { recursive: true });
  try {
    const got = asked.length ? await open(asked.map((s) => ({ name: s.id, page: s.page!, steps: [], see: [] })), raw).catch((e: unknown) => (e as Error).message) : "";
    const run = typeof got === "string" ? null : got, broken = typeof got === "string" ? got : got.broken;
    const seen = new Map<string, string>();
    for (const [n, s] of asked.entries()) {
      const shots = (run?.shots ?? []).flatMap((f) => { const m = new RegExp(`^screen-${n + 1}-.*-((?:desktop|phone)-(?:light|dark))\\.png$`).exec(path.basename(f)); return m ? [{ f, to: `${s.id}-${m[1]}.png` }] : []; });
      const missed = broken ?? run?.unseen?.find((u) => u.screen === n)?.why ?? (shots.length ? undefined : "the browser took no picture of it");
      if (missed) { why.set(s.id, missed); continue; }
      // An app that shows its sign-in at every address looks the same everywhere: that is no picture of this screen.
      const look = readFileSync(shots[0]!.f).toString("base64"), same = seen.get(look);
      if (same) { why.set(s.id, `it looks exactly like "${same}" when it is opened: it may need a person to sign in or to choose something first`); continue; }
      seen.set(look, s.name);
      for (const x of shots) { cpSync(x.f, path.join(out, x.to)); pictures.push(x.to); }
    }
  } finally { rmSync(raw, { recursive: true, force: true }); }
  return { pictures: pictures.sort(), unseen: all.flatMap((s) => (why.has(s.id) ? [{ screen: s.id, why: why.get(s.id)! }] : [])) };
}
/** What `openOnServer` gives, as `OpenScreens` answers it. */
export const opened = (r: ServerRun): BrowserRun | string => ("instead" in r ? r.instead ?? "the app's own server did not start" : r);
