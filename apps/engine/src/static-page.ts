import { existsSync } from "node:fs";
import path from "node:path";
import type { PreviewRead } from "@starterkit/shared/aidlc/deploy";
import { git, gitRun, names } from "./git";

/**
 * A run that made or changed a plain HTML page can be tried before the final approval without any settings (first real web
 * run, 23 Dec 2026: the requester approved a landing page nobody had been able to open). Only the page's own files are
 * served, by the engine's small server (`tools/static-page-server.ts`), so nothing of the project runs on this computer.
 */
const SERVER = path.resolve(import.meta.dir, "../tools/static-page-server.ts");
/** A page whose code must be built first (a Vite or React entry) would open empty: it needs the project's own server. */
const NEEDS_BUILD = /<script\b[^>]*\bsrc\s*=\s*["'][^"']+\.(?:tsx?|jsx)(?:[?#][^"']*)?["']/i;
/** A whole page, no piece of one that a server or another page puts together. */
const WHOLE = /<!doctype\s+html|<html[\s>]/i;
/** What a page opened from its file can use, as it is. */
const FOR_PAGES = /\.(?:html?|css|m?js|json|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|mp[34]|webm)$/i;
const SETTINGS = /(?:^|\/)(?:package|tsconfig|jsconfig)[^/]*\.json$/i;
/** Folders of tests and what they use: a page there may be broken on purpose. */
const TESTS = new Set(["test", "tests", "__tests__", "spec", "e2e", "fixtures", "__fixtures__"]);

const depth = (f: string) => f.split("/").length;
const nearest = (a: string, b: string) => depth(a) - depth(b) || a.localeCompare(b);
const inside = (f: string, dir: string) => dir === "." || f.startsWith(`${dir}/`);
const plain = (f: string) => !f.split("/").some((s) => s.startsWith(".") || s === "node_modules" || TESTS.has(s.toLowerCase()));
const isPage = (f: string) => plain(f) && /\.html?$/i.test(f);
const isIndex = (f: string) => isPage(f) && /(^|\/)index\.html?$/i.test(f);
/** A folder's own page before the others. */
const indexFirst = (a: string, b: string) => Number(isIndex(b)) - Number(isIndex(a)) || nearest(a, b);

/** The page to open for a change: one it wrote (an index.html first), else the closest index.html above what it changed. */
export function pickPage(tracked: readonly string[], changed: readonly string[]): string | null {
  return tracked.filter((f) => isPage(f) && changed.includes(f)).sort(indexFirst)[0] ?? indexAbove(tracked, changed);
}
const indexAbove = (tracked: readonly string[], changed: readonly string[]) =>
  tracked.filter((p) => isIndex(p) && changed.some((f) => plain(f) && inside(f, path.posix.dirname(p)))).sort((x, y) => nearest(y, x))[0] ?? null;

const trackedAt = (repo: string, sha: string) => names(repo, "ls-tree", "-r", "--name-only", sha);
const changedIn = (repo: string, base: string, sha: string) => names(repo, "diff", "--name-only", base, sha);
const textAt = async (repo: string, sha: string, f: string) => (await git(repo, "show", `${sha}:${f}`)).stdout ?? "";

export async function staticPageOf(repo: string, base: string, sha: string): Promise<string | null> {
  const page = pickPage(await trackedAt(repo, sha), await changedIn(repo, base, sha));
  if (!page) return null;
  return NEEDS_BUILD.test(await textAt(repo, sha, page)) ? null : page;
}

/**
 * What the browser check opens for a change: the page the project's settings name, else the one the change is tried on;
 * `also`: the other whole pages the change wrote. `guessed`: nobody named the entry. `lost`: the settings name a page that is
 * not there; with no `entry` nothing can be opened, and `removed` says that this change took it away.
 * `about`: the files the change is about, when git cannot say them yet: the ones a plan names, before anything is built.
 */
export interface PagesToOpen { entry: string | null; also: string[]; guessed: boolean; lost?: string; removed?: boolean }
const ALSO_MAX = 5;
export async function pagesToOpen(dir: string, base: string, named?: string, about?: readonly string[]): Promise<PagesToOpen | null> {
  const tracked = await trackedAt(dir, "HEAD"), changed = about ?? (await changedIn(dir, base, "HEAD")), own: string[] = [];
  for (const f of tracked.filter((x) => isPage(x) && !/[?#]/.test(x) && changed.includes(x)).sort(indexFirst)) {
    if (own.length > ALSO_MAX) break;
    const text = await textAt(dir, "HEAD", f);
    if ((isIndex(f) || WHOLE.test(text)) && !NEEDS_BUILD.test(text)) own.push(f);
  }
  const also = (entry: string) => own.filter((f) => f !== entry).slice(0, ALSO_MAX);
  // On disk, not in git: a page the project's own checks have just built is one too.
  if (named && existsSync(path.join(dir, named))) return { entry: named, also: also(named), guessed: false };
  const lost = named ? { lost: named } : {};
  if (named && (await gitRun(["cat-file", "-e", `${base}:${named}`], dir)).exit === 0) return { entry: null, also: [], guessed: false, ...lost, removed: true };
  const above = own.length ? null : indexAbove(tracked, changed.filter((f) => FOR_PAGES.test(f) && !SETTINGS.test(f)));
  const entry = own[0] ?? (above && !NEEDS_BUILD.test(await textAt(dir, "HEAD", above)) ? above : null);
  return entry || named ? { entry, also: entry ? also(entry) : [], guessed: true, ...lost } : null;
}

/**
 * The same settings a project would write in `deploy.preview`, for that page of the checkout `dir`. The server starts in the
 * engine's own folder and gets the checkout as an argument: Bun runs code that bunfig.toml (preload) and tsconfig.json
 * (paths) of the folder it starts in name, and those would be the project's.
 */
export const staticPreview = (page: string, dir: string): Extract<PreviewRead, { ok: true }> => ({
  ok: true, healthTimeoutSec: 20,
  preview: { command: ["bun", `--cwd=${path.dirname(SERVER)}`, SERVER, page, dir], health: `/${page.split("/").map(encodeURIComponent).join("/")}` },
});
