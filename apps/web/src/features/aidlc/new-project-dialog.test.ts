// @vitest-environment happy-dom
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type LocationProblem, problemText } from "@starterkit/shared/aidlc/new-project";
import { ApiError } from "@/lib/client/api";
import { inApp } from "./components/render.test-util";
import { NewProjectDialog } from "./new-project-dialog";

const calls = vi.hoisted(() => ({ api: vi.fn(), ok: vi.fn(), push: vi.fn(), close: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: calls.push }) }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: { success: calls.ok, error: vi.fn() } }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: calls.api }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
beforeEach(() => { vi.clearAllMocks(); calls.api.mockResolvedValue({ spaceId: "s", project: { id: "p 1", name: "Tasks" } }); const box = document.createElement("div"); document.body.append(box); root = createRoot(box); });
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });
const open = (o: { githubPush?: boolean; lang?: "en" | "id" } = {}) => act(async () => root.render(inApp(h(NewProjectDialog, { root: "D:/projects", githubPush: o.githubPush ?? false, onClose: calls.close }), o.lang)));
const text = () => document.querySelector('[role="dialog"]')!.textContent;
const field = (n: "name" | "location") => document.querySelector<HTMLInputElement>(`input[id$="-${n}"]`)!;
const type = (n: "name" | "location", v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(n), v);
  field(n).dispatchEvent(new Event("input", { bubbles: true }));
});
const idea = () => document.querySelector<HTMLTextAreaElement>('textarea[id$="-idea"]')!;
const tell = (v: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(idea(), v);
  idea().dispatchEvent(new Event("input", { bubbles: true }));
});
/** The other kind of project: its code is there already. */
const existing = () => act(async () => document.querySelectorAll<HTMLButtonElement>('[role="dialog"] [role="radio"]')[1]!.click());
const IDEA = "Patients queue from their phone.";
const button = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
/** Create, and the frame in which the focus moves. */
const create = () => act(async () => { button().click(); await new Promise((r) => setTimeout(r, 40)); });
/** What a screen reader reads with the field. */
const said = (n: "name" | "location") => (field(n).getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
const refuse = (status: number, code: string, key: LocationProblem, vars = {}) => calls.api.mockRejectedValueOnce(new ApiError(status, code, problemText(key, vars)));
const REPO = "https://github.com/new-order-aidlc/shop";

describe("Create project", () => {
  it("a new app: sends its name and idea, says its plan is being made and opens Planning", async () => {
    await open();
    expect(text()).toContain("Next, the AI writes its plan. No code is written until you approve it.");
    await type("name", "  Tasks  ");
    await tell(` ${IDEA} `);
    await create();
    expect(calls.api.mock.calls).toEqual([["/api/aidlc/projects", { method: "POST", body: JSON.stringify({ name: "Tasks", location: null, idea: IDEA }) }]]);
    expect(calls.ok).toHaveBeenCalledWith("Tasks is created. The AI is making its plan.");
    expect(calls.close).toHaveBeenCalledOnce();
    expect(calls.push).toHaveBeenCalledWith("/aidlc/plans");
  });

  it("a second press while it is being made sends nothing more, and the dialog stays until the answer", async () => {
    let answer!: (x: unknown) => void;
    calls.api.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    await open();
    await type("name", "Tasks");
    await tell(IDEA);
    await create();
    expect(button().getAttribute("aria-busy")).toBe("true");
    await create();
    await act(async () => { document.querySelector('[role="dialog"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(calls.api).toHaveBeenCalledOnce();
    expect(calls.close).not.toHaveBeenCalled();
    await act(async () => answer({ spaceId: "s", project: { id: "p", name: "Tasks" } }));
    expect(calls.close).toHaveBeenCalledOnce();
  });

  it("without a name, an idea or a location it asks for them, with the focus there, and sends nothing", async () => {
    await open();
    await create();
    expect(said("name")).toContain("Enter the project's name.");
    expect(document.activeElement).toBe(field("name"));
    await type("name", "Tasks");
    await tell("An app.");
    await create();
    expect(document.getElementById(idea().getAttribute("aria-describedby")!.split(" ")[0]!)?.textContent).toContain("Write at least 20 characters");
    expect(document.activeElement).toBe(idea());
    await existing();
    await create();
    expect(said("location")).toContain("Enter a folder on this computer or a GitHub address.");
    expect(document.activeElement).toBe(field("location"));
    await type("location", "work/my-app");
    await create();
    expect(said("location")).toContain("Enter the folder's full path, like D:/work/my-app.");
    expect(calls.api).not.toHaveBeenCalled();
  });
});

describe("a project from code that is there already", () => {
  it("says what the location was read as, sends it as typed and stays on the list", async () => {
    await open();
    await type("name", "Shop");
    await existing();
    await type("location", " D:/work/my-app ");
    expect(said("location")).toContain("Folder on this computer");
    await create();
    expect(JSON.parse((calls.api.mock.calls[0]![1] as { body: string }).body)).toEqual({ name: "Shop", location: "D:/work/my-app" });
    expect(calls.ok).toHaveBeenCalledWith("Tasks is being set up. It takes requests as soon as it is ready.");
    expect(calls.push).not.toHaveBeenCalled();
  });

  it.each([
    ["the server sends", true, REPO, "Each approved request is added to main and sent to this repository."],
    ["sending is turned off", false, REPO, "sending it to GitHub is turned off on this server."],
    ["the sign-in is for another owner", true, "https://github.com/someone/shop", "this computer sends only to GitHub repositories of new-order-aidlc."],
  ])("GitHub, %s: says beforehand what will change there", async (_what, githubPush, address, words) => {
    await open({ githubPush });
    await existing();
    await type("location", address);
    expect(text()).toContain(words);
    expect(text()).toContain("If this repository is empty, its design is kept in Figma. You can turn that off in the project's Settings.");
  });

  it("a refusal stands under the field it is about, with the focus there, and goes once that field changes", async () => {
    await open({ lang: "id" });
    await type("name", "Shop");
    await existing();
    await type("location", REPO);
    refuse(409, "duplicate", "nameTaken");
    await create();
    expect(said("name")).toContain("Sudah ada project dengan nama ini yang punya folder. Pilih nama lain.");
    expect(document.activeElement).toBe(field("name"));
    await type("name", "Shop 2");
    expect(said("name")).not.toContain("Sudah ada project");
    refuse(400, "bad_request", "githubUnread", { owner: "new-order-aidlc" });
    await create();
    expect(said("location")).toContain("Komputer ini tidak bisa membaca repository GitHub itu.");
    expect(document.activeElement).toBe(field("location"));
    // Nothing was made: it can be sent again.
    await create();
    expect(calls.close).toHaveBeenCalledOnce();
  });

  it("a server that doesn't answer is said at the bottom of the dialog, which keeps what was typed", async () => {
    await open();
    await type("name", "Shop");
    await tell(IDEA);
    calls.api.mockRejectedValueOnce(new Error("no answer"));
    await create();
    expect(document.querySelector('[role="dialog"] [role="alert"]')!.textContent).toBe("The server can't be reached. Check your connection, then try again.");
    expect([field("name").value, idea().value, calls.close.mock.calls.length]).toEqual(["Shop", IDEA, 0]);
  });
});

it("a new app may say what it is built with, asked once for its whole plan; code that is there is not asked", async () => {
  await open();
  await type("name", "Clinic");
  await tell(IDEA);
  await act(async () => {
    const kind = document.querySelector<HTMLSelectElement>('select[id$="-build"]')!;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(kind, "flutter");
    kind.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await create();
  expect(JSON.parse((calls.api.mock.calls[0]![1] as { body: string }).body)).toEqual({ name: "Clinic", location: null, idea: IDEA, buildWith: "flutter" });
  await existing();
  expect(document.querySelector('select[id$="-build"]')).toBeNull();
});
