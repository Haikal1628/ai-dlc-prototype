import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/**
 * AI-DLC as it is deployed (starter modules off): what a Member, a Product Owner, an Admin, a viewer and an outsider do,
 * each result read again after a reload or from another account. tests/e2e/aidlc.spec.ts opens every page and decides;
 * this suite changes rules, people and projects and stops all AI work, so it has a run and a fresh database of its own.
 * Servers, ports and database are those of playwright.config.ts: the two never run at the same time. AIDLC_LIVE is off
 * there, so no agent works and nothing costs money.
 */
type Server = { env: Record<string, string> };
const [api, web] = base.webServer as unknown as [Server, Server];
const { STARTER_MODULES: _kit, ...product } = web.env;

export default defineConfig({
  ...base,
  testDir: "tests/e2e-aidlc",
  testIgnore: [],
  globalSetup: "./tests/e2e-aidlc/global-setup.ts",
  projects: [{ name: "aidlc", use: { viewport: { width: 1440, height: 900 } } }],
  webServer: [api, { ...web, env: product }] as unknown as typeof base.webServer,
});
