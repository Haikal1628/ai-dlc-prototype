import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";
import { SCRATCH } from "./global-setup";
import { axeSerious, BUN, collectErrors, expectNoHorizontalScroll, signIn } from "./helpers";

/**
 * AI-DLC in a real browser, desktop only (DEC-066), on the demo data (apps/api/src/db/seed/aidlc.ts): every page opens
 * whole for the person whose page it is, in both languages and themes, and people do there what they come for: send a
 * request, answer a question, decide a plan and the finished work. The projects' folders don't exist and the server's
 * AI switch is off, so no agent works; what an agent and a release do is tested in the engine and the API.
 */
type Person = "rina.saputri" | "owen.halim" | "ana.kusuma";

/** `person` signed in once a run (5 sign-ins a minute per username), as a saved state. */
const states = new Map<Person, Promise<string>>();
function stateOf(browser: Browser, person: Person): Promise<string> {
  const kept = states.get(person);
  if (kept) return kept;
  const made = (async () => {
    const file = path.join(SCRATCH, `aidlc-${person}.json`);
    // A worker started anew after a failed test signs nobody in again; the next run empties the database, so an old file is worth nothing.
    if (existsSync(file) && statSync(file).mtimeMs > Date.now() - 8 * 60_000 && await stillIn(browser, file)) return file;
    const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const page = await ctx.newPage();
    await signIn(page, person);
    await page.waitForURL((u) => u.pathname !== "/login");
    await ctx.storageState({ path: file });
    await ctx.close();
    return file;
  })();
  states.set(person, made);
  return made;
}
async function stillIn(browser: Browser, file: string): Promise<boolean> {
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL, storageState: file });
  const ok = (await ctx.request.get("/api/me")).ok();
  await ctx.close();
  return ok;
}

/** The windows a test opened. An open page keeps its live connection, and the API gives a person eight. */
const opened: BrowserContext[] = [];
test.afterEach(async () => { await Promise.all(opened.splice(0).map((c) => c.close())); });

/** A page of `person`'s, with everything that goes wrong in it collected: script errors, and answers that failed. */
async function as(browser: Browser, person: Person, o: { lang?: "en" | "id"; colorScheme?: "light" | "dark" } = {}) {
  const { baseURL, viewport } = test.info().project.use;
  const ctx = await browser.newContext({ baseURL, viewport, colorScheme: o.colorScheme ?? "light", storageState: await stateOf(browser, person) });
  opened.push(ctx);
  await ctx.addCookies([{ name: "sk_prefs", value: `lang=${o.lang ?? "en"}`, url: baseURL! }]);
  const page = await ctx.newPage(), errors = collectErrors(page);
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  return { page, errors };
}

/** The request of the Tasks app with this title, and the project's id, read through /api as the page's person. */
async function requestOf(page: Page, title: string): Promise<{ id: string; projectId: string }> {
  const r = await page.request.get(`/api/aidlc/requests?tab=all&pageSize=100&q=${encodeURIComponent(title)}`);
  expect(r.status()).toBe(200);
  const run = ((await r.json()) as { items: { id: string; title: string; projectId: string }[] }).items.find((x) => x.title === title);
  expect(run, title).toBeDefined();
  return run!;
}
const open = async (page: Page, title: string) => { await page.goto(`/aidlc/requests/${(await requestOf(page, title)).id}`); };

const PLAN = "Export monthly report to CSV", QUESTION = "Add a due date to every task", RESULT = "Fix the date format on the task list", PAUSED = "Fix the sort order of done tasks", DONE = "Fix typo in the greeting label";
/** `{…}` = a request of the demo by its title, `[project]` = the Tasks app. */
const PAGES: Record<Exclude<Person, "rina.saputri">, string[]> = {
  "owen.halim": ["/aidlc", "/aidlc/decisions", "/aidlc/requests", "/aidlc/projects", "/aidlc/projects/[project]", "/aidlc/projects/[project]?tab=requests", "/aidlc/projects/[project]?tab=parts",
    "/aidlc/projects/[project]?tab=members", "/aidlc/projects/[project]?tab=settings", "/aidlc/help",
    ...[PLAN, QUESTION, RESULT, PAUSED, DONE].map((t) => `/aidlc/requests/{${t}}`), `/aidlc/requests/{${RESULT}}?tab=files`, `/aidlc/requests/{${DONE}}?tab=activity`],
  "ana.kusuma": ["agents", "audit", "costs", "kill-history", "metrics", "policy", "roles"].map((p) => `/aidlc/admin/${p}`),
};

for (const [person, pages] of Object.entries(PAGES) as [Exclude<Person, "rina.saputri">, string[]][]) {
  for (const look of [{ lang: "en", colorScheme: "light" }, { lang: "id", colorScheme: "dark" }] as const) {
    test.describe(`${person}, ${look.lang}, ${look.colorScheme}`, () => {
      for (const path of pages) {
        test(path, async ({ browser }) => {
          const { page, errors } = await as(browser, person, look);
          const title = /\{(.+)\}/.exec(path)?.[1], found = title || path.includes("[project]") ? await requestOf(page, title ?? DONE) : null;
          const res = await page.goto(path.replace(/\{.+\}/, found?.id ?? "").replace("[project]", found?.projectId ?? ""));
          expect(res?.status()).toBe(200);
          await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
          await expect(page.locator("html")).toHaveAttribute("lang", look.lang);
          await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
          await expectNoHorizontalScroll(page);
          expect(await axeSerious(page)).toEqual([]);
          expect(errors).toEqual([]);
        });
      }
    });
  }
}

test("a Member finds no Admin page: not in the menu, and not found at its address", async ({ browser }) => {
  const { page } = await as(browser, "rina.saputri");
  await page.goto("/aidlc");
  await expect(page.getByRole("navigation", { name: "Menu" }).getByRole("link", { name: "Decisions" })).toBeVisible();
  await expect(page.locator('a[href^="/aidlc/admin"]')).toHaveCount(0);
  for (const p of PAGES["ana.kusuma"]) expect((await page.goto(p))?.status(), p).toBe(404);
});

test("a Member sends a request: written, checked, sent, and on its own page, where the Product Owner finds it too", async ({ browser }) => {
  const { page, errors } = await as(browser, "rina.saputri"), title = `Show the task count in the page title ${Date.now() % 100_000}`;
  // The demo's projects are samples, which take no request; New project would make a real folder. The API takes this one up as any other.
  execFileSync(BUN, ["-e", "const db = new Bun.SQL(process.env.E2E_DB); await db`update aidlc_projects set live = true where name = 'Tasks app'`; await db.close();"], { env: process.env });
  await page.goto("/aidlc/requests");
  await page.getByRole("button", { name: "New request" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "For project" }).selectOption({ label: "Tasks app" });
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByRole("textbox", { name: "Your request" })).toBeFocused();
  await dialog.getByRole("textbox", { name: "Your request" }).fill(`${title}. People keep many tabs open and look for the one with work left.`);
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByRole("textbox", { name: "Title" })).toHaveValue(title);
  await dialog.getByRole("button", { name: "Send request" }).click();
  await page.waitForURL(/\/aidlc\/requests\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  expect(errors).toEqual([]);

  const owen = await as(browser, "owen.halim");
  await owen.page.goto(`/aidlc/requests?tab=all&q=${encodeURIComponent(title)}`);
  await owen.page.getByRole("link", { name: title }).first().click();
  await expect(owen.page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  expect(owen.errors).toEqual([]);
});

test("the Product Owner answers an agent's question with one of its options", async ({ browser }) => {
  const { page, errors } = await as(browser, "owen.halim");
  await open(page, QUESTION);
  const card = page.locator('[data-slot="decision-card"][data-variant="question"]');
  await expect(card.getByRole("heading", { name: "Should overdue tasks move to the top of the list?" })).toBeVisible();
  await card.getByRole("button", { name: "Yes, overdue first" }).click();
  await expect(card).toHaveCount(0);
  await page.goto(`${new URL(page.url()).pathname}?tab=activity`);
  await page.getByRole("button", { name: /^Question answered/ }).first().click();
  await expect(page.getByText("Yes, overdue first").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("the Product Owner approves a plan; it leaves the decisions that wait", async ({ browser }) => {
  const { page, errors } = await as(browser, "owen.halim");
  await page.goto("/aidlc/decisions");
  await page.getByRole("link", { name: PLAN }).first().click();
  const card = page.locator('[data-slot="decision-card"][data-variant="g1"]');
  await expect(card.getByRole("heading", { name: "Is this plan right?" })).toBeVisible();
  await card.getByRole("button", { name: "Approve the plan" }).click();
  await expect(card).toHaveCount(0);
  await page.goto("/aidlc/decisions");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("link", { name: PLAN })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("rejecting the finished work needs a reason; with one the request ends and shows it", async ({ browser }) => {
  const { page, errors } = await as(browser, "rina.saputri");
  await open(page, RESULT);
  const card = page.locator('[data-slot="decision-card"][data-variant="g2"]'), why = "The year is still missing on the oldest tasks.";
  await card.getByRole("button", { name: "Reject the work", exact: true }).click();
  await expect(card.getByRole("textbox", { name: "Your note" })).toBeFocused();
  const send = card.getByRole("button", { name: "Send: Reject the work" });
  await expect(send).toHaveAttribute("aria-disabled", "true");
  await card.getByRole("textbox", { name: "Your note" }).fill(why);
  await send.click();
  await expect(card).toHaveCount(0);
  await page.goto(`${new URL(page.url()).pathname}?tab=activity`);
  await page.getByRole("button", { name: /^Final approval: rejected/ }).click();
  await expect(page.getByText(why).first()).toBeVisible();
  expect(errors).toEqual([]);
});
