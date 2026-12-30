import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { both } from "./components/render.test-util";
import { SetupNotice } from "./setup-notice";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/aidlc/projects/p" }));

describe("a project whose setup failed (F-A5)", () => {
  const shown = (error: string, reason: { key: string; values: Record<string, string> } | null) =>
    both(h(SetupNotice, { space: "s", name: "Toko", setup: { state: "failed", error, reason, source: "github", sentTo: null }, manage: true, onChanged: async () => {} }));
  it("says why in the page's language, git's own words as git wrote them", () => {
    const { en, id } = shown("Couldn't copy the repository: Remote branch main not found", { key: "kept.copyFailed", values: { detail: "Remote branch main not found" } });
    expect(en).toContain("copy the repository: Remote branch main not found");
    expect(id).toContain("Repository-nya tidak bisa disalin. Pesan dari git: Remote branch main not found");
    expect(id).not.toContain("copy the repository");
  });
  it("a folder that is gone since: the same words as under the location field", () => {
    expect(shown("There's no folder at that path on this computer.", { key: "location.problem.noFolder", values: {} }).id).not.toContain("no folder at that path");
  });
});
