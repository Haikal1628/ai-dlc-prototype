import { expect } from "@playwright/test";
import { button, dialog, dialogs, go, main, reload, t, test } from "./helpers";

/** The stop of all AI work touches every project, so its file runs last (one worker, files by name). */
const REASON = "A test of the stop.";

test("Stop all AI work: needs a reason, reaches everyone, and only an Admin ends it", async ({ as }) => {
  const admin = await as("admin"), member = await as("member");
  await go(admin, "/aidlc/admin/policy");

  await test.step("no reason, no stop", async () => {
    await button(admin, "Stop all AI work").click();
    await expect(dialog(admin).getByRole("slider")).toBeDisabled();
  });
  await test.step("stopped: a Member reads the reason and has no way to end it", async () => {
    await dialog(admin).getByRole("textbox", { name: t("side.kill.reason") }).fill(REASON);
    await dialog(admin).getByRole("slider").focus();
    await admin.keyboard.press("End");
    await expect(admin.getByText(t("side.kill.done")).first()).toBeVisible();
    await go(member, "/aidlc");
    await expect(member.getByText(REASON).first()).toBeVisible();
    await expect(member.getByRole("button", { name: /^Turn on/ })).toHaveCount(0);
  });
  await test.step("a new request is told that it waits", async () => {
    await go(member, "/aidlc/requests");
    await button(member, t("bar.new")).click();
    await dialog(member).getByRole("combobox", { name: t("req.project") }).selectOption({ label: "Invoice portal" });
    await dialog(member).getByRole("textbox", { name: t("req.textLabel") }).fill("Show the invoice due date in the list so nobody misses a payment.");
    await dialog(member).getByRole("button", { name: t("req.continue") }).click();
    await expect(member.getByText(t("req.when.stopped")).first()).toBeVisible();
  });
  await test.step("on again, for the Member too", async () => {
    await reload(admin);
    await button(admin, t("admin.kill.turnOn")).click();
    const off = admin.getByText(/Kill switch: off/).first();
    await expect(off.or(dialogs(admin).last()).first()).toBeVisible();
    if (await dialogs(admin).count()) {
      const why = dialog(admin).getByRole("textbox");
      if (await why.count()) await why.first().fill("The test is over.");
      await dialog(admin).getByRole("button", { name: /turn|start/i }).last().click();
    }
    await expect(off).toBeVisible();
    await go(member, "/aidlc");
    await expect(member.getByText(REASON)).toHaveCount(0);
  });
  await test.step("the history has the stop and the start", async () => {
    await go(admin, "/aidlc/admin/kill-history");
    await expect(main(admin).locator("table tbody tr")).toHaveCount(2);
    await expect(main(admin).locator("table")).toContainText(REASON);
  });
});
