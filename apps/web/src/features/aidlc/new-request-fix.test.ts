// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inApp } from "./components/render.test-util";
import { NewRequestDialog } from "./new-request-dialog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", roles: [] } }) }));
vi.mock("./use-aidlc", () => ({ useAidlcMemberFaces: () => ({ data: { items: [] } }), useAidlcPartMatch: () => ({ data: undefined }), useAidlcProject: () => ({ data: {} }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });

describe("a fix request after a rollback (PRD 8.6)", () => {
  it("opens on the run's project with the words to start from, and closes without asking while they are unchanged", async () => {
    const onClose = vi.fn(), el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
    const text = "Fix: greeting\nEarlier request: http://localhost/aidlc/requests/r1\nWhat should work this time: ";
    await act(async () => root!.render(inApp(h(NewRequestDialog, { projects: [{ id: "p1", spaceId: "s1", name: "Tasks app", decidesOwn: true }], initial: "p1", initialText: text, onClose }))));
    expect(document.querySelector("textarea")!.value).toBe(text);
    expect(document.querySelector("select")!.value).toBe("p1");
    await act(async () => { document.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
