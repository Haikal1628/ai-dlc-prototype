import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// "Page not found" speaks the viewer's language where the product stands alone, and stays English beside the starter kit.
const s = vi.hoisted(() => ({ lang: "id", starter: false }));
vi.mock("@/lib/server/viewer-lang", () => ({ viewerLang: async () => s.lang }));
vi.mock("@/lib/server/config", () => ({ config: () => ({ STARTER_MODULES: s.starter }) }));

import AidlcNotFound from "@/app/(aidlc)/aidlc/not-found";
import RootNotFound from "@/app/not-found";

const shown = async (page: () => Promise<ReactElement>) => renderToStaticMarkup(await page());
beforeEach(() => { s.lang = "id"; s.starter = false; });

describe("Page not found", () => {
  it("/aidlc (inside the shell, so no <main> of its own) and an address that matches no page: the viewer's language", async () => {
    const inside = await shown(AidlcNotFound), outside = await shown(RootNotFound);
    for (const html of [inside, outside]) {
      expect(html).toContain("Halaman tidak ditemukan");
      expect(html).toMatch(/<a [^>]*href="\/"[^>]*>Buka Beranda<\/a>/);
    }
    expect([inside.includes("<main"), outside.includes("<main")]).toEqual([false, true]);
  });
  it("English for a viewer who reads English, and for everyone while the starter kit's modules show", async () => {
    s.lang = "en";
    expect(await shown(AidlcNotFound)).toContain("Go to Home");
    s.lang = "id"; s.starter = true;
    expect(await shown(AidlcNotFound)).toContain("Go to dashboard");
  });
});
