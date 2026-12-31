// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReleaseBlock } from "@starterkit/shared/aidlc/deploy";
import { inApp } from "./render.test-util";

/** Why the last release did not start (PRD 19.6): the other project by name, linked only for someone who can open it. */
const calls = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { ReleaseHold } = await import("./release-hold");

let root: Root | undefined;
beforeEach(() => { calls.api.mockReset(); calls.api.mockResolvedValue({ projects: [{ id: "p-1" }] }); });
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });
async function show(block: ReleaseBlock, lang: "en" | "id" = "en", keysHref?: string) {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(ReleaseHold, { block, keysHref }), lang)));
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return el;
}
const at = "http://127.0.0.1:13707/";

describe("why a release did not start", () => {
  it("names the project whose live app has the address and leads to where it is turned off", async () => {
    const el = await show({ kind: "address", address: at, project: { id: "p-1", name: "lapak-kerja" } }, "id");
    expect(el.textContent).toContain("Alamat ini dipakai lapak-kerja");
    expect(el.textContent).toContain(at);
    expect(el.textContent).toContain("Tidak ada yang berubah di production.");
    expect(el.querySelector("a")!.getAttribute("href")).toBe("/aidlc/projects/p-1");
  });
  it("someone who can't open that project is told whom to ask, without a link that ends nowhere", async () => {
    const el = await show({ kind: "address", address: at, project: { id: "p-2", name: "lapak-kerja" } });
    expect(el.textContent).toContain("Ask lapak-kerja's Product Owner or an Admin to turn it off");
    expect(el.querySelector("a")).toBeNull();
  });
  it("another program, or the keys by name with the way to fill them in", async () => {
    expect((await show({ kind: "address", address: at })).textContent).toContain("Another program on this computer uses this address");
    await act(async () => root!.unmount());
    const el = await show({ kind: "keys", keys: ["DEPLOY_TOKEN", "API_KEY"] }, "en", "/aidlc/projects/p?tab=settings#deploy-keys");
    expect(el.textContent).toContain("These deploy keys are not set: DEPLOY_TOKEN, API_KEY");
    expect(el.querySelector("a")!.getAttribute("href")).toBe("/aidlc/projects/p?tab=settings#deploy-keys");
  });
});
