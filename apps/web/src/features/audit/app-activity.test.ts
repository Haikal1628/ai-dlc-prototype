import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { APP_ADMIN_PAGE } from "@/lib/shared/nav";
import { AppActivityNav, useAppActivity } from "./app-activity";

const auth = vi.hoisted(() => ({ value: { perms: new Set<string>(), starter: false } }));
vi.mock("@/lib/client/auth-context", () => ({ useAuth: () => auth.value }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/audit/auth", useRouter: () => ({ push }) }));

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
    expect(admin).toContain(">Request decisions</a>");
    // App activity is the current tab on the sign-in log, but not its page: "true", never a second "page".
    expect(admin).toMatch(/<a (?=[^>]*href="\/audit\/activity")(?=[^>]*aria-current="true")[^>]*>App activity<\/a>/);
    expect(admin).not.toContain('aria-current="page"');
    // The segment is the Segmented control of Results and Spending (a radio group), Sign-ins chosen.
    expect(admin).toMatch(/role="radiogroup"[^>]*aria-label="App activity"/);
    expect(admin).toMatch(/<button (?=[^>]*role="radio")(?=[^>]*aria-checked="true")[^>]*>(?:<[^>]+>)*Sign-ins/);
    expect(admin).toMatch(/<button (?=[^>]*role="radio")(?=[^>]*aria-checked="false")[^>]*>(?:<[^>]+>)*Changes/);
    // B6: both switches stand on one row (wrapping only where they don't fit).
    expect(admin).toMatch(/<div class="flex flex-wrap [^"]*"><nav[^>]*>.*<\/nav>.*role="radiogroup"/s);
    const reader = html(["audit.view"], false);
    expect(reader).toContain("<h1>Audit</h1>");
    expect(reader).not.toContain("Run decisions");
    expect(reader).toMatch(/role="radiogroup"[^>]*aria-label="App activity"/);
  });
  it("with the starter modules shown: each log keeps its name and menu, no segment; the tabs still for an app Admin", () => {
    const admin = html([APP_ADMIN_PAGE, "audit.view"], true);
    expect(admin).toContain("<h1>Sign-in log</h1>");
    expect(admin).toContain(">Request decisions</a>");
    expect(admin).not.toContain("radiogroup");
    expect(html(["audit.view"], true)).toBe("<div><h1>Sign-in log</h1></div>");
  });
});
