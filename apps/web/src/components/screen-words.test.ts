import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ACTION_LABEL, EVENT_LABEL, METHOD_LABEL } from "@starterkit/shared/audit";
import { ScreenWordsProvider, useScreenT, type ScreenT } from "./screen-words";
import type { ScreenWords } from "@/lib/shared/words/fill";
import { USER_WORDS } from "@/lib/shared/words/user-words";
import { actionText, eventText, methodText } from "@/lib/shared/activity-words";

type T = ScreenT<keyof typeof USER_WORDS>;

/** What `useScreenT` gives a screen under `words` (none: no provider). */
function screenT(words?: ScreenWords | null): T {
  let t!: T;
  const Probe = () => { t = useScreenT(USER_WORDS); return null; };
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
      expect(actionText(t, "user.create")).toBe(ACTION_LABEL["user.create"]);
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
    expect(actionText(t, "user.create")).toBe("Pengguna dibuat");
    expect(actionText(t, "user.delete")).toBe(ACTION_LABEL["user.delete"]);
    expect(actionText(t, "legacy.thing_done")).toBe("legacy.thing_done");
    // a name on Object.prototype is no action
    expect(actionText(t, "constructor")).toBe("constructor");
  });

  it("a sign-in event and method: their translation, else the English label", () => {
    const t = screenT({ lang: "id", words: { "event.login_success": "Masuk", "method.ldap": "Direktori (LDAP)" } });
    expect(eventText(t, "login_success")).toBe("Masuk");
    expect(eventText(t, "logout")).toBe(EVENT_LABEL.logout);
    expect(methodText(t, "ldap")).toBe("Direktori (LDAP)");
    expect(methodText(t, "password")).toBe(METHOD_LABEL.password);
  });

  it("times read the month in the words' language", () => {
    const at = Date.UTC(2026, 11, 17, 5, 0);
    expect(screenT().dateTimeLong(at)).toContain("Dec");
    expect(screenT(ID).dateTimeLong(at)).toContain("Des");
  });
});
