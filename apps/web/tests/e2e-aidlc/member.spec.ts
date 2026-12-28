import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import { BUN, csrfOf, signIn } from "../e2e/helpers";
import { button, dialog, dialogs, go, main, projectUrl, reload, requestUrl, settled, statusOf, t, test } from "./helpers";
import { PEOPLE } from "./people";

/** A Member asks, follows and approves their own work; a viewer and an outsider may do less. */
const ADMIN_PAGES = ["/users", "/audit/activity", "/audit/auth"];
const ADMIN_API = ["results", "people", "spending", "decisions", "policy", "agents", "kill-history"].map((x) => `/api/aidlc/admin/${x}`);

/** The demo's projects are samples, which take no request; from here on they do (admin.spec.ts ran before), and no agent takes it up. */
test.beforeAll(() => { execFileSync(BUN, ["-e", "const db = new Bun.SQL(process.env.E2E_DB); await db`update aidlc_projects set live = true`; await db.close();"], { env: process.env }); });

async function newRequest(page: Page) {
  await go(page, "/aidlc/requests");
  await button(page, t("bar.new")).click();
  await expect(dialog(page)).toBeVisible();
}
const requestText = (page: Page) => dialog(page).getByRole("textbox", { name: t("req.textLabel") });
const chooseProject = (page: Page) => dialog(page).getByRole("combobox", { name: t("req.project") }).selectOption({ label: "Tasks app" });

test("a new request with an attachment is sent and tops the list", async ({ as }) => {
  const page = await as("member");
  await newRequest(page);
  await chooseProject(page);
  await requestText(page).fill("Show the number of overdue tasks next to the page title, so people see it at once.");
  await dialog(page).locator("input[type=file]").setInputFiles({ name: "overdue-note.md", mimeType: "text/markdown", buffer: Buffer.from("# Overdue count\nShow it next to the title.\n") });
  await expect(dialog(page).getByText("overdue-note.md").first()).toBeVisible();
  await dialog(page).getByRole("button", { name: t("req.continue") }).click();
  await expect(dialog(page).getByRole("textbox", { name: t("req.titleLabel") })).toBeVisible();
  await dialog(page).getByRole("button", { name: t("req.send") }).click();
  await expect(page.getByText(/Request #\d+ sent to Tasks app/).first()).toBeVisible();
  await go(page, "/aidlc/requests");
  const first = main(page).locator("a[href^='/aidlc/requests/']").first();
  await expect(first).toContainText("overdue");
  await go(page, (await first.getAttribute("href"))!);
  await page.getByRole("radio", { name: "Files", exact: true }).click();
  await expect(page.getByText("overdue-note.md").first()).toBeVisible();
});

test("a request of fewer than 20 letters stays on the first step and says why", async ({ as }) => {
  const page = await as("member");
  await newRequest(page);
  await chooseProject(page);
  await requestText(page).fill("too short");
  await dialog(page).getByRole("button", { name: t("req.continue") }).click();
  await expect(page.getByText(t("req.textShort", { min: 20 })).first()).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: t("req.send") })).toHaveCount(0);
});

test("a draft survives closing the dialog and a reload", async ({ as }) => {
  const page = await as("member"), draft = "Draft that must survive closing the dialog and a reload.";
  await newRequest(page);
  await requestText(page).fill(draft);
  await expect(async () => {
    await page.keyboard.press("Escape");
    await expect(dialogs(page)).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await newRequest(page);
  await expect(requestText(page)).toHaveValue(draft);
});

test("a viewer can neither send, decide nor add people", async ({ as }) => {
  const page = await as("viewer"), project = await projectUrl(page), run = await requestUrl(page, "Fix the date format");
  await go(page, run);
  // It waits for a decision, so its choices are there: locked, each with the reason.
  for (const name of ["Approve", "Ask for a fix", "Reject the work"]) await expect(button(page, name)).toBeDisabled();
  await expect(main(page).getByText(t("block.needsRequester")).first()).toBeVisible();
  // The API refuses the same decision, whatever the page shows.
  const id = run.split("/").pop(), { spaceId } = await (await page.request.get(`/api/aidlc/runs/${id}`)).json();
  const at = `/api/spaces/${spaceId}/aidlc/runs/${id}`, sha = (await (await page.request.get(at)).json()).run.reviewSha;
  const answer = await page.request.post(`${at}/decisions`, { headers: { "x-csrf-token": await csrfOf(page) }, data: { gate: "g2", choice: "approve", reason: "", sha } });
  expect(answer.status()).toBe(403);
  expect((await answer.json()).error.message).toContain("cannot decide the final approval"); // for the role, not for the token
  await go(page, project);
  await expect(button(page, t("bar.new"))).toBeDisabled();
  await go(page, `${project}?tab=members`);
  await expect(page.getByRole("button", { name: t("members.add"), exact: true }).and(page.locator(":not([aria-disabled=true]):not(:disabled)"))).toHaveCount(0);
});

test("an outsider gets no content of another project, on the page or from the API", async ({ as }) => {
  const owner = await as("owner"), page = await as("outsider");
  const project = await projectUrl(owner), run = await requestUrl(owner, "Export monthly");
  for (const [url, words, api] of [[project, t("projectPage.notFound"), "projects"], [run, t("run.notFound"), "runs"]] as const) {
    await page.goto(url);
    await expect(main(page).getByText(words).first()).toBeVisible();
    await expect(main(page)).not.toContainText(/Tasks app|Export monthly/);
    expect(await statusOf(page, `/api/aidlc/${api}/${url.split("/").pop()}`)).toBe(404);
  }
});

test("a Member approves the result of their own request", async ({ as }) => {
  const page = await as("member"), run = await requestUrl(page, "Fix the date format");
  await go(page, run);
  await expect(button(page, "Reject the work")).toBeVisible();
  await button(page, "Approve").click();
  await expect(page.getByRole("button", { name: "Reject the work" })).toHaveCount(0);
  await reload(page);
  await expect(page.getByRole("button", { name: "Reject the work" })).toHaveCount(0);
  await go(page, "/aidlc/decisions");
  await expect(main(page).locator(`a[href*="${run}"]`)).toHaveCount(0);
});

test("a search narrows the requests, stays in the address and can be cleared", async ({ as }) => {
  const page = await as("member"), rows = page.locator("main table tbody tr"), search = page.getByRole("textbox", { name: "Search requests" });
  await go(page, "/aidlc/requests?tab=all");
  const all = await rows.count();
  expect(all).toBeGreaterThan(1);
  await search.fill("typo");
  await expect(rows).toHaveCount(1);
  await expect(page).toHaveURL(/q=typo/);
  await reload(page);
  await expect(rows).toHaveCount(1);
  await search.fill("");
  await expect(rows).toHaveCount(all);
});

test("Ctrl+K finds a request and Enter opens it", async ({ as }) => {
  const page = await as("member");
  await go(page, "/aidlc");
  await page.keyboard.press("Control+k");
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.type("Export monthly");
  await expect(dialog(page).getByText("Export monthly report to CSV").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/aidlc\/requests\/[^/]+$/);
  await expect(page.locator("main h1")).toContainText("Export monthly report to CSV");
});

test("the chosen language stays after a reload", async ({ as }) => {
  const page = await as("member"), heading = page.locator("main h1");
  await go(page, "/aidlc");
  await page.getByRole("radio", { name: "ID", exact: true }).click();
  await expect(heading).toContainText("Beranda");
  await reload(page);
  await expect(heading).toContainText("Beranda");
  await page.getByRole("radio", { name: "EN", exact: true }).click();
  await expect(heading).toContainText("Home");
});

test("Activity, Files, Flow and Network of a finished request open with content", async ({ as }) => {
  const page = await as("member");
  await go(page, await requestUrl(page, "Fix typo"));
  for (const name of ["Activity", "Files", "Flow", "Network"]) {
    const tab = page.getByRole("radio", { name, exact: true });
    await tab.click();
    await expect(tab).toBeChecked();
    await settled(page);
    expect((await main(page).innerText()).length, name).toBeGreaterThan(200);
  }
});

test("people, the logs and the Admin API are closed to a Member", async ({ as }) => {
  const page = await as("member");
  for (const url of ADMIN_PAGES) expect((await page.goto(url))!.status(), url).toBe(404);
  await go(page, "/aidlc");
  for (const url of ADMIN_API) expect([403, 404], url).toContain(await statusOf(page, url));
});

test("after signing out the pages ask to sign in again", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL }), page = await context.newPage(); // a session of its own: this one ends
  await signIn(page, PEOPLE.member);
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await go(page, "/aidlc");
  await button(page, /account menu/).click();
  await page.getByRole("menuitem", { name: /sign out/i }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/aidlc");
  await expect(page).toHaveURL(/\/login/);
  await context.close();
});
