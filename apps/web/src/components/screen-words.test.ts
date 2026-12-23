import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ACTION_LABEL } from "@starterkit/shared/audit";
import { ScreenWordsProvider, useScreenT, type ScreenT } from "./screen-words";
import type { ScreenWords } from "@/lib/shared/screen-words";

/** What `useScreenT` gives a screen under `words` (none: no provider). */
function screenT(words?: ScreenWords | null): ScreenT {
  let t!: ScreenT;
  const Probe = () => { t = useScreenT(); return null; };
  renderToStaticMarkup(words === undefined ? createElement(Probe) : createElement(ScreenWordsProvider, { words } as Parameters<typeof ScreenWordsProvider>[0], createElement(Probe)));
  return t;
}

const ID: ScreenWords = { lang: "id", words: { "user.title": "Pengguna", "user.activated": "{name} diaktifkan.", "action.user.create": "Pengguna dibuat" } };

describe("screen words", () => {
  it("without a provider, or with null words, the screens read their English", () => {
    for (const t of [screenT(), screenT(null)]) {
      expect(t.lang).toBeUndefined();
      expect(t("user.title")).toBe("User");
      expect(t("user.activated", { name: "Ada" })).toBe("Activated Ada.");
      expect(t.action("user.create")).toBe(ACTION_LABEL["user.create"]);
    }
  });

  it("a page's words replace the English, holes filled, and a key they leave out stays English", () => {
    const t = screenT(ID);
    expect(t.lang).toBe("id");
    expect(t("user.title")).toBe("Pengguna");
    expect(t("user.activated", { name: "Ada" })).toBe("Ada diaktifkan.");
    expect(t("user.edit")).toBe("Edit user");
  });

  it("an activity action: its translation, else its English label, else the action as recorded", () => {
    const t = screenT(ID);
    expect(t.action("user.create")).toBe("Pengguna dibuat");
    expect(t.action("user.delete")).toBe(ACTION_LABEL["user.delete"]);
    expect(t.action("legacy.thing_done")).toBe("legacy.thing_done");
    // a name on Object.prototype is no action
    expect(t.action("constructor")).toBe("constructor");
  });

  it("times read the month in the words' language", () => {
    const at = Date.UTC(2026, 11, 17, 5, 0);
    expect(screenT().dateTimeLong(at)).toContain("Dec");
    expect(screenT(ID).dateTimeLong(at)).toContain("Des");
  });
});
