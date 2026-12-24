import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/client/api";
import { areaRefused, areaResolved, BLOCK_CODES, blockText, failureCard, failureCode, intakeDone, newRun, POLICY, triage, triaged, type BlockCode, type RunState } from "@starterkit/shared/aidlc/run";
import { lineCode, statusLine } from "@starterkit/shared/aidlc/status";
import { lineCases } from "@starterkit/shared/aidlc/line-fixtures.test-util";
import { getT } from "./i18n";
import { EVENT_TITLES, parseTitle, type EventTitleKey } from "@starterkit/shared/aidlc/event-titles";
import { blockWords, errorWords, failureWords, lineWords, ruleWords, runWords, titleWords, storedText } from "./localize";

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
    expect(blockWords(id, b)).toEqual({ text: "Persetujuan rencana diputuskan oleh Product Owner. Anda melihat sebagai Admin.", original: blockText(b) });
    // PRD §4.3: an Admin may send a request too, and the block says so (design review, 18 Des 2026).
    expect(blockWords(getT("en"), { code: "cannotRequest" }).text).toBe("You cannot send a request: it needs a Requester, a Product Owner or an Admin.");
    expect(blockWords(id, { code: "cannotRequest" }).text).toBe("Anda tidak bisa mengirim permintaan: perlu Requester, Product Owner atau Admin.");
    expect(blockWords(en, b)).toEqual({ text: "Plan approval is decided by a Product Owner. You are viewing as Admin." });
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
    expect(lineWords(id, r)).toEqual({ text: "Menunggu persetujuan akhir: apakah hasil kerjanya boleh masuk ke aplikasi.", original: statusLine(r) });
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
    const e = new ApiError(409, "invalid_state", "The plan changed (now abc). Read the new version, then decide.");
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
    expect(storedText(en, "Small change. Next: Business Analyst, then Planner and G1.")).toBe(`Small change. Next: ${en.actor("Planner")}, then plan approval.`);
    expect(storedText(en, "Planner and G1 are skipped. Next: Builder.")).toBe(`${en.actor("Planner")} and plan approval are skipped. Next: ${en.actor("Builder")}.`);
  });
  it("a person's quoted reason is never changed, and other text passes through", () => {
    const said = 'The Builder fixes the code. Reason: "The Builder page is wrong".';
    expect(storedText(en, said)).toBe(`The ${en.actor("Builder")} fixes the code. Reason: "The Builder page is wrong".`);
    expect(storedText(en, "Fix the Builder settings page")).toBe("Fix the Builder settings page");
    expect(storedText(en, "")).toBe("");
  });
});

describe("the source's lines in the run's log (F-A5): said in the page's language", () => {
  it("a send's outcome and a take read back to their words, values kept", async () => {
    const { pushText, takeText } = await import("@starterkit/shared/aidlc/source-push");
    const id = getT("id");
    expect(storedText(id, pushText("sent", { source: "D:/work/app", sha: "abc1234" }))).toBe("Di-merge dan dikirim ke D:/work/app sebagai abc1234.");
    expect(storedText(id, takeText("took", { source: "D:/work/app", n: "3" }))).toBe("Main terbaru dari D:/work/app diambil ke project ini (commit baru: 3).");
    const en = getT("en");
    expect(storedText(en, pushText("moved", { source: "D:/s", app: "App", copy: "\"D:/my repos/x\"" }))).toContain("git pull \"D:/my repos/x\" main");
  });
});

describe("the triage rule in the page's language and plain words (design, 23 Dec 2026)", () => {
  const tid = getT("id"), ten = getT("en");
  const cases = [
    triage("Add export", "Tambahkan tombol ekspor ke halaman laporan."),
    triage("Fix login", "Fix the login token check."),
    triage("Typo", "Fix a typo in the footer text."),
    triage("Something", "Make it better for the business."),
  ];
  it("every rule triage() gives is recognised: no G1, no Goal Baseline, in either language; the recorded English is the original", () => {
    for (const c of cases) {
      const w = ruleWords(tid, c.rule);
      expect([c.rule, w.original]).toEqual([c.rule, c.rule]);
      expect(w.text).not.toMatch(/\bG[123]\b|Goal Baseline/);
      expect(ruleWords(ten, c.rule).text).not.toMatch(/\bG[123]\b|Goal Baseline/);
    }
    expect(ruleWords(tid, 'A new feature or behaviour change: mentions "tambahkan". It needs a Goal Baseline and G1.').text)
      .toBe('Fitur baru atau perubahan perilaku: menyebut "tambahkan". Perlu rencana dan persetujuannya.');
  });
  it("a rule it does not know is shown as recorded", () => {
    expect(ruleWords(tid, "Some older rule.")).toEqual({ text: "Some older rule." });
  });
  it("the Triage step's stored sentence reads the same way, the old Planner wording too", () => {
    const full = 'Unclear or a business change: no light-path case fits. When in doubt, the full path with a Goal Baseline and G1. Next: System Analyst, then G1.';
    expect(storedText(tid, full)).toBe("Belum jelas atau perubahan bisnis: tidak ada kasus jalur ringan yang cocok. Bila ragu, jalur penuh dengan rencana dan persetujuannya. Berikutnya: Analis Sistem, lalu persetujuan rencana.");
    expect(storedText(ten, 'Small change: only "typo", behaviour stays the same, no high-risk category. System Analyst and G1 are skipped. Next: Software Engineer.'))
      .not.toMatch(/\bG1\b/);
    expect(storedText(ten, "x. Next: Planner, then G1.")).not.toMatch(/\bG1\b/);
  });
});

describe("a stop for a change outside the request's part (Alvien, 23 Dec 2026)", () => {
  // The engine parks it as qaLimit, so its card said QA did not pass it; the gate refused it and QA never ran.
  const T = Date.UTC(2026, 11, 23), M = { cost: 0.2, ms: 1000 };
  let r: RunState = triaged(intakeDone(areaResolved(newRun({ id: 1, title: "Fix a label", text: "The label says Recieve.", requester: "Rina", at: T, area: "checkout" }),
    { id: "checkout", name: "Cart and checkout", paths: ["src/checkout/"] }), T), T);
  for (let i = 0; i <= POLICY.rework; i++) r = areaRefused(r, "The change touches the area Product catalog.", T, M);
  const detail = (run: RunState) => ({ run: run as unknown as Record<string, unknown>, rules: { ci: POLICY.ci, rework: POLICY.rework, replan: POLICY.replan },
    viewer: { roles: ["Owner"], blocked: { g1: null, g2: null, g3: null, rollback: null, answer: null, parked: null, release: null }, moveFull: false } });
  it("says what happened and why in plain words, in both languages, without blaming QA", () => {
    expect([r.stage, r.parkCause]).toEqual(["parked", "qaLimit"]);
    expect(runWords(en, detail(r)).failure?.card).toMatchObject({
      what: "The change kept going outside the part this request is for.",
      cause: "The automatic check refused the change each time: it still wrote outside Cart and checkout. QA never saw it." });
    expect(runWords(id, detail(r)).failure?.card).toMatchObject({
      what: "Perubahannya terus keluar dari bagian yang dituju request ini.",
      cause: "Pemeriksaan otomatis menolak perubahan itu setiap kali: masih menulis di luar Cart and checkout. QA tidak pernah melihatnya." });
  });
  it("a QA limit that QA reached keeps its own words, and the engine's cause as recorded", () => {
    const qa = Object.fromEntries(lineCases())["parked qaLimit"]! as RunState;
    const card = runWords(en, detail(qa)).failure!.card;
    expect(card.what).toBe("QA did not pass the change within the limits.");
    expect(card.cause).toBe(qa.log.findLast((e) => e.card)!.card!.cause);
  });
});
