import path from "node:path";
import type { PreviewRead } from "@starterkit/shared/aidlc/deploy";
import { git } from "./git";

/**
 * A run that made or changed a plain HTML page can be tried before the final approval without any settings (first real web
 * run, 23 Dec 2026: the requester approved a landing page nobody had been able to open). Only the page's own files are
 * served, by the engine's small server (`tools/static-page-server.ts`), so nothing of the project runs on this computer.
 */
const SERVER = path.resolve(import.meta.dir, "../tools/static-page-server.ts");
/** A page whose code must be built first (a Vite or React entry) would open empty: it needs the project's own server. */
const NEEDS_BUILD = /<script\b[^>]*\bsrc\s*=\s*["'][^"']+\.(?:tsx?|jsx)(?:[?#][^"']*)?["']/i;

const depth = (f: string) => f.split("/").length;
const nearest = (a: string, b: string) => depth(a) - depth(b) || a.localeCompare(b);
const inside = (f: string, dir: string) => dir === "." || f.startsWith(`${dir}/`);

/** The page to open for a change: one it wrote (an index.html first), else the closest index.html above what it changed. */
export function pickPage(tracked: readonly string[], changed: readonly string[]): string | null {
  const plain = (f: string) => !f.split("/").some((s) => s.startsWith(".") || s === "node_modules");
  const pages = tracked.filter((f) => plain(f) && /\.html?$/i.test(f)), own = pages.filter((f) => changed.includes(f)).sort(nearest);
  const index = (f: string) => /(^|\/)index\.html?$/i.test(f);
  if (own.length) return own.find(index) ?? own[0]!;
  const above = pages.filter((p) => index(p) && changed.some((f) => plain(f) && inside(f, path.posix.dirname(p))));
  return above.sort((a, b) => nearest(b, a))[0] ?? null;
}

export async function staticPageOf(repo: string, base: string, sha: string): Promise<string | null> {
  const list = async (...a: string[]) => ((await git(repo, ...a)).stdout ?? "").split("\0").filter(Boolean);
  const page = pickPage(await list("ls-tree", "-r", "-z", "--name-only", sha), await list("diff", "-z", "--name-only", base, sha));
  if (!page) return null;
  return NEEDS_BUILD.test((await git(repo, "show", `${sha}:${page}`)).stdout ?? "") ? null : page;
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
