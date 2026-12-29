import { expect, type Page } from "@playwright/test";
import { button, dialog, dialogs, go, main, projectUrl, reload, requestUrl, t, test } from "./helpers";

/** A Product Owner decides on requests and runs the project: its rules and its people. */
test("Home changes its period and the bell opens the waiting decisions", async ({ as }) => {
  const page = await as("owner");
  await go(page, "/aidlc");
  for (const name of ["7 days", "30 days", "Today"]) {
    const period = page.getByRole("radio", { name });
    await period.click();
    await expect(period).toBeChecked();
  }
  const bell = button(page, /decisions? waiting for you/);
  await bell.click();
  await expect(bell).toHaveAttribute("aria-expanded", "true");
});

test("who sent a request may answer the AI's question; the answer stays, and the Product Owner reads it", async ({ as }) => {
  const member = await as("member"), page = await as("owner"), run = await requestUrl(page, "Add a due date"), answer = "Yes, overdue first";
  await go(page, run);
  await expect(button(page, answer)).toBeVisible();
  await go(member, run);
  await button(member, answer).click();
  await expect(member.getByRole("button", { name: answer })).toHaveCount(0);
  await reload(page);
  await expect(page.getByRole("button", { name: answer })).toHaveCount(0);
  await page.getByRole("radio", { name: "Activity", exact: true }).click();
  await main(page).getByText("Question answered").first().click();
  await expect(main(page)).toContainText(answer);
});

test("a project rule is saved, and a wrong value is refused", async ({ as }) => {
  const page = await as("owner"), time = page.getByRole("textbox", { name: "Time to decide" });
  await go(page, `${await projectUrl(page)}?tab=settings`);
  await time.fill("12");
  await button(page, t("settings.save")).click();
  await expect(page.getByText(t("settings.saved", { name: "Tasks app" })).first()).toBeVisible();
  await reload(page);
  await expect(time).toHaveValue("12");
  await time.fill("abc");
  await button(page, t("settings.save")).click();
  await expect(time).toHaveAttribute("aria-invalid", "true");
  await reload(page);
  await expect(time).toHaveValue("12");
});

test("whether the design is kept in Figma is saved at once and stays", async ({ as }) => {
  const page = await as("owner"), keep = page.getByRole("switch", { name: t("settings.figma") });
  await go(page, `${await projectUrl(page)}?tab=settings`);
  for (const next of ["true", "false"]) {
    await keep.click();
    await expect(keep).toHaveAttribute("aria-checked", next);
    await reload(page);
    await expect(keep).toHaveAttribute("aria-checked", next);
  }
});

test("Escape closes the list of people only; the dialog and its text stay", async ({ as }) => {
  const page = await as("owner");
  await go(page, `${await projectUrl(page)}?tab=members`);
  await button(page, t("members.add")).click();
  const person = dialog(page).getByRole("combobox", { name: t("members.person") }), option = page.getByRole("option", { name: /Citra Rahma/ }).first();
  await person.pressSequentially("Citra", { delay: 30 });
  await expect(option).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(option).toBeHidden();
  await expect(dialogs(page)).toHaveCount(1);
  await expect(person).toHaveValue("Citra");
  await dialog(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialogs(page)).toHaveCount(0);
});

/** One person's stay in the project; each step needs the one before it. */
test("a person is added, loses a permission, changes role and is removed", async ({ as }) => {
  const page = await as("owner"), name = "Citra Rahma", row = page.locator("main table tr", { hasText: name });
  const menu = async (item: string) => { await button(page, `Actions for ${name}`).click(); await page.getByRole("menuitem", { name: item }).click(); };
  const said = (p: Page, words: string) => expect(p.getByText(words).first()).toBeVisible();
  await go(page, `${await projectUrl(page)}?tab=members`);

  await test.step("add", async () => {
    await button(page, t("members.add")).click();
    await dialog(page).getByRole("combobox", { name: t("members.person") }).fill(name);
    await page.getByRole("option", { name: new RegExp(name) }).first().click();
    await dialog(page).getByRole("radio", { name: "Member" }).check({ force: true });
    await dialog(page).getByRole("button", { name: t("members.add") }).click();
    await said(page, t("members.added", { name }));
    await reload(page);
    await expect(row).toBeVisible();
  });
  await test.step("change a permission", async () => {
    const own = dialog(page).getByRole("switch", { name: t("members.col.canApproveOwn") });
    await menu(t("members.changePerms"));
    const next = (await own.getAttribute("aria-checked")) === "true" ? "false" : "true";
    await own.click();
    await dialog(page).getByRole("button", { name: t("members.savePerms") }).click();
    await said(page, t("members.permsSaved", { name }));
    await reload(page);
    await menu(t("members.changePerms"));
    await expect(own).toHaveAttribute("aria-checked", next);
  });
  await test.step("change the role", async () => {
    await reload(page);
    await menu("Change role");
    await dialog(page).getByRole("radio", { name: "Product Owner" }).check({ force: true });
    await dialog(page).getByRole("button", { name: t("members.saveRoles") }).click();
    await said(page, t("members.rolesSaved", { name }));
    await reload(page);
    await expect(row).toContainText("Product Owner");
  });
  await test.step("remove", async () => {
    await menu(t("members.remove"));
    await dialog(page).getByRole("button", { name: /remove/i }).last().click();
    await said(page, t("members.removed", { name }));
    await reload(page);
    await expect(row).toHaveCount(0);
  });
});
