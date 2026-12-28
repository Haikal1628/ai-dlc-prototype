import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { chromium, type FullConfig } from "@playwright/test";
import { SCRATCH } from "../e2e/global-setup";
import { signIn } from "../e2e/helpers";
import { PEOPLE, type Role, stateOf } from "./people";

/** One sign-in per account for the whole run: the sign-in rate limit allows 10 per minute per client. */
export default async function globalSetup(config: FullConfig) {
  mkdirSync(SCRATCH, { recursive: true });
  // The folder of the project admin.spec.ts makes, left by the run before: its name would be taken.
  rmSync(path.join(SCRATCH, "aidlc-projects", "fictional-app"), { recursive: true, force: true });
  const browser = await chromium.launch();
  for (const role of Object.keys(PEOPLE) as Role[]) {
    const context = await browser.newContext({ baseURL: config.projects[0]!.use.baseURL });
    const page = await context.newPage();
    await signIn(page, PEOPLE[role]);
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
    await context.storageState({ path: stateOf(role) });
    await context.close();
  }
  await browser.close();
}
