import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ShotReport } from "../tools/reference-shots";
import { scrubbedEnv, sh } from "./proc";

/** Pictures of the pages at these addresses in `out`; the pages that could not be pictured are named with why. Never throws. */
export type PhotographPages = (urls: readonly string[], out: string, signal?: AbortSignal) => Promise<ShotReport>;
export const SHOTS_TOOL = path.resolve(import.meta.dir, "../tools/reference-shots.ts");

/** Runs `tools/reference-shots.ts` as a child process, so the engine itself never loads a browser or opens a page. */
export const realReferenceShots: PhotographPages = async (urls, out, signal) => {
  const list = `${out}.json`, at = process.env.PLAYWRIGHT_BROWSERS_PATH;
  mkdirSync(path.dirname(list), { recursive: true });
  writeFileSync(list, JSON.stringify(urls));
  const r = await sh([process.execPath, SHOTS_TOOL, "--list", path.resolve(list), "--out", path.resolve(out)], path.dirname(SHOTS_TOOL), 5 * 60_000, { ...scrubbedEnv(), ...(at ? { PLAYWRIGHT_BROWSERS_PATH: at } : {}) }, { signal });
  rmSync(list, { force: true });
  try { return JSON.parse((r.stdout ?? "").trim().split(/\r?\n/).at(-1)!) as ShotReport; } catch {
    return { shots: [], skipped: urls.map((url) => ({ url, why: "the browser that takes the pictures did not run" })) };
  }
};
