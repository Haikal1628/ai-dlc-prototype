import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@starterkit/ui/ui/tooltip";
import { KitWordsProvider } from "@starterkit/ui/ds/kit-words";
import type { KitWords } from "@starterkit/ui/lib/kit-words";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PageHeader } from "./page-header";
import { SpaceScopeProvider } from "@/lib/client/page-scope";
import { NavWordsProvider } from "./nav-words";

const route = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.path }));

const html = (more: Parameters<typeof PageHeader>[0]["more"]) => renderToStaticMarkup(h(TooltipProvider, null, h(PageHeader, { title: "Website redesign", more })));

describe("PageHeader more actions", () => {
  it("keeps an optional navigation action in More at every width without promoting a header link", () => {
    const out = html([{ label: "Connector bindings", href: "/spaces/one/mappings/bindings", menuOnly: true }]);
    expect(out).not.toContain('href="/spaces/one/mappings/bindings"');
    const trigger = out.match(/<button[^>]*aria-label="More actions"[^>]*>/)?.[0];
    expect(trigger).toBeDefined();
    expect(trigger).not.toContain("md:hidden");
    expect(html([{ label: "View projects", href: "/projects" }])).toContain('href="/projects"');
  });
  it("the ⋯ button's name is in the page's language", () => {
    const more = [{ label: "Arsipkan project", destructive: true, onSelect: () => {} }];
    const words = { lang: "id", words: { "kit.moreActions": "Tindakan lain" } } as unknown as KitWords;
    const out = renderToStaticMarkup(h(KitWordsProvider, { words, children: h(TooltipProvider, null, h(PageHeader, { title: "Toko", more })) }));
    expect(out).toContain('aria-label="Tindakan lain"');
    expect(out).not.toContain("More actions");
  });
  it("a destructive action that opens its own confirmation (Archive project) is only in the ⋯ menu, never a header button", () => {
    const out = html([{ label: "Restore project", onSelect: () => {} }, { label: "Archive project", destructive: true, onSelect: () => {} }]);
    expect(out).toContain(">Restore project</button>");
    // the header's buttons are Restore project and the ⋯ trigger: Archive project is no button of its own
    expect([...out.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]!.replace(/<[^>]*>/g, ""))).toEqual(["Restore project", ""]);
    // the menu trigger shows at every width once a destructive action is in it
    expect(out).toMatch(/<button[^>]*aria-label="More actions"(?![^>]*md:hidden)[^>]*>/);
  });
});

describe("PageHeader destination scope", () => {
  it("on a page in the product's language (/aidlc, and /users and /audit in the product) the scope reads in the viewer's AI-DLC language; the starter kit's stay English", () => {
    const words = { "Organization-wide": "Seluruh organisasi" };
    const at = (p: string, starter = false) => { route.path = p; return renderToStaticMarkup(h(NavWordsProvider, { words, starter, kit: null, children: h(PageHeader, { title: "Settings" }) })); };
    expect(at("/aidlc/admin/policy")).toContain(">Seluruh organisasi</span>");
    expect(at("/users")).toContain(">Seluruh organisasi</span>");
    expect(at("/users/x")).toContain(">Seluruh organisasi</span>");
    expect(at("/users/x", true)).toContain(">Organization-wide</span>");
  });
  it("adds scope through the shared header, preserving the description and title's accessible text", () => {
    route.path = "/users/new";
    const out = renderToStaticMarkup(h(PageHeader, { title: "New user", description: "Create an account." }));
    expect(out).toContain('data-slot="page-scope">Organization-wide</span>');
    expect(out).toContain("Create an account.");
    expect(out).toMatch(/<h1[^>]*>New user<\/h1>/);
    expect(out).not.toContain('aria-hidden="true"');
  });
  it("a guarded space name is ordinary readable text that wraps, never clipped; no extra subtitle without a description", () => {
    route.path = "/spaces/one/members";
    const out = renderToStaticMarkup(h(QueryClientProvider, { client: new QueryClient() }, h(SpaceScopeProvider, { space: { id: "one", name: "One & only space" }, children: h(PageHeader, { title: "Members" }) })));
    expect(out).toContain("Space: One &amp; only space</span>");
    expect(out).toMatch(/data-slot="page-scope"[^>]*class="[^"]*wrap-anywhere/);
    expect(out).not.toContain("truncate");
    expect(out).not.toContain('aria-hidden="true"');
    expect(out).not.toContain("max-w-[72ch]");
    route.path = "/unknown";
    expect(renderToStaticMarkup(h(PageHeader, { title: "Unknown" }))).not.toContain('data-slot="page-scope"');
    route.path = "/";
  });
});

describe("PageHeader on phone", () => {
  it("the scope and description wrap at every width, never truncated; on phone the actions share the title row and the paragraph follows", () => {
    route.path = "/users";
    const out = renderToStaticMarkup(h(TooltipProvider, null, h(PageHeader, { title: "Users", description: "Accounts that can sign in.", actions: h("button", null, "Create user") })));
    expect(out).not.toContain("truncate");
    expect(out).not.toMatch(/md:flex/);
    expect(out).toMatch(/<p class="[^"]*max-md:order-last max-md:basis-full[^"]*"><span data-slot="page-scope">Organization-wide<\/span> <span>· Accounts that can sign in.<\/span><\/p>/);
    route.path = "/";
  });
});

describe("PageHeader title font (owner's ruling 2026-12-17: Poppins for page titles)", () => {
  it("the page title is set in the heading font", () => {
    expect(html(undefined)).toMatch(/<h1 [^>]*class="[^"]*\bfont-heading\b[^"]*"[^>]*>Website redesign<\/h1>/);
  });
});

/**
 * Decision 33 step 3b (option A, design 17 Dec): from xl, in the AI-DLC shell (`data-lift-title`), the title row is lifted
 * into the top bar by CSS alone: the h1 stays first in <main> (same DOM, focus and selectors, rendered on the server),
 * ellipsised in its slot with the whole text still in the DOM.
 */
describe("PageHeader title lift (decision 33)", () => {
  it("marks its title row and lets a long title ellipsise without cutting the DOM text", () => {
    const long = "A very long project name that would push the bar controls off the row";
    const out = renderToStaticMarkup(h(TooltipProvider, null, h(PageHeader, { title: long, description: "Text." })));
    expect(out).toMatch(/data-slot="page-title-row"/);
    // the whole text stays in the h1 (and its title attribute shows it when the lifted row cuts it)
    expect(out).toMatch(new RegExp(`<h1[^>]*title="${long}"[^>]*>${long}</h1>`));
  });
  it("base.css lifts the row only in the AI-DLC shell from xl, by margin (no absolute: page transitions transform)", () => {
    const css = readFileSync(path.resolve(import.meta.dirname, "../../../../../packages/ui/src/styles/base.css"), "utf8").replace(/\r\n/g, "\n");
    const rule = /@media \(width >= 80rem\) \{\s*\[data-lift-title\] \[data-slot="page-title-row"\] \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("margin-top: calc(-1 * (var(--spacing-bar) + var(--spacing-section)))");
    expect(rule).toContain("height: var(--spacing-bar)");
    expect(rule).toContain("margin-bottom: var(--spacing-section)");
    expect(rule).not.toMatch(/position:\s*absolute/);
    expect(css).toMatch(/--spacing-bar: 4\.5rem;/);
    expect(css).toMatch(/\[data-lift-title\] \[data-slot="page-title-row"\] h1 \{[^}]*text-overflow: ellipsis/);
  });
});

describe("PageHeader title aside (curated bar, PRD 0.55)", () => {
  it("shows the shell's aside beside the title when the page names no status; a page's own status wins", async () => {
    const { TitleAsideProvider } = await import("./title-aside");
    const render = (status?: string) => renderToStaticMarkup(h(TooltipProvider, null,
      h(TitleAsideProvider, { value: h("span", { "data-slot": "mode" }, "Recorded"), children: h(PageHeader, { title: "Home", status }) })));
    const row = (out: string) => out.match(/data-slot="page-title-row"[\s\S]*?<\/div>/)?.[0] ?? "";
    expect(row(render())).toContain('data-slot="mode"');
    expect(row(render("Live"))).toContain("Live");
    expect(row(render("Live"))).not.toContain('data-slot="mode"');
    expect(renderToStaticMarkup(h(TooltipProvider, null, h(PageHeader, { title: "Users" })))).not.toContain('data-slot="mode"');
  });
});

describe("PageHeader back", () => {
  it("a detail page's way back: a quiet text link with an arrow, named for its list, under the bar (Alvien, 18 Dec 2026)", () => {
    route.path = "/aidlc/requests/abc";
    const out = renderToStaticMarkup(h(TooltipProvider, null, h(PageHeader, { title: "Fix the sort", back: { label: "Back to Decisions", href: "/aidlc/decisions?tab=all" } })));
    // Not in the title row (that row is lifted into the top bar from xl): right after it, so it is the content's first line.
    expect(/data-slot="page-title-row"[^>]*>(.*?)<\/h1>/.exec(out)?.[1]).not.toContain("page-back");
    const a = /<a [^>]*data-slot="page-back"[^>]*>(.*?)<\/a>/.exec(out);
    expect(a?.[0]).toContain('href="/aidlc/decisions?tab=all"');
    expect(a?.[0]).toContain("max-xl:order-first");
    expect(a?.[1]).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(a?.[1]).toMatch(/Back to Decisions$/);
    expect(out.indexOf("page-title-row")).toBeLessThan(out.indexOf("page-back"));
  });
  it("no back, no link", () => {
    route.path = "/aidlc/requests";
    expect(renderToStaticMarkup(h(TooltipProvider, null, h(PageHeader, { title: "Requests" })))).not.toContain("page-back");
  });
});
