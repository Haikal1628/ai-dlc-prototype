import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { FolderIcon } from "@starterkit/ui/ui/icons";
import { MetaItem, MetaRow } from "./meta";
import { html } from "./render.test-util";

/**
 * Less text (PRD 0.57): an icon in place of a word. The icon is 16 px at the sidebar's stroke (2.5) in fg-3, the short
 * text in fg-2; the full words stay for screen readers (sr-only) and as the hover tooltip; a missing value hides the item.
 */
describe("MetaItem", () => {
  it("draws the icon at 16 px and stroke 2.5, keeps the full words for screen readers, and hides the short text from them", () => {
    const out = html(h(MetaItem, { icon: FolderIcon, label: "Project: Tasks app" }, "Tasks app"));
    expect(out).toMatch(/<svg[^>]*width="16"[^>]*height="16"/);
    expect(out).toContain('stroke-width="2.5"');
    expect(out).toContain('<span class="sr-only">Project: Tasks app</span>');
    expect(out).toMatch(/<span aria-hidden="true"[^>]*>Tasks app<\/span>/);
    expect(out).toContain("text-fg-3");
    expect(out).toContain("text-fg-2");
  });
  it("inside a menu item it carries no tooltip of its own (the item is the control); the words stay for screen readers", () => {
    const out = html(h(MetaItem, { icon: FolderIcon, label: "Project: Tasks app", tip: false }, "Tasks app"));
    expect(out).not.toContain("data-state");
    expect(out).toContain('<span class="sr-only">Project: Tasks app</span>');
  });
  it("a row joins items with space, never a middle dot, and drops an item with nothing to show (a count of 0)", () => {
    const out = html(h(MetaRow, null,
      h(MetaItem, { icon: FolderIcon, label: "Project: Tasks app" }, "Tasks app"),
      h(MetaItem, { icon: FolderIcon, label: "0 waiting", hidden: true }, "0")));
    expect(out).not.toContain("·");
    expect(out).not.toContain("0 waiting");
    expect(out).toContain('data-slot="meta-row"');
  });
});

describe("AgentCounts (PRD 0.57)", () => {
  it("a person icon with the waiting count and an agent icon with the working count, 0 hidden; nothing running says so", async () => {
    const { AgentCounts } = await import("./agent-counts");
    const out = html(h(AgentCounts, { running: 2, waiting: 0 }));
    expect(out).toContain('<span class="sr-only">2 with an agent</span>');
    expect(out).not.toContain("waiting for a person");
    expect(out).not.toContain("·");
    expect(html(h(AgentCounts, { running: 0, waiting: 0 }))).toContain("Nothing running");
  });
});
