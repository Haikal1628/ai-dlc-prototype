// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inApp } from "./components/render.test-util";

const SAMPLE = "0190a0b0-0000-7000-8000-000000000001", MINE = "0190a0b0-0000-7000-8000-000000000002";
const project = (id: string, live: boolean) => ({ id, spaceId: "s", name: live ? "Shop" : "Sample shop", live, canRequest: true, archived: false, setup: "ready", decidesOwn: true });
let path = "/aidlc", projects = [project(SAMPLE, false), project(MINE, true)];
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", roles: [] } }) }));
vi.mock("@/lib/client/prefs-context", async (real) => ({ ...(await real<object>()), usePrefs: () => ({ prefs: {}, update: () => undefined }) }));
vi.mock("./use-aidlc-home", () => ({ useAidlcHomeData: () => ({ data: { projects } }) }));
const { NewRequest } = await import("./top-bar");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; document.body.innerHTML = ""; });
/** The button on the page at `at`: what it says is in the way, and whether pressing it opens the request. */
async function press(at: string, rows: typeof projects) {
  await act(async () => root?.unmount());
  document.body.innerHTML = ""; path = at; projects = rows;
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root!.render(inApp(h(NewRequest))));
  const button = document.querySelector("button")!, why = document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent ?? null;
  await act(async () => { button.click(); await new Promise((r) => setTimeout(r, 50)); });
  return { why, opened: await vi.waitFor(() => { const d = document.querySelector('[role="dialog"]'); if (!d && !why) throw new Error("not open yet"); return !!d; }, { timeout: 30_000 }) };
}

describe("New request and sample projects", () => {
  it("on a sample project's page, or with nothing but samples, it says why and opens nothing; elsewhere it opens", async () => {
    const both = [project(SAMPLE, false), project(MINE, true)];
    expect(await press(`/aidlc/projects/${SAMPLE}`, both)).toEqual({ why: "This is a sample project: no AI works in it. Send the request in another project.", opened: false });
    expect(await press("/aidlc", [both[0]!])).toEqual({ why: "You only have sample projects, and no AI works in them. Create a project first, or ask an Admin to add you to one.", opened: false });
    expect(await press(`/aidlc/projects/${MINE}`, both)).toEqual({ why: null, opened: true });
  }, 60_000);
});
