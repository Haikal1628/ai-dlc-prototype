// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { inApp } from "./components/render.test-util";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
const { NewProjectDialog } = await import("./new-project-dialog");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });

it("New project says which agents will work and which stay off until somebody turns them on", async () => {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(inApp(h(NewProjectDialog, { root: "D:/projects", githubPush: false, onClose: () => {} }))));
  const text = document.querySelector('[role="dialog"]')!.textContent;
  expect(text).toContain("System Analyst, Software Engineer, and QA Engineer work on its requests.");
  expect(text).toContain("Solution Architect, UI/UX Designer, and Security Engineer stay off until you turn them on in the project's Settings.");
});
