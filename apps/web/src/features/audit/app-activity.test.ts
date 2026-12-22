import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";
import { AppActivityNav, useAppActivity } from "./app-activity";

const auth = vi.hoisted(() => ({ value: { perms: new Set<string>(), starter: false } }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => auth.value }));
vi.mock("next/navigation", () => ({ usePathname: () => "/audit/auth" }));

const OWN = { title: "Sign-in log", description: "Sign-ins and sign-outs." };
function Page() {
  const page = useAppActivity(OWN);
  return h("div", null, h("h1", null, page.title), h(AppActivityNav, { current: "sign-ins", tabs: page.tabs, segment: page.segment }));
}
const html = (perms: string[], starter: boolean) => { auth.value = { perms: new Set(perms), starter }; return renderToStaticMarkup(h(Page)); };

describe("App activity (Q38)", () => {
  it("with the starter modules hidden: the Audit page, the Changes / Sign-ins segment, the tabs only for an app Admin", () => {
    const admin = html([APP_ADMIN_PAGE, "audit.view"], false);
    expect(admin).toContain("<h1>Audit</h1>");
    expect(admin).toContain(">Run decisions</a>");
    // App activity is the current tab on the sign-in log, but not its page: "true", never a second "page".
    expect(admin).toMatch(/<a (?=[^>]*href="\/audit\/activity")(?=[^>]*aria-current="true")[^>]*>App activity<\/a>/);
    expect(admin.match(/aria-current="page"/g)).toHaveLength(1);
    expect(admin).toContain('<a href="/audit/activity">Changes</a>');
    expect(admin).toMatch(/<a (?=[^>]*href="\/audit\/auth")(?=[^>]*aria-current="page")[^>]*>Sign-ins<\/a>/);
    const reader = html(["audit.view"], false);
    expect(reader).toContain("<h1>Audit</h1>");
    expect(reader).not.toContain("Run decisions");
    expect(reader).toContain(">Changes</a>");
  });
  it("with the starter modules shown: each log keeps its name and menu, no segment; the tabs still for an app Admin", () => {
    const admin = html([APP_ADMIN_PAGE, "audit.view"], true);
    expect(admin).toContain("<h1>Sign-in log</h1>");
    expect(admin).toContain(">Run decisions</a>");
    expect(admin).not.toContain(">Changes</a>");
    expect(html(["audit.view"], true)).toBe("<div><h1>Sign-in log</h1></div>");
  });
});
