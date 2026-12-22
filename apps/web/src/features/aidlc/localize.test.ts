import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/client/api";
import { BLOCK_CODES, blockText, failureCard, failureCode, POLICY, type BlockCode } from "@starterkit/shared/aidlc/run";
import { lineCode, statusLine } from "@starterkit/shared/aidlc/status";
import { lineCases } from "@starterkit/shared/aidlc/line-fixtures.test-util";
import { getT } from "./i18n";
import type { AidlcHomeDto } from "@starterkit/shared/contracts/aidlc";
import { BUDGET_HIDDEN, BUDGET_OVER, BUDGET_OWNED } from "@starterkit/shared/aidlc/home";
import { EVENT_TITLES, parseTitle, type EventTitleKey } from "@starterkit/shared/aidlc/event-titles";
import { blockWords, errorWords, failureWords, homeWords, lineWords, runWords, titleWords, storedText } from "./localize";

/** Content-language ruling (a): words built from codes in the viewer's language; the English source kept as the original. */
const en = getT("en"), id = getT("id");
const AT = Date.UTC(2026, 11, 17, 2, 5);
const SAMPLE: Record<(typeof BLOCK_CODES)[number], BlockCode> = {
  notAt: { code: "notAt", d: "g2" }, alreadyDecided: { code: "alreadyDecided", person: "Dimas", at: AT }, applying: { code: "applying" },
  recorded: { code: "recorded" }, wrongRole: { code: "wrongRole", d: "g1", need: "Owner", have: "Approver" }, requestedRun: { code: "requestedRun" },
  decidedG1: { code: "decidedG1" }, directedCode: { code: "directedCode" },
  reasonRequired: { code: "reasonRequired" }, baselineChanged: { code: "baselineChanged", version: "v2" }, commitChanged: { code: "commitChanged", sha: "abcdef1" },
  notMember: { code: "notMember" }, cannotRequest: { code: "cannotRequest" }, needsRole: { code: "needsRole", act: "g2", role: "Approver", escalated: true },
  notLatestRelease: { code: "notLatestRelease", run: 12 }, killSwitchOn: { code: "killSwitchOn" }, productionBusy: { code: "productionBusy", run: 7 },
};

describe("block reasons", () => {
  it("every code the shared rules give has words in both languages, none left as a placeholder", () => {
    for (const c of BLOCK_CODES) for (const t of [en, id]) {
      const w = blockWords(t, SAMPLE[c]);
      expect(w.text, `${t.lang} ${c}`).not.toMatch(/\{\w+\}|undefined/);
      expect(w.text.length).toBeGreaterThan(5);
    }
  });
  it("Indonesian keeps the English sentence as the original; English shows no original", () => {
    const b = SAMPLE.wrongRole;
    expect(blockWords(id, b)).toEqual({ text: "G1 diputuskan oleh Product Owner. Anda melihat sebagai Admin.", original: blockText(b) });
    // PRD §4.3: an Admin may send a request too, and the block says so (design review, 18 Des 2026).
    expect(blockWords(getT("en"), { code: "cannotRequest" }).text).toBe("You cannot send a request: it needs a Requester, a Product Owner or an Admin.");
    expect(blockWords(id, { code: "cannotRequest" }).text).toBe("Anda tidak bisa mengirim permintaan: perlu Requester, Product Owner atau Admin.");
    expect(blockWords(en, b)).toEqual({ text: "G1 is decided by a Product Owner. You are viewing as Admin." });
  });
  it("PRD 0.78: a Member refused at G1 or G2 is told who decides, not a role they may hold", () => {
    for (const act of ["g1", "g2"] as const) {
      const b: BlockCode = { code: "needsRole", act, role: act === "g1" ? "Owner" : "Approver", escalated: false };
      expect(blockWords(en, b).text).toBe("Only the person who sent it, a Product Owner or an Admin decides this.");
      expect(blockWords(id, b).text).toBe("Hanya pengirimnya, Product Owner, atau Admin yang memutuskan ini.");
    }
  });
  it("a time is in WIB, a person is the name the API gave", () => {
    expect(blockWords(id, SAMPLE.alreadyDecided).text).toBe("Sudah diputuskan oleh Dimas, pukul 09:05.");
  });
});

describe("the L1 line", () => {
  it("every stage and park cause has words in both languages", () => {
    for (const [name, r] of lineCases()) for (const t of [en, id]) expect(lineWords(t, r).text, `${t.lang} ${name}`).not.toMatch(/\{\w+\}|undefined/);
  });
  it("Indonesian with the English line as the original", () => {
    const r = Object.fromEntries(lineCases())["verified escalated"]!;
    expect(lineCode(r)).toEqual({ stage: "verified", escalated: true });
    expect(lineWords(id, r)).toEqual({ text: "Menunggu Admin memutuskan apakah hasil kerjanya boleh masuk ke aplikasi.", original: statusLine(r) });
    expect(lineWords(en, r).text).toBe(statusLine(r));
  });
});

describe("the failure card", () => {
  const parked = lineCases().filter(([, r]) => r.stage === "parked" && r.parkCause);
  it("what, impact, attempts and next in the viewer's language; the cause stays as recorded", () => {
    for (const [name, r] of parked) {
      const rec = failureCard(r, "Die Ursache, wie sie aufgezeichnet wurde.", POLICY)!;
      const w = failureWords(id, failureCode(r, POLICY)!, rec);
      expect(w.card.cause, name).toBe(rec.cause);
      expect(w.card.causedBy).toBe(rec.causedBy);
      for (const k of ["what", "impact", "attempts", "next"] as const) expect(w.card[k], `${name} ${k}`).not.toMatch(/\{\w+\}|undefined/);
      expect(w.original).toEqual(rec);
    }
  });
  it("in English the recorded card is the source, shown as recorded, with no original", () => {
    for (const [name, r] of parked) {
      const rec = failureCard(r, "Why.", POLICY)!;
      expect(failureWords(en, failureCode(r, POLICY)!, rec), name).toEqual({ card: rec });
    }
  });
  it("numbers from the code", () => {
    const r = Object.fromEntries(parked)["parked ciLimit one left"]!;
    expect(failureWords(id, failureCode(r, POLICY)!, failureCard(r, "x", POLICY)!).card.attempts).toBe("CI berjalan 1 dari 2 kali; sisa 1. Total 5 kali CI di run ini.");
  });
});

describe("API errors", () => {
  it("a known code gets the catalog's words and keeps the server's English message as the original", () => {
    const e = new ApiError(409, "invalid_state", "The Goal Baseline changed (now abc). Read the new version, then decide.");
    expect(errorWords(id, e)).toEqual({ text: "Run berubah saat Anda memutuskan. Baca lagi, lalu putuskan.", original: e.message });
    expect(errorWords(en, e)).toEqual({ text: e.message });
  });
  it("an unknown code or a thrown non-API error gets the general words, never raw text in Indonesian", () => {
    expect(errorWords(id, new ApiError(500, "internal", "Internal error")).text).toBe("Terjadi masalah di server. Coba lagi.");
    expect(errorWords(id, new Error("fetch failed")).text).toBe("Terjadi masalah di server. Coba lagi.");
  });
});

describe("the run page's words from a run detail answer", () => {
  const run = Object.fromEntries(lineCases())["parked ciLimit one left"]!;
  const detail = {
    run: run as unknown as Record<string, unknown>,
    rules: { ci: POLICY.ci, rework: POLICY.rework, replan: POLICY.replan },
    viewer: { roles: ["Approver"], blocked: { g1: { code: "notAt" as const, d: "g1" }, g2: { code: "notAt" as const, d: "g2" }, g3: { code: "notAt" as const, d: "g3" }, rollback: { code: "notLatestRelease" as const, run: 12 }, answer: null, parked: { code: "wrongRole" as const, d: "parked", need: "Admin", have: "Approver" }, release: { code: "killSwitchOn" as const } }, moveFull: false },
  };
  it("line, failure card and each gate's block, in Indonesian with the English kept", () => {
    const w = runWords(id, detail);
    expect(w.line.text).toBe("Diparkir: Tes project terus gagal di CI. Menunggu Admin.");
    expect(w.failure?.card.what).toBe("Tes project terus gagal di CI.");
    expect(w.failure?.original?.what).toBe("The project's tests kept failing in CI.");
    expect(w.blocked.answer).toBeNull();
    expect(blockWords(en, { code: "needsRole", act: "g3", role: "Owner", escalated: false }).text).toBe("Only the person who sent it, a Product Owner or an Admin decides this.");
    expect(w.blocked.rollback).toEqual({ text: "Hanya rilis terbaru yang bisa di-rollback: run 12 sedang live.", original: "Only the latest release can be rolled back: run 12 is live now." });
    expect(w.blocked.release?.text).toBe("Kill switch menyala: tidak ada yang dirilis sampai Admin proyek mematikannya.");
    expect(w.blocked.parked).toEqual({ text: "Run yang diparkir ini diputuskan oleh Admin. Anda melihat sebagai Admin.", original: "This parked run is decided by an Admin. You are viewing as Approver." });
  });
  it("a translated failure card counts the tries against the run's own rules, not the built-in ones (Q12)", () => {
    // English shows the card the engine wrote under those rules; another language words it again from the code.
    const max = (rules: { ci: number; rework: number; replan: number }) => runWords(id, { ...detail, rules }).failure?.card.attempts;
    expect(max({ ...detail.rules, ci: 4 })).not.toBe(max(detail.rules));
    expect(max({ ...detail.rules, ci: 4 })).toContain("4");
  });
  it("a run that is not parked has no failure card", () => {
    expect(runWords(id, { ...detail, run: Object.fromEntries(lineCases())["ci"] as unknown as Record<string, unknown> }).failure).toBeNull();
  });
});

describe("Home's budget sentence", () => {
  const tiles = (budget: AidlcHomeDto["tiles"]["budget"]) => ({ tiles: { budget } as AidlcHomeDto["tiles"] });
  it("each of the shared sentences in the viewer's language, with the English as the original", () => {
    expect(homeWords(id, tiles({ shown: false, reason: BUDGET_HIDDEN })).budget).toEqual({ text: "Anggaran ditampilkan untuk Owner dan Admin project.", original: BUDGET_HIDDEN });
    expect(homeWords(id, tiles({ shown: true, limitUsd: 10, spentTodayUsd: 1, over: false, note: BUDGET_OWNED })).budget.text).toBe("Batas harian project yang Anda miliki atau jalankan.");
    expect(homeWords(id, tiles({ shown: true, limitUsd: 10, spentTodayUsd: 12, over: true, note: BUDGET_OVER })).budget).toEqual({ text: "Biaya hari ini melewati batas harian di project yang Anda miliki atau jalankan. Run tetap berjalan.", original: BUDGET_OVER });
    expect(homeWords(en, tiles({ shown: false, reason: BUDGET_HIDDEN })).budget).toEqual({ text: "Budget is shown to the project's Owner and Admin." });
  });
  it("a sentence it does not know is shown as it came", () => {
    expect(homeWords(id, tiles({ shown: false, reason: "Something new." })).budget).toEqual({ text: "Something new." });
  });
});

describe("event titles", () => {
  const SAMPLE: Record<EventTitleKey, string> = Object.fromEntries((Object.entries(EVENT_TITLES) as [EventTitleKey, string][]).map(([k, tpl]) => [k, tpl
    .replace("{path}", "light").replace("{risk}", "Medium").replace("{verdict}", "PASS").replace("{gate}", "The question").replace("{applied}", "G2")
    .replace("{command}", "bun test").replace("{file}", "src/greet.ts").replace(/\{(n|max|need)\}/g, "2")])) as Record<EventTitleKey, string>;
  it("every known title has words in Indonesian, with the recorded English as the original", () => {
    for (const [k, title] of Object.entries(SAMPLE)) {
      expect(parseTitle(title)?.key, title).toBe(k);
      const w = titleWords(id, title);
      expect(w.original, title).toBe(title);
      expect(w.text, title).not.toMatch(/\{\w+\}|undefined/);
    }
  });
  it("parameters are worded too; a command or a file stays as written", () => {
    expect(titleWords(id, "Triage: light path, risk Medium").text).toBe("Triage: jalur ringan, risiko sedang");
    expect(titleWords(id, "The question escalated").text).toBe("Pertanyaan dieskalasi");
    expect(titleWords(id, "CI failed (1/2)").text).toBe("CI gagal (1/2)");
    expect(titleWords(id, "Ran bun test").text).toBe("Menjalankan bun test");
  });
  it("in English the recorded title is shown, with no original", () => {
    expect(titleWords(en, "CI failed (1/2)")).toEqual({ text: "CI failed (1/2)" });
  });
  it("an unknown title (an older log's) is shown as recorded, with no translation, no original and no error", () => {
    expect(titleWords(id, "Request forwarded to the planner")).toEqual({ text: "Request forwarded to the planner" });
    expect(titleWords(id, "")).toEqual({ text: "" });
  });
});

describe("stored run texts read with display names (PRD 1.09: no Planner or Builder on screen)", () => {
  const en = getT("en"), id = getT("id");
  it("the engine's sentences name the agents by their display names, in either language", () => {
    expect(storedText(en, "CI round 2 of 3 used. The Builder retries.")).toBe(`CI round 2 of 3 used. The ${en.actor("Builder")} retries.`);
    expect(storedText(en, "Reworks used up. The Planner rewrites the plan and tasks.")).toBe(`Reworks used up. The ${en.actor("Planner")} rewrites the plan and tasks.`);
    expect(storedText(en, "Nobody answered the Builder's question in time.")).toBe(`Nobody answered the ${en.actor("Builder")}'s question in time.`);
    expect(storedText(id, "The Builder fixes the code.")).toBe(`The ${id.actor("Builder")} fixes the code.`);
    expect(storedText(en, "Next: the Planner writes a Goal Baseline, then G1.")).not.toMatch(/Planner/);
  });
  it("the Business Analyst folded into the Planner (PRD 1.07): an old triage line names one agent once", () => {
    expect(storedText(en, "Small change. Next: Business Analyst, then Planner and G1.")).toBe(`Small change. Next: ${en.actor("Planner")}, then G1.`);
    expect(storedText(en, "Planner and G1 are skipped. Next: Builder.")).toBe(`${en.actor("Planner")} and G1 are skipped. Next: ${en.actor("Builder")}.`);
  });
  it("a person's quoted reason is never changed, and other text passes through", () => {
    const said = 'The Builder fixes the code. Reason: "The Builder page is wrong".';
    expect(storedText(en, said)).toBe(`The ${en.actor("Builder")} fixes the code. Reason: "The Builder page is wrong".`);
    expect(storedText(en, "Fix the Builder settings page")).toBe("Fix the Builder settings page");
    expect(storedText(en, "")).toBe("");
  });
});
