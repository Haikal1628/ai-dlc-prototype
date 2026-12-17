import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { getT, messagesOf } from "./i18n";
import { PartsPreview } from "./parts-preview";
import { html } from "./components/render.test-util";

// The preview is the design review's picture of the run page: what the page words from codes must show in the viewer's
// language here too, so a reviewer reading the Indonesian screenshot sees what an Indonesian user will see.
const page = (lang: "en" | "id") => html(h(PartsPreview, { lang, messages: messagesOf(lang) }), lang).replace(/&#x27;/g, "'").replace(/&quot;/g, "\"");

describe("/aidlc/parts preview", () => {
  const id = page("id"), t = getT("id");

  it("words the code-derived sentences from the catalog, not English literals", () => {
    const approver = t.actor("Approver");
    for (const s of [
      t("line.verified", { actor: approver }), t("line.building", { actor: t.actor("Builder") }),
      t("attempts.qa", { reworks: 2, rework: 2, replans: 1, replan: 1 }), t("failure.impactText"),
      t("block.requestedRun", { role: approver }), t("error.invalid_state"), t("what.qaLimit"),
    ]) expect(id).toContain(s);
    for (const s of ["Waiting on a Tech Lead", "is writing the code", "none left", "Nothing is merged",
      "must be decided by another", "The run moved on", "An Approver decides", "QA did not pass"]) expect(id).not.toContain(s);
  });

  it("marks where recorded free text stays as written", () => {
    expect(id).toContain("Recorded text stays as written");
  });

  it("shows the mini stepper in its own section, not under the stopped run", () => {
    expect(id).toContain("Stepper: mini, light path at CI");
  });

  it("English shows the same English sentences the shared rules write", () => {
    const en = page("en");
    expect(en).toContain("Waiting on the Tech Lead to decide whether the work goes into the app.");
    expect(en).not.toContain("approval so far");
    expect(en).toContain("Reworks 2 of 2, replans 1 of 1; none left.");
  });
});
