import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * The design foundation (PRD 19.2; vendor/foundation/README.md has the sources and licenses). An agent reads its guide, icons and
 * parts like any skill file (antislop.ts). A font is no text, so no agent can write one: it names the file, and this puts the
 * file there with its license.
 */
const FONTS = path.resolve(import.meta.dir, "../vendor/foundation/fonts");
export const FONT_FILES: readonly string[] = readdirSync(FONTS).filter((f) => f.endsWith(".woff2"));
const NAMED = new RegExp(`["'(]([\\w./@-]*?)(${FONT_FILES.map((f) => f.replaceAll(".", "\\.")).join("|")})(?=["')?#])`, "g");
/** Files that can name a font. */
const NAMES = /\.(css|scss|html|jsx?|tsx?|mjs|vue|svelte)$/i;

/** A project's file by its place, or null: only a real file inside `dir`, through real folders. */
function within(dir: string, rel: string): string | null {
  const clean = path.posix.normalize(rel);
  if (clean.startsWith("..") || path.posix.isAbsolute(clean)) return null;
  for (let at = clean; at !== "."; at = path.posix.dirname(at)) if (lstatSync(path.join(dir, at), { throwIfNoEntry: false })?.isSymbolicLink()) return null;
  return clean;
}
/** Where an address in `file` leads: beside it, or, from the site's root, in the nearest `public` folder or beside the nearest index.html. */
function placeOf(dir: string, file: string, folder: string): string | null {
  const own = path.posix.dirname(file);
  if (!folder.startsWith("/")) return path.posix.join(own, folder);
  for (let at = own; ; at = path.posix.dirname(at)) {
    if (existsSync(path.join(dir, at, "public"))) return path.posix.join(at, "public", folder);
    if (existsSync(path.join(dir, at, "index.html"))) return path.posix.join(at, folder);
    if (at === ".") return null;
  }
}
/**
 * Puts each font of the foundation that `files` name and that is not there yet in its place, its license beside it. `may`: where
 * the agent itself may write. Anywhere else it is left out, and the browser check says that the file does not load.
 */
export function bringFonts(dir: string, files: readonly string[], may: (file: string) => boolean): string[] {
  const put: string[] = [];
  for (const file of files.filter((f) => NAMES.test(f))) {
    const own = within(dir, file);
    if (!own || !existsSync(path.join(dir, own))) continue;
    for (const [, folder = "", font = ""] of readFileSync(path.join(dir, own), "utf8").matchAll(NAMED)) {
      const place = placeOf(dir, own, folder), to = place === null ? null : within(dir, path.posix.join(place, font));
      if (!to || !may(to) || existsSync(path.join(dir, to))) continue;
      mkdirSync(path.dirname(path.join(dir, to)), { recursive: true });
      for (const [from, at] of [[font, to], [font.replace(".woff2", "-OFL.txt"), to.replace(/\.woff2$/, "-OFL.txt")]] as const) {
        if (existsSync(path.join(dir, at))) continue;
        copyFileSync(path.join(FONTS, from), path.join(dir, at));
        put.push(at);
      }
    }
  }
  return put;
}
