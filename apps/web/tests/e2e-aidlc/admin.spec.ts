import { type Browser, expect } from "@playwright/test";
import { signIn } from "../e2e/helpers";
import { button, dialog, dialogs, downloaded, go, main, reload, requestUrl, settled, t, test } from "./helpers";

/** An app Admin: the base rules, the AI helpers, people, insights and the audit. */
const FIXES = "If the automatic tests find a problem, the AI may try to fix it";

test("a paused request is the Admin's: the Owner is told, the Admin starts it again", async ({ as }) => {
  const owner = await as("owner"), page = await as("admin"), run = await requestUrl(page, "Fix the sort order"), resume = { name: t("parked.go"), exact: true };
  await go(owner, run);
  await expect(main(owner).getByText("This needs an Admin.").first()).toBeVisible();
  await expect(owner.getByRole("button", resume)).toHaveCount(0);
  await go(page, run);
  await main(page).getByRole("radio", { name: new RegExp(`^${t("choice.parked.resume")}`) }).first().check({ force: true });
  await page.getByRole("button", resume).click();
  // It goes on, and the worker finds a sample: no agent works on it, so it is paused again, now with that as the reason.
  const sample = page.getByText(/This project is not live, so no agent works on it/).first();
  await expect(sample).toBeAttached({ timeout: 20_000 });
  await reload(page);
  await expect(sample).toBeAttached();
});

test("a base rule is saved, and a wrong value is refused", async ({ as }) => {
  const page = await as("admin"), fixes = page.getByRole("textbox", { name: FIXES });
  await go(page, "/aidlc/admin/policy");
  await fixes.fill("3");
  await button(page, t("admin.rules.save")).click();
  await expect(page.getByText(t("admin.rules.saved")).first()).toBeVisible();
  await reload(page);
  await expect(fixes).toHaveValue("3");
  await fixes.fill("-5");
  await button(page, t("admin.rules.save")).click();
  await expect(fixes).toHaveAttribute("aria-invalid", "true");
  await reload(page);
  await expect(fixes).toHaveValue("3");
});

test("an area that needs a plan is added", async ({ as }) => {
  const page = await as("admin");
  await go(page, "/aidlc/admin/policy");
  await button(page, t("admin.rules.area.add")).click();
  await page.getByRole("textbox", { name: t("admin.rules.area.name") }).fill("Reports");
  await page.getByRole("textbox", { name: t("admin.rules.area.paths") }).fill("reports/");
  await main(page).getByRole("button", { name: /^Add( area)?$/ }).first().click();
  await button(page, t("admin.rules.save")).click();
  await expect(page.getByText(t("admin.rules.saved")).first()).toBeVisible();
  await reload(page);
  await expect(page.locator("main form").getByText("reports/").first()).toBeVisible();
});

test("an AI helper is turned off and on again for every project", async ({ as }) => {
  const page = await as("admin"), helper = page.getByRole("switch", { name: "Use the Security Engineer in every project" });
  await go(page, "/aidlc/admin/agents");
  for (const on of ["false", "true"]) {
    const saved = page.waitForResponse((r) => r.request().method() !== "GET" && r.url().includes("/api/aidlc/admin/agents"));
    await helper.click();
    expect((await saved).ok()).toBe(true);
    await reload(page);
    await expect(helper).toHaveAttribute("aria-checked", on);
  }
});

test("a person may create projects, until the Admin takes it back", async ({ as }) => {
  const page = await as("admin"), name = "Citra Utama", may = page.getByRole("switch", { name: `${name} can create projects` });
  await go(page, "/users");
  await may.click();
  await expect(page.getByText(t("admin.creator.turnedOn", { name })).first()).toBeVisible();
  await reload(page);
  await expect(may).toHaveAttribute("aria-checked", "true");
  await may.click();
  await expect(page.getByText(t("admin.creator.turnedOff", { name })).first()).toBeVisible();
  await reload(page);
  await expect(may).toHaveAttribute("aria-checked", "false");
});

/** A fictional person; signs in on a browser of their own. */
const GUEST = { name: "Test Person", login: "test.person", email: "test.person@example.com", password: "Fictional-Test-2026!" };
async function guestSignsIn(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({ baseURL }), page = await context.newPage();
  await signIn(page, GUEST.login, GUEST.password);
  return { page, close: () => context.close() };
}

test("a new person can sign in, a turned-off account cannot, and the activity log has both", async ({ as, browser, baseURL }) => {
  const page = await as("admin");
  await test.step("add the person", async () => {
    await go(page, "/users/new");
    for (const [label, value] of [["Name", GUEST.name], ["Username", GUEST.login], ["Email", GUEST.email]] as const) await page.getByRole("textbox", { name: label, exact: true }).fill(value);
    await page.locator("main input[type=password]").first().fill(GUEST.password);
    await page.locator("main form button[type=submit]").click();
    await page.waitForURL((u) => !u.pathname.endsWith("/new"));
    await go(page, `/users?q=${GUEST.login}`);
    await expect(page.locator("main table")).toContainText(GUEST.name);
  });
  await test.step("they sign in and are asked for a password of their own", async () => {
    const guest = await guestSignsIn(browser, baseURL);
    await expect(guest.page).toHaveURL(/\/me\/security/);
    await guest.close();
  });
  await test.step("turn the account off", async () => {
    await button(page, `Actions for ${GUEST.name}`).click();
    await page.getByRole("menuitem", { name: "Turn off account" }).click();
    await dialog(page).getByRole("button", { name: /turn off/i }).last().click();
    await expect(dialogs(page)).toHaveCount(0);
    await reload(page);
    await expect(page.locator("main table")).toContainText(/Inactive|Turned off/i);
    const guest = await guestSignsIn(browser, baseURL);
    await expect(guest.page.locator("form [role=alert], main [role=alert]").first()).toBeVisible();
    await expect(guest.page).toHaveURL(/\/login/);
    await guest.close();
  });
  await test.step("both logs tell it", async () => {
    await go(page, "/audit/activity");
    await expect(main(page)).toContainText(GUEST.name);
    await go(page, "/audit/auth");
    await expect(main(page)).toContainText(GUEST.login);
  });
});

test("Results keep their period and project after a reload", async ({ as }) => {
  const page = await as("admin"), project = page.getByRole("radio", { name: "Tasks app" }).first();
  await go(page, "/aidlc/admin/metrics");
  for (const name of ["Last 7 days", "Last 90 days", "Last 30 days"]) {
    await page.getByRole("radio", { name }).click();
    await expect(page.getByRole("radio", { name })).toBeChecked();
    await settled(page);
  }
  await project.click();
  await page.waitForURL((u) => u.searchParams.has("project"));
  await reload(page);
  await expect(project).toBeChecked();
});

test("Spending shows a table and exports it", async ({ as }) => {
  const page = await as("admin");
  await go(page, "/aidlc/admin/costs");
  await page.getByRole("radio", { name: "Table" }).first().click();
  await expect(page.locator("main table").first()).toBeVisible();
  const csv = await downloaded(page, () => button(page, "Export CSV").click());
  expect(csv.trim().split("\n").length).toBeGreaterThanOrEqual(2);
  expect(csv).toMatch(/avatars/i);
});

test("Audit finds one decision, shows it whole and exports the list", async ({ as }) => {
  const page = await as("admin"), rows = page.locator("main table tbody tr");
  await go(page, "/aidlc/admin/audit");
  const csv = await downloaded(page, () => button(page, "Export CSV").click());
  expect(csv.trim().split("\n").length).toBeGreaterThanOrEqual(4);
  await page.getByRole("textbox", { name: "Search decisions" }).fill("archive");
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole("button").last().click();
  await expect(dialog(page)).toContainText(/still says Archive/);
});

test("a check of the QA result is kept", async ({ as }) => {
  const page = await as("admin");
  const review = async () => { await button(page, "More actions").click(); await page.getByRole("menuitem", { name: t("review.menu") }).click(); };
  await go(page, await requestUrl(page, "Fix typo"));
  await review();
  await dialog(page).getByRole("radio", { name: new RegExp(`^${t("review.found.confirmed")}`) }).check({ force: true });
  const choices = dialog(page).locator("input[type=radio]");
  await choices.nth((await choices.count()) - 2).check({ force: true });
  await dialog(page).getByRole("button", { name: t("review.submit") }).click();
  await expect(page.getByText(/Check saved/).first()).toBeVisible();
  await reload(page);
  await review();
  await expect(page.getByText(t("review.mine.confirmed")).first()).toBeVisible();
});

test("a new project is in the list", async ({ as }) => {
  const page = await as("admin"), name = "Fictional app";
  await go(page, "/aidlc/projects");
  await button(page, t("projects.new")).click();
  await dialog(page).getByRole("textbox", { name: t("newProject.name") }).fill(name);
  await dialog(page).getByRole("textbox", { name: t("newProject.idea") }).fill("A small list of what is left in the shop.");
  await dialog(page).getByRole("button", { name: t("newProject.create") }).click();
  await expect(page.getByText(t("newProject.createdApp", { name })).first()).toBeVisible({ timeout: 20_000 }); // it makes a real folder with git
  await go(page, "/aidlc/projects");
  await expect(main(page).getByText(name).first()).toBeVisible();
});
