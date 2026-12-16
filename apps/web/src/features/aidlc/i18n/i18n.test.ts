import { describe, expect, it } from "vitest";
import { en } from "./en";
import { id } from "./id";
import { ACTORS } from "@starterkit/shared/aidlc/run";
import { getT, LANGS, langOf, placeholders, translate } from "./index";

/** DEC-066: English is the source, Indonesian a translation; both catalogs hold the same keys and the same placeholders. */
describe("AI-DLC message catalogs", () => {
  it("both languages have exactly the same keys", () => {
    expect(Object.keys(id).sort()).toEqual(Object.keys(en).sort());
    expect(LANGS).toEqual(["en", "id"]);
  });

  it("every translation keeps the source's placeholders, and no text is empty", () => {
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(id[k]), k).toEqual(placeholders(en[k]));
      expect(en[k].trim(), k).not.toBe("");
      expect(id[k].trim(), k).not.toBe("");
    }
  });

  it("translate fills placeholders in the chosen language", () => {
    expect(translate("en", "limit.ciRounds", { used: 2, max: 3 })).toBe("CI rounds this run: 2 of 3");
    expect(translate("id", "limit.ciRounds", { used: 2, max: 3 })).toBe("Putaran CI run ini: 2 dari 3");
    expect(translate("en", "source.simulation")).toBe("Simulation");
    // A missing placeholder value or an unknown key fails typecheck (checked by tsc, not at runtime).
    // @ts-expect-error: limit.ciRounds needs { used, max }
    void (() => translate("en", "limit.ciRounds"));
    // @ts-expect-error: no such key
    void (() => translate("en", "no.such.key"));
  });

  it("getT: the same text for server parts; actor names from the shared map in both languages; unknown language is English", () => {
    const t = getT("id");
    expect(t("source.recorded")).toBe("Run rekaman");
    expect(t.actor("Planner")).toBe("Analis Sistem");
    for (const a of ACTORS) for (const l of LANGS) expect(getT(l).actor(a).trim()).not.toBe("");
    expect([langOf("id"), langOf("en"), langOf("fr"), langOf(undefined)]).toEqual(["id", "en", "en", "en"]);
  });

  it("the English source follows the copy guide: no exclamation marks, no banned words", () => {
    const banned = /\b(sorry|oops|simply|just|easily|successfully|utilize|in order to|N\/A)\b|!/i;
    for (const [k, v] of Object.entries(en)) expect(banned.test(v), `${k}: ${v}`).toBe(false);
  });
});
