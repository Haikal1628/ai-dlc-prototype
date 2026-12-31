import type { Screen, ScreenStep } from "../tools/screen-steps";
import { gitRun } from "./git";

/**
 * The states of a page QA has to see (PRD 1.34): opened and left alone, a page shows its empty state only, so QA judged a
 * calculator nobody had typed in. The System Analyst writes them beside the plan, the gate keeps the Software Engineer off
 * them, and the browser check plays each one after green CI (`tools/screen-steps.ts`).
 */
export const SCREENS_FILE = "screens.json", EVIDENCE_SCREENS_FILE = "evidence-screens.json";
export const SCREENS_MAX = { screens: 6, steps: 30, chars: 64 * 1024 } as const;
export const SCREEN_KEYS = ["Enter", "Escape", "Tab", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Backspace", "Delete"] as const;
const ACTIONS = ["fill", "choose", "click", "press"] as const;

/** A page of the project: `#...` on the first page, or a file such as `shop/index.html`, with a `#...` or `?...` of its own. */
const PAGE = /^(?:[\p{L}\p{N}_-][\p{L}\p{M}\p{N}_. -]*(?:\/[\p{L}\p{N}_-][\p{L}\p{M}\p{N}_. -]*)*\.html?(?:\?[^#\s]*)?)?(?:#\S*)?$/iu;
/** An address of an app with a server of its own, after its first "/": `jobs/12`, `admin?tab=open`, or `?q=x` on the first page. */
const ROUTE = /^(?:[\p{L}\p{N}._~%-]+(?:\/[\p{L}\p{N}._~%-]+)*\/?)?(?:\?[^#\s]*)?(?:#\S*)?$/iu;
const line = (x: unknown) => (typeof x === "string" || typeof x === "number" ? String(x).replace(/\s+/g, " ").trim() : "");

/** One step, or what is wrong with it. */
function stepOf(x: unknown): ScreenStep | string {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const does = ACTIONS.filter((a) => line(o[a]) !== "");
  if (!does.length) return "is none of fill, choose, click and press";
  if (does.length > 1) return "says more than one thing to do";
  const action = does[0]!, name = line(o[action]);
  if (action === "click") return { click: name };
  if (action === "press") {
    const key = SCREEN_KEYS.find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? { press: key } : `presses "${name}", which is none of ${SCREEN_KEYS.join(", ")}`;
  }
  const put = typeof o.with === "string" || typeof o.with === "number" ? String(o.with) : null;
  if (put === null) return `does not say what to put in "${name}" ("with")`;
  return action === "fill" ? { fill: name, with: put } : { choose: name, with: line(put) };
}

/**
 * The screens of the file. One that cannot be played is left out and named in `problems`: a mistake in the plan's file is
 * no fault of the Software Engineer's, who cannot change it, so it never fails the checks.
 * `server`: the project has a server of its own, so a page may also be an address such as /jobs/12.
 */
export function screensOf(text: string, server = false, file = SCREENS_FILE): { screens: Screen[]; problems: string[] } {
  const none = (why: string) => ({ screens: [], problems: [`${why}, so no screen was tried.`] });
  if (text.length > SCREENS_MAX.chars) return none(`${file} is too long`);
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^\ufeff/, "")); } catch { return none(`${file} could not be read as JSON`); }
  const list = Array.isArray(raw) ? raw : (raw as { screens?: unknown } | null)?.screens;
  if (!Array.isArray(list)) return none(`${file} has no "screens" list`);
  const screens: Screen[] = [], problems: string[] = [];
  for (const [n, x] of list.slice(0, SCREENS_MAX.screens).entries()) {
    const o = (x && typeof x === "object" ? x : null) as Record<string, unknown> | null;
    const name = line(o?.name) || `Screen ${n + 1}`;
    const out = (why: string) => problems.push(`Screen ${n + 1}${line(o?.name) ? ` "${name}"` : ""} was left out: ${why}.`);
    if (!o) { out("it is no description of a screen"); continue; }
    const page = line(o.page).replace(/^(?:\.?\/)+/, "");
    if (!PAGE.test(page) && !(server && ROUTE.test(page) && !page.split("/").includes(".."))) { out(`its page is not one of the project (${server ? "an address such as /jobs, " : ""}a file such as about.html, or #/part on the first page)`); continue; }
    const given = o.steps ?? [];
    if (!Array.isArray(given)) { out("its steps are not a list"); continue; }
    if (given.length > SCREENS_MAX.steps) { out(`it has more than ${SCREENS_MAX.steps} steps`); continue; }
    const steps = given.map(stepOf), wrong = steps.findIndex((s) => typeof s === "string");
    if (wrong >= 0) { out(`step ${wrong + 1} ${steps[wrong] as string}`); continue; }
    const see = (Array.isArray(o.see) ? o.see : [o.see]).map(line).filter(Boolean);
    screens.push({ name, ...(page ? { page } : {}), steps: steps as ScreenStep[], see });
  }
  if (list.length > SCREENS_MAX.screens) problems.push(`Only the first ${SCREENS_MAX.screens} of ${list.length} screens were tried.`);
  return { screens, problems };
}

/**
 * The states QA gets to see, as the run branch holds them, never as a working copy an agent left: the plan's, then those the
 * Software Engineer added as evidence (PRD 19.1 Q-1), in a file of its own so that it can correct them and never the plan's.
 */
export async function planScreens(dir: string, runDir: string, server = false): Promise<{ screens: Screen[]; problems: string[] }> {
  const read = async (file: string) => { const r = await gitRun(["show", `HEAD:${runDir}${file}`], dir); return r.exit === 0 ? screensOf(r.stdout ?? "", server, file) : { screens: [], problems: [] }; };
  const [plan, own] = [await read(SCREENS_FILE), await read(EVIDENCE_SCREENS_FILE)], n = plan.screens.length;
  const said = own.screens.length ? [`Not in the plan, added by the Software Engineer as evidence: screen ${n + 1}${own.screens.length > 1 ? ` to ${n + own.screens.length}` : ""}.`] : [];
  return { screens: [...plan.screens, ...own.screens], problems: [...plan.problems, ...own.problems, ...said] };
}
