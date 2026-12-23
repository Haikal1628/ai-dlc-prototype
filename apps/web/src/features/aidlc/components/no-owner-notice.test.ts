import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { html } from "./render.test-util";
import { NoOwnerNotice } from "./no-owner-notice";

// PRD 1140 (less text): the "no Product Owner" warning once, in the project's head, one sentence with a link to add one.
describe("NoOwnerNotice", () => {
  it("one sentence; whoever may manage members gets the link to the Members tab", () => {
    const out = html(h(NoOwnerNotice, { href: "/aidlc/projects/p?tab=members" }));
    expect(out).toContain("New requests can&#x27;t start until this project has a Product Owner.");
    expect(out).toMatch(/<a [^>]*href="\/aidlc\/projects\/p\?tab=members"[^>]*>Add a Product Owner<\/a>/);
  });
  it("without the right to add one, the sentence alone", () => {
    expect(html(h(NoOwnerNotice, { href: null }))).not.toContain("<a ");
  });
});
