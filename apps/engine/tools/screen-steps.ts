/**
 * Brings a page into one state QA has to see, the way a person would: fill a field, choose, click, press a key. Everything
 * is found by the words a person reads there (a label, a placeholder, the text of a button), never by an element's id: a
 * control nobody could name is a fault of the page itself. Used by the browser check (`browser-check.ts`).
 */
import type { Locator, Page } from "playwright-core";

export type ScreenStep = { fill: string; with: string } | { choose: string; with: string } | { click: string } | { press: string };
/** `page`: where it starts (the first page when absent). `see`: the texts that must show after the steps. */
export interface Screen { name: string; page?: string; steps: ScreenStep[]; see: string[] }

/** How long an element or a text may take to appear, and one try at clicking it. */
const WAIT = 5_000, TRY = 1_500;
const ROLES = ["button", "link", "tab", "menuitem", "checkbox", "radio", "switch", "option"] as const;
const FIELDS = "input, textarea, [contenteditable]:not([contenteditable='false']), [role=textbox], [role=searchbox], [role=spinbutton]";
/**
 * What a person reads on the page and in its fields, without the choices a closed list hides (run inside the page, as text:
 * the engine has no DOM types).
 */
const SEEN = `(() => {
  const out = [], on = (e) => e.checkVisibility({ visibilityProperty: true });
  const texts = document.createTreeWalker(document.body ?? document.documentElement, NodeFilter.SHOW_TEXT);
  for (let t = texts.nextNode(); t; t = texts.nextNode()) if (t.nodeValue.trim() && !t.parentElement.closest("option, script, style, noscript") && on(t.parentElement)) out.push(t.nodeValue);
  for (const e of document.querySelectorAll("input:not([type=password], [type=checkbox], [type=radio], [type=hidden]), textarea, select")) if (on(e)) out.push(e.selectedOptions ? [...e.selectedOptions].map((o) => o.text).join(" ") : e.value);
  return out.join("\\n");
})()`;
/** Spaces, line breaks and capitals are the page's style ("Rp 20.000" with a hard space, a heading in capitals), not its content. */
const flat = (s: string) => s.replace(/[\s\u200b-\u200d\u2060]+/g, "").toLowerCase();
const q = (s: string) => `"${s}"`;
const list = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export function stepText(s: ScreenStep): string {
  if ("fill" in s) return `fill ${q(s.fill)} with ${q(s.with)}`;
  if ("choose" in s) return `choose ${q(s.with)} in ${q(s.choose)}`;
  return "click" in s ? `click ${q(s.click)}` : `press ${s.press}`;
}
/** The screen in one line, for the check's report: what was done and what had to show. */
export const screenText = (s: Screen) => `${s.steps.length ? s.steps.map(stepText).join(", ") : "opened and left alone"}${s.see.length ? `; must show ${list(s.see.map(q))}` : ""}`;

/** Why the browser could not do it, from its own error: the part that says something about the page. */
function reason(e: unknown): string {
  const s = e instanceof Error ? e.message : String(e);
  const covered = /<[^>\n]+>[^\n]*intercepts pointer events/.exec(s), not = /element is (not [a-z]+|outside of the viewport)/.exec(s);
  if (covered) return `it is covered: ${covered[0].slice(0, 160)}`;
  if (not) return `it is ${not[1]}`;
  return s.split("\n")[0]!.replace(/^(?:locator|page|keyboard)\.\w+: /, "").replace(/^Error: /, "").slice(0, 160);
}

/**
 * Reads the page, once more when it went to another one meanwhile: a key or a click may open a page, and what was being read
 * is gone with the old one. That is no fault of the page, and never the end of the check.
 */
export async function reading<T>(page: Page, read: () => Promise<T>): Promise<T> {
  for (const end = Date.now() + WAIT; ;) {
    try { return await read(); } catch (e) {
      if (!/Execution context was destroyed|because of a navigation|Cannot find context/.test(String(e)) || Date.now() >= end) throw e;
      await page.waitForLoadState("load", { timeout: WAIT }).catch(() => {});
      await page.waitForTimeout(100);
    }
  }
}

/** The elements that show of the first kind that has one, waiting for it up to WAIT: `kinds` runs from the closest match to the loosest. */
async function showing(page: Page, kinds: readonly Locator[]): Promise<Locator[]> {
  for (const end = Date.now() + WAIT; ;) {
    for (const kind of kinds) {
      const on: Locator[] = [];
      for (const l of (await reading(page, () => kind.all())).slice(0, 20)) if (await l.isVisible()) on.push(l);
      if (on.length) return on;
    }
    if (Date.now() >= end) return [];
    await page.waitForTimeout(100);
  }
}
const both = (kinds: (exact: boolean) => Locator[]) => [...kinds(true), ...kinds(false)];

async function fill(page: Page, name: string, value: string): Promise<string | null> {
  const box = page.locator(FIELDS);
  const [field] = await showing(page, both((exact) => [page.getByLabel(name, { exact }).and(box), page.getByPlaceholder(name, { exact }).and(box)]));
  if (!field) return `no field is called ${q(name)} (tie the label to its field with <label for>, or give the field that placeholder)`;
  try { await field.fill(value, { timeout: WAIT }); return null; } catch (e) { return `the field did not take it: ${reason(e)}`; }
}

async function click(page: Page, name: string, within: Page | Locator = page): Promise<string | null> {
  const on = await showing(page, both((exact) => [...ROLES.map((r) => within.getByRole(r, { name, exact })), within.getByLabel(name, { exact }), within.getByText(name, { exact })]));
  if (!on.length) return `nothing called ${q(name)} shows that a person could click`;
  let why = "";
  // A box or a radio the page draws itself is covered by its label: that is what a person clicks.
  for (const l of [...on.slice(0, 2), within.getByText(name, { exact: true }).first()]) {
    try { await l.click({ timeout: TRY }); return null; } catch (e) { why ||= reason(e); }
  }
  return why;
}

async function choose(page: Page, name: string, value: string): Promise<string | null> {
  const [found] = await showing(page, both((exact) => [
    page.getByLabel(name, { exact }).and(page.locator("select")),
    page.getByRole("radiogroup", { name, exact }), page.getByRole("group", { name, exact }),
    page.getByRole("combobox", { name, exact }), page.getByRole("button", { name, exact }), page.getByLabel(name, { exact }),
  ]));
  if (!found) return `no list or group is called ${q(name)} (tie the label to its field with <label for>, or name the group)`;
  const is = async (css: string) => (await found.and(page.locator(css)).count()) > 0;
  if (await is("select")) {
    const options = (await found.locator("option").allTextContents()).map((o) => o.replace(/\s+/g, " ").trim());
    const at = [options.findIndex((o) => flat(o) === flat(value)), options.findIndex((o) => flat(o).includes(flat(value)))].find((i) => i >= 0);
    if (at === undefined) return `the list has no ${q(value)} (it has ${options.slice(0, 12).map(q).join(", ") || "nothing"})`;
    try { await found.selectOption({ index: at }, { timeout: WAIT }); return null; } catch (e) { return `the list did not take it: ${reason(e)}`; }
  }
  if (await is("fieldset, [role=group], [role=radiogroup]")) return click(page, value, found);
  // A list the page draws itself: opened with a click, then the option is clicked.
  try { await found.click({ timeout: TRY }); } catch (e) { return `the list did not open: ${reason(e)}`; }
  return click(page, value);
}

/**
 * Plays the screen on an open page. Null when every step was done and every text shows; else what could not be done, or
 * what does not show. `said`: what the page told in its own message boxes (alert, confirm), which the caller answers.
 */
export async function play(page: Page, screen: Screen, said: readonly string[]): Promise<string | null> {
  for (const [n, s] of screen.steps.entries()) {
    const why = "fill" in s ? await fill(page, s.fill, s.with) : "choose" in s ? await choose(page, s.choose, s.with)
      : "click" in s ? await click(page, s.click) : await page.keyboard.press(s.press).then(() => null, reason);
    if (why) return `step ${n + 1} (${stepText(s)}) could not be done: ${why}`;
  }
  for (const end = Date.now() + WAIT; ;) {
    const now = [await reading(page, () => page.evaluate<string>(SEEN)), ...said].join("\n"), seen = flat(now);
    const missing = screen.see.filter((t) => !seen.includes(flat(t)));
    if (!missing.length) return null;
    if (Date.now() >= end) return `${list(missing.map(q))} ${missing.length > 1 ? "do" : "does"} not show after its steps. On screen: ${q(now.replace(/\s+/g, " ").trim().slice(0, 400))}`;
    await page.waitForTimeout(100);
  }
}
