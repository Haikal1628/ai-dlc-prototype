import { describe, expect, it } from "vitest";
import { en } from "./en";
import { id } from "./id";
import { ACTORS } from "@starterkit/shared/aidlc/run";
import { actorName } from "@starterkit/shared/aidlc/names";
import { KIT_WORDS, type KitKey } from "@starterkit/ui/lib/kit-words";
import { getT, kitWordsOf, LANGS, langOf, placeholders, screenWordsOf, translate } from "./index";
import { SCREEN_WORDS, type ScreenKey } from "@/lib/shared/screen-words";
import { ACTION_LABEL } from "@starterkit/shared/audit";
import { ERROR_CODES } from "@starterkit/shared/contracts/common";

/** DEC-066: English is the source, Indonesian a translation; both catalogs hold the same keys and the same placeholders. */
describe("AI-DLC message catalogs", () => {
  it("decision 31 (revised): no text names a Tech Lead; the final approval seat is the Admin's, as names.ts says", () => {
    for (const cat of [en, id]) expect(Object.entries(cat).filter(([, v]) => /tech lead/i.test(v)).map(([k]) => k)).toEqual([]);
    expect([en["projectRole.Approver"], id["projectRole.Approver"]]).toEqual([actorName("Approver", "en"), actorName("Approver", "id")]);
  });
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

  it("every error code of the API has words of its own for a failed call, and so has a server that doesn't answer", () => {
    const keys = Object.keys(en).filter((k) => k.startsWith("fail.")).map((k) => k.slice(5)).sort();
    expect(keys).toEqual([...ERROR_CODES, "unreachable"].sort());
  });

  it("translate fills placeholders in the chosen language", () => {
    expect(translate("en", "net.count.ci", { used: 2 })).toBe("Check round 2");
    expect(translate("id", "net.count.ci", { used: 2 })).toBe("Putaran pengecekan 2");
    expect(translate("en", "source.recorded")).toBe("Recorded request");
    // A missing placeholder value or an unknown key fails typecheck (checked by tsc, not at runtime).
    // @ts-expect-error: net.count.ci needs { used }
    void (() => translate("en", "net.count.ci"));
    // @ts-expect-error: no such key
    void (() => translate("en", "no.such.key"));
  });

  it("getT: the same text for server parts; actor names from the shared map in both languages; unknown language is English", () => {
    const t = getT("id");
    expect(t("source.recorded")).toBe("Request rekaman");
    expect(t.actor("Planner")).toBe("Analis Sistem");
    for (const a of ACTORS) for (const l of LANGS) expect(getT(l).actor(a).trim()).not.toBe("");
    expect([langOf("id"), langOf("en"), langOf("fr"), langOf(undefined)]).toEqual(["id", "en", "en", "en"]);
  });

  it("an Indonesian text equal to its English source is one of the listed terms Indonesian keeps; anything new is English left behind (id mapping)", () => {
    // Kept on purpose: the words the catalog keeps in English (Request, Project, Live, Agent, Status, file, Terminal), job names,
    // codes and pure placeholders.
    const SAME = new Set([
      "design.system", // The approved viewer keeps "Design system" in both.
      "build.web", // A website is a website in both, with the product name beside it.
      "push.push", // The word git and GitHub use, kept in both.
      "source.live", "actorKind.agent", "home4.barOne", "meta.endedAgo", "step.request", "step.triage", "flow.triage",
      "title.killed",
      "projects.col.project", "plans.col.status", "admin.insights.title", "admin.project.label", "admin.col.project", "admin.requestOne", "admin.spend.col.request", "net.view.stepper", "net.state.as",
      "work.live", "work.terminal", "checks.work.terminal", "checks.f.library", "checks.f.noFixed", "newProject.kind.github",
      "work.ci.kind.lint", "work.ci.kind.build", "work.qa.goal", "stage.triage",
      "projectRole.Owner", "projectRole.Approver", "projectRole.Admin", "form.project", "form.roleOwner",
      "members.col.status", "home4.col.project", "side.countOne", "side.nowLabel", "bar.mode.live", "dec.col.request",
      "reqs.statusFilter", "reqs.col.request", "plain.step.request", "flow.request", "out.triage", "out.file", "act.doc.request",
      "act.doc.spec", "hstep.request.name", "hstep.live.name", "hstep.who.ai",
      // G3 and Live (kontrak G3): a gate name and a word the catalog keeps, as G2 and Live above.
      "step.live", "title.live", "stage.live", "flow.live", "out.live",
      // The 3D office's one-word state: Triage and Live, as above.
      "office.word.gather", "office.word.done",
      // Audit (Q11): a page name the catalog keeps, the Request column, and the quote marks around a reason.
      "admin.audit.title", "h2.page.audit", "h2.page.insights", "admin.audit.col.request", "admin.audit.quoted",
      // Settings (Q36): the AI coding tool's product name and version.
      "admin.tools.codingValue",
      // PRD 19.7: "Effort medium" as Claude Code names it, and the Agent and Model columns.
      "admin.models.effortValue", "admin.compare.agent", "admin.compare.model",
      // Results (F-B5): the PRD's own names of two proof layers (§11.2), and the Request and Project columns.
      "admin.proof.L1", "admin.proof.L2", "admin.net.col.request", "admin.net.col.project",
      // People and access (F-B3): the Admin column and the Superadmin role keep their English names (glossary: Admin).
      "admin.people.col.admin", "admin.people.superadmin",
      // The people and audit screens: the sign-in words the catalog keeps (Password, Username, Email, 2FA, Reset password),
      // the copy guide's log names (activity log, sign-in log), the Audit page, record types it keeps (Project, Workflow,
      // Space, Target) and the sign-in methods' product names.
      "user.reset", "user.methodPassword", "user.twoFactor", "form.username", "form.email", "form.password",
      "audit.title", "audit.activityLog", "audit.signInLog", "audit.type.project", "audit.type.workflow", "audit.type.space", "audit.target",
      "method.password", "method.google", "method.apple",
      // The product plan's pictures: people say laptop in both.
      "product.device.desktop",
      "change.field.username", "change.field.email", "change.field.isActive", "change.field.id",
    ]);
    const same = (Object.keys(en) as (keyof typeof en)[]).filter((k) => en[k] === id[k]);
    expect(same.filter((k) => !SAME.has(k))).toEqual([]);
    // A listed key that now differs is stale: take it off the list.
    expect([...SAME].filter((k) => !same.includes(k as keyof typeof en))).toEqual([]);
  });

  it("a count of one has its own English sentence: never \"1 files changed\"", () => {
    const one = Object.entries(en).filter(([k]) => k.endsWith("One") && k.slice(0, -3) in en);
    expect(one.map(([k]) => k)).toEqual(expect.arrayContaining(["g2.filesOne", "home4.moreProjectsOne", "home4.barOne", "bar.bellLabelOne", "admin.audit.busiestOne"]));
    for (const [k, v] of one) expect(v, k).not.toMatch(/\b1 (more )?(files|requests|decisions|projects|agents|parts|checks|times)\b/);
  });
  it("dates go through format.ts in the viewer's language: Indonesian month names, the same numbers and clock (id mapping)", () => {
    const dec = Date.UTC(2026, 11, 19, 5, 7), oct = Date.UTC(2026, 9, 3, 1, 0), may = Date.UTC(2026, 4, 9, 2, 0), aug = Date.UTC(2026, 7, 30, 3, 0);
    expect([getT("en").date(dec), getT("id").date(dec)]).toEqual(["19 Dec", "19 Des"]);
    expect([oct, may, aug].map((d) => getT("id").date(d))).toEqual(["3 Okt", "9 Mei", "30 Agu"]);
    expect(getT("id").dateTime(dec)).toBe("19 Des, 12:07");
    expect(getT("en").dateTime(dec)).toBe("19 Dec, 12:07");
  });

  it("the English source follows the copy guide: no exclamation marks, no banned words", () => {
    const banned = /\b(sorry|oops|simply|just|easily|successfully|utilize|in order to|N\/A)\b|!/i;
    // kit.* is the design system's own English, spread in as it is ("Just now" from format.ts): not this catalog's copy.
    for (const [k, v] of Object.entries(en)) if (!k.startsWith("kit.")) expect(banned.test(v), `${k}: ${v}`).toBe(false);
  });

  it("the design system's words (kit.*) are the kit's English source and Indonesian for every one, same placeholders", () => {
    const kit = Object.keys(KIT_WORDS) as KitKey[];
    for (const k of kit) {
      expect(en[k], k).toBe(KIT_WORDS[k]);
      expect(id[k], k).not.toBe("");
      expect(placeholders(id[k]), k).toEqual(placeholders(KIT_WORDS[k]));
    }
    expect(kitWordsOf("en")).toBeNull();
    expect(kitWordsOf("id")).toEqual({ lang: "id", words: Object.fromEntries(kit.map((k) => [k, id[k]])) });
  });

  it("the people and audit screens' words are their English source and Indonesian for every one, same placeholders", () => {
    const keys = Object.keys(SCREEN_WORDS) as ScreenKey[];
    for (const k of keys) {
      expect(en[k], k).toBe(SCREEN_WORDS[k]);
      expect(id[k], k).not.toBe("");
      expect(placeholders(id[k]), k).toEqual(placeholders(SCREEN_WORDS[k]));
    }
    // every activity action, sign-in event and method has its own name
    for (const a of Object.keys(ACTION_LABEL)) expect(keys, a).toContain(`action.${a}`);
    expect(screenWordsOf("en", ["user."])).toBeNull();
    const audit = screenWordsOf("id", ["audit.", "event."])!;
    expect(audit.lang).toBe("id");
    expect(Object.keys(audit.words).every((k) => k.startsWith("audit.") || k.startsWith("event."))).toBe(true);
    expect(audit.words["event.logout"]).toBe(id["event.logout"]);
  });
});
