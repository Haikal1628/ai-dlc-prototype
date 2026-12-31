// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { triage } from "@starterkit/shared/aidlc/triage";
import { getT } from "../i18n";
import { titleFrom } from "../new-request-model";
import { inApp } from "./render.test-util";

const P = "0190a0b0-0000-7000-8000-000000000001", OTHER = "0190a0b0-0000-7000-8000-000000000002";
const project = (id: string, canRequest = true) => ({ id, spaceId: `space-${id}`, name: id === P ? "Tasks app" : "Shop", live: true, canRequest, archived: false, setup: "ready", decidesOwn: true, roles: ["Member"] });
let projects = [project(P), project(OTHER)];
vi.mock("next/navigation", () => ({ usePathname: () => "/aidlc/requests/r1", useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", roles: [] } }) }));
vi.mock("@/lib/client/prefs-context", async (real) => ({ ...(await real<object>()), usePrefs: () => ({ prefs: { project: OTHER }, update: () => undefined }) }));
vi.mock("../use-aidlc-home", () => ({ useAidlcHomeData: () => ({ data: { projects } }) }));
vi.mock("../use-aidlc", () => ({ useAidlcMemberFaces: () => ({ data: { items: [] } }), useAidlcPartMatch: () => ({ data: undefined }), useAidlcProject: () => ({ data: {} }) }));
const { NoDeploy } = await import("./no-deploy");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; projects = [project(P), project(OTHER)]; });
async function shown() {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(inApp(h(NoDeploy, { project: P }))));
  return document.querySelector("button")!;
}

describe("a project with no deploy set up (PRD 8.6, kontrak G3 section 9)", () => {
  it("Set up deploy opens New request on this project, whatever project the bar shows, with the words filled in", async () => {
    const button = await shown();
    expect(button.textContent).toBe("Set up deploy");
    await act(async () => { button.click(); });
    await vi.waitFor(() => { if (!document.querySelector('[role="dialog"]')) throw new Error("not open yet"); }, { timeout: 30_000 });
    expect(document.querySelector("select")!.value).toBe(P);
    expect(document.querySelector("textarea")!.value).toBe(getT("en")("run.deployText"));
  }, 60_000);

  it("someone who may not send requests here reads why, and nothing opens", async () => {
    projects = [project(P, false), project(OTHER)];
    const button = await shown(), why = document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent;
    expect(why).toBe(getT("en")("bar.newNotAllowed"));
    await act(async () => { button.click(); await new Promise((r) => setTimeout(r, 50)); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  }, 60_000);

  it.each([["en", "Set up deploy for this project"], ["id", "Siapkan deploy untuk project ini"]] as const)("the words in %s make the request the PRD names: its title, the full path, room to add to them", (lang, title) => {
    const text = getT(lang)("run.deployText");
    expect(titleFrom(text)).toBe(title);
    // Deploy settings always take the full path, so the plan is approved before anything is written.
    expect(triage(title, text)).toMatchObject({ path: "full", risk: "High", rule: expect.stringContaining('mentions "deploy"') });
    expect(text.length).toBeGreaterThan(20);
    expect(text.length).toBeLessThan(1_000);
  });
});
