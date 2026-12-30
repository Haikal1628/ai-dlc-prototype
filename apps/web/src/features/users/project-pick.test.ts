// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@starterkit/ui/ui/tooltip";
import { ApiError } from "@/lib/client/api";
import { joinable } from "./project-pick";
import { CreateUser } from "./user-form";

const m = vi.hoisted(() => ({ api: vi.fn(), ok: vi.fn(), bad: vi.fn(), push: vi.fn() }));
vi.mock("@starterkit/ui/ui/toast", () => ({ toast: Object.assign(m.ok, { error: m.bad }) }));
vi.mock("@/lib/client/api", async (own) => ({ ...(await own<object>()), api: m.api }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => ({ user: { id: "me", roles: ["Admin"] }, grantablePermissions: [], starter: false }) }));
vi.mock("@/lib/client/use-leave-guard", () => ({ useLeaveGuard: () => ({ leaving: false }) }));
vi.mock("@/components/shell/page-header", () => ({ PageHeader: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push, refresh() {}, back() {} }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const project = (name: string, roles: string[], archived = false) => ({ id: `p-${name}`, spaceId: `s-${name}`, name, roles, archived });
const PROJECTS = [project("Tasks", ["Admin"]), project("Mine", ["Owner"]), project("Watched", ["Member"]), project("Old", ["Admin"], true)];
let root: Root, member: () => Promise<unknown>;
const el = <T extends Element>(q: string) => document.querySelector<T>(q)!;
const sent = (method: string) => m.api.mock.calls.filter(([, o]) => (o as RequestInit | undefined)?.method === method).map(([url, o]) => [url, JSON.parse((o as { body: string }).body)]);
async function type(q: string, value: string) {
  const x = el<HTMLInputElement | HTMLSelectElement>(q), proto = x instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(x, value); x.dispatchEvent(new Event(x instanceof HTMLSelectElement ? "change" : "input", { bubbles: true })); });
}
const click = (q: string) => act(async () => el<HTMLElement>(q).click());
async function send() {
  await type("#u-name", "Tika"); await type("#u-username", "tika"); await type("#u-email", "tika@example.com");
  await click('input[name="u-method"][value="invite"]');
  await click('button[type="submit"]');
  await vi.waitFor(() => expect(m.push).toHaveBeenCalledWith("/users/new-id"));
}

beforeEach(async () => {
  for (const f of Object.values(m)) f.mockReset();
  member = async () => ({});
  m.api.mockImplementation(async (url: string, o?: RequestInit) => o?.method === "POST" ? { id: "new-id", name: "Tika" } : o?.method === "PUT" ? member() : url === "/api/aidlc/home" ? { projects: PROJECTS } : { items: [], total: 0 });
  const box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(h(QueryClientProvider, { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) }, h(TooltipProvider, null, h(CreateUser)))));
  await vi.waitFor(async () => { await act(async () => undefined); expect(el<HTMLSelectElement>("#u-project").disabled).toBe(false); });
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; });

describe("New user joins a project at once (PRD 1.41)", () => {
  it("offers only projects whose members the viewer may change", () => {
    expect(joinable(PROJECTS as never).map((p) => p.name)).toEqual(["Tasks", "Mine"]);
    expect([...el<HTMLSelectElement>("#u-project").options].map((o) => o.text)).toEqual(["Not in a project yet", "Tasks", "Mine"]);
  });
  it("creates the account, then adds it as a Member unless Product Owner is picked", async () => {
    await type("#u-project", "s-Tasks");
    expect(el<HTMLInputElement>('input[name="u-project-role"][value="aidlc_member"]').checked).toBe(true);
    await click('input[name="u-project-role"][value="aidlc_owner"]');
    await send();
    expect(sent("POST")).toEqual([["/api/users", { name: "Tika", username: "tika", email: "tika@example.com", roles: [], isActive: true, isLdap: false, invite: true }]]);
    expect(sent("PUT")).toEqual([["/api/spaces/s-Tasks/members/new-id", { roles: ["aidlc_owner"] }]]);
    expect(m.ok.mock.calls[0]![0]).toBe("Created Tika and added them to Tasks.");
  });
  it("no project picked: only the account", async () => {
    await send();
    expect(sent("PUT")).toEqual([]);
    expect(m.ok.mock.calls[0]![0]).toBe("Created Tika.");
  });
  it("an Admin is asked for no project, and one picked before is not sent", async () => {
    await type("#u-project", "s-Tasks");
    await click('[role="switch"]');
    expect(el("#u-project")).toBeNull();
    await send();
    expect(sent("PUT")).toEqual([]);
  });
  it("the project refuses: the account stays, is made once, and the message says where to add them", async () => {
    member = async () => { throw new ApiError(403, "forbidden", "No."); };
    await type("#u-project", "s-Mine");
    await send();
    expect(sent("POST")).toHaveLength(1);
    expect(m.ok).not.toHaveBeenCalled();
    expect(m.bad.mock.calls[0]![0]).toBe("Created Tika, but couldn't add them to Mine. Add them in the project's Members tab.");
  });
});
