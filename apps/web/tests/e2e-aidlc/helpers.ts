import { readFileSync } from "node:fs";
import { type BrowserContext, expect, type Page, test as base } from "@playwright/test";
import { en } from "../../src/features/aidlc/i18n/en";
import { hydrated } from "../e2e/helpers";
import { type Role, stateOf } from "./people";

/** The English words of the product, so a test follows a reworded button. */
export const t = (key: keyof typeof en, values: Record<string, string | number> = {}) =>
  (en[key] as string).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`));

/** `as("owner")` opens a page signed in as that person; an uncaught script error or a 5xx answer on any of them fails the test. */
export const test = base.extend<{ as: (role: Role) => Promise<Page> }>({
  as: async ({ browser, baseURL }, provide) => {
    const contexts: BrowserContext[] = [], errors: string[] = [];
    await provide(async (role) => {
      const context = await browser.newContext({ baseURL, storageState: stateOf(role), viewport: { width: 1440, height: 900 }, acceptDownloads: true });
      contexts.push(context);
      const page = await context.newPage();
      page.on("pageerror", (e) => errors.push(`${role} ${new URL(page.url()).pathname}: ${e.message}`));
      page.on("response", (r) => { if (r.status() >= 500) errors.push(`${role} ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
      return page;
    });
    for (const context of contexts) await context.close();
    expect(errors).toEqual([]);
  },
});

/** The page is loaded, runs, and nothing on the screen is still loading; what is further down loads once scrolled to. */
export async function settled(page: Page) {
  await expect(page.locator("main").first()).toBeVisible();
  await hydrated(page);
  await expect.poll(() => page.locator("main [aria-busy=true], main [data-slot=skeleton]").evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().top < innerHeight).length)).toBe(0);
}
export async function go(page: Page, url: string) { await page.goto(url); await settled(page); }
export async function reload(page: Page) { await page.reload(); await settled(page); }

export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" }).first();
export const dialogs = (page: Page) => page.locator("[role=dialog],[role=alertdialog]");
export const dialog = (page: Page) => dialogs(page).last();
export const main = (page: Page) => page.locator("main").first();

/** The address of a demo request, by the start of its title. */
export async function requestUrl(page: Page, title: string) {
  await go(page, "/aidlc/requests?tab=all");
  return (await main(page).locator("a[href^='/aidlc/requests/']", { hasText: title }).first().getAttribute("href"))!;
}
export async function projectUrl(page: Page, name = "Tasks app") {
  await go(page, "/aidlc/projects");
  return (await main(page).locator("a[href^='/aidlc/projects/']", { hasText: name }).first().getAttribute("href"))!;
}

/** The status the API gives this person, asked from their own page. */
export const statusOf = (page: Page, url: string) => page.evaluate(async (u) => (await fetch(u)).status, url);

/** The text of the file that `press` downloads. */
export async function downloaded(page: Page, press: () => Promise<unknown>) {
  const [file] = await Promise.all([page.waitForEvent("download"), press()]);
  return readFileSync(await file.path(), "utf8");
}
