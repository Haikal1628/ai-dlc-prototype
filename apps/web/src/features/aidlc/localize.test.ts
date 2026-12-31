import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/client/api";
import { areaRefused, areaResolved, BLOCK_CODES, blockText, CONDITIONAL_AGENTS, failureCard, failureCode, intakeDone, newRun, POLICY, triaged, type BlockCode, type RunState } from "@starterkit/shared/aidlc/run";
import { lineCode, statusLine } from "@starterkit/shared/aidlc/status";
import { lineCases } from "@starterkit/shared/aidlc/line-fixtures.test-util";
import { getT } from "./i18n";
import { EVENT_TITLES, parseTitle, type EventTitleKey } from "@starterkit/shared/aidlc/event-titles";
import { technical } from "./i18n/technical.test-util";
import { blockWords, errorWords, failureWords, lineWords, runWords } from "./localize";
import { titleWords } from "./title-words";

/** Content-language ruling (a): words built from codes in the viewer's language; the English source kept as the original. */
const en = getT("en"), id = getT("id");
const AT = Date.UTC(2026, 11, 17, 2, 5);
const SAMPLE: Record<(typeof BLOCK_CODES)[number], BlockCode> = {
  notAt: { code: "notAt", d: "g2" }, alreadyDecided: { code: "alreadyDecided", person: "Dimas", at: AT }, applying: { code: "applying" },
  recorded: { code: "recorded" }, wrongRole: { code: "wrongRole", d: "g1", need: "Owner", have: "Approver" }, requestedRun: { code: "requestedRun" },
  decidedG1: { code: "decidedG1" }, directedCode: { code: "directedCode" },
  reasonRequired: { code: "reasonRequired" }, baselineChanged: { code: "baselineChanged", version: "v2" }, commitChanged: { code: "commitChanged", sha: "abcdef1" },
  untriedUnread: { code: "untriedUnread" }, notMember: { code: "notMember" }, cannotRequest: { code: "cannotRequest" }, needsRole: { code: "needsRole", act: "g2", role: "Approver", escalated: true },
  notLatestRelease: { code: "notLatestRelease", run: 12 }, killSwitchOn: { code: "killSwitchOn" }, productionBusy: { code: "productionBusy", run: 7 }, newerLive: { code: "newerLive", run: 8 },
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
    expect(blockWords(id, { code: "cannotRequest" }).text).toBe("Anda tidak bisa mengirim request: perlu Requester, Product Owner atau Admin.");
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
  it("names the agent whose turn it is, in both languages, never the stage's core role", () => {
    const turns = { BusinessAnalyst: "planning", Architect: "planning", Designer: "building", TestAutomation: "building", Security: "qa" } as const;
    const some = Object.values(Object.fromEntries(lineCases()))[0]!;
    for (const turn of CONDITIONAL_AGENTS) for (const extra of [{}, { reworks: 1, replanning: true }]) {
      const r = { ...some, applying: null, ...extra, stage: turns[turn], turn } as RunState;
      expect(lineCode(r), turn).toMatchObject({ turn });
      expect(lineWords(id, r).text, turn).toBe(id(`line.turn.${turn}`, { actor: id.actor(turn) }));
      expect(lineWords(id, r).text.startsWith(`${id.actor(turn)} sedang `), turn).toBe(true);
      expect(en(`line.turn.${turn}`, { actor: en.actor(turn) }), turn).toBe(statusLine(r));
    }
  });
  it("Indonesian with the English line as the original", () => {
    const r = Object.fromEntries(lineCases())["verified escalated"]!;
    expect(lineCode(r)).toEqual({ stage: "verified", escalated: true });
    expect(lineWords(id, r)).toEqual({ text: "Menunggu persetujuan akhir: apakah hasil kerjanya boleh masuk ke aplikasi.", original: statusLine(r) });
    expect(lineWords(en, r)).toEqual({ text: "Waiting for the final approval: whether the work goes into the app." });
  });
  it("no technical word in either language, whatever the stage: the log's own English says run, CI and rework", () => {
    for (const t of [en, id]) expect(technical(Object.fromEntries(lineCases().map(([name, r]) => [name, lineWords(t, r).text])), t.lang)).toEqual([]);
  });
  it("a conditional agent at work is named in both languages, not the stage's own agent", () => {
    const at = Object.fromEntries(lineCases()), turns = [["planning", "Architect"], ["building", "Designer"], ["qa", "Security"]] as const;
    for (const [stage, turn] of turns) {
      const r = { ...at["g1"]!, stage, turn } as RunState;
      expect(lineCode(r)).toMatchObject({ stage, turn });
      for (const t of [en, id]) expect(lineWords(t, r).text, `${t.lang} ${turn}`).toMatch(new RegExp(`^(The )?${t.actor(turn)} `));
    }
  });
  it("names the people who may decide when the server gave them: the requester is not always one of them", () => {
    const at = Object.fromEntries(lineCases());
    const mine = { you: true, names: ["Owen"] }, theirs = { you: false, names: ["Owen", "Ana", "Bayu"] };
    expect([lineWords(en, at["g1"]!, mine).text, lineWords(en, at["g1"]!, theirs).text]).toEqual([
      "Waiting on you or Owen to approve the plan.", "Waiting on Owen, Ana, or Bayu to approve the plan."]);
    expect(lineWords(en, at["parked ciLimit one left"]!, mine).text).toBe("Paused: The project's automatic checks kept failing. Waiting on you or Owen.");
    expect(lineWords(id, at["g1"]!, mine)).toEqual({ text: "Menunggu Anda atau Owen menyetujui rencana.", original: statusLine(at["g1"]!) });
    expect(lineWords(id, at["needsInput"]!, theirs).text).toBe("Menunggu Owen, Ana, atau Bayu menjawab pertanyaan.");
    // Without names (a log read elsewhere, an account that is gone): by role, as the log says it.
    for (const none of [null, { you: false, names: [] }]) {
      expect(lineWords(id, at["g1"]!, none).text).toBe("Menunggu pengirim request, Product Owner, atau Admin menyetujui rencana.");
      expect(lineWords(en, at["g1"]!, none).text).toBe("Waiting on the requester, a Product Owner or an Admin to approve the plan.");
    }
    expect(runWords(en, { run: at["g1"] as unknown as Record<string, unknown>, rules: { ci: 2, rework: 2, replan: 1 }, viewer: { roles: [], blocked: {} as never, moveFull: false, stop: false, reopen: false, tryAgain: false, review: null }, waitingFor: mine }).line.text)
      .toBe("Waiting on you or Owen to approve the plan.");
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
  it("in English too the card says it in plain words, not the log's: the cause stays, and no original beside it", () => {
    for (const [name, r] of parked) {
      const rec = failureCard(r, "Why.", POLICY)!, w = failureWords(en, failureCode(r, POLICY)!, rec);
      expect([w.card.cause, w.card.causedBy, w.original], name).toEqual([rec.cause, rec.causedBy, undefined]);
      const { what, impact, attempts, next } = w.card;
      expect(technical({ what, impact, attempts, next }, "en"), name).toEqual([]);
      for (const x of [what, impact, attempts, next]) expect(x, name).not.toMatch(/\{\w+\}|undefined/);
    }
    const r = Object.fromEntries(parked)["parked ciLimit one left"]!, rec = failureCard(r, "x", POLICY)!;
    expect([rec.what, failureWords(en, failureCode(r, POLICY)!, rec).card.what]).toEqual(["The project's tests kept failing in CI.", "The project's automatic checks kept failing."]);
  });
  it("numbers from the code", () => {
    const r = Object.fromEntries(parked)["parked ciLimit one left"]!;
    expect(failureWords(id, failureCode(r, POLICY)!, failureCard(r, "x", POLICY)!).card.attempts).toBe("Pengecekan berjalan 1 dari 2 kali; sisa 1. Total 5 kali di request ini.");
  });
});

describe("API errors", () => {
  it("a known code gets the catalog's words and keeps the server's English message as the original", () => {
    const e = new ApiError(409, "invalid_state", "The plan changed (now abc). Read the new version, then decide.");
    expect(errorWords(id, e)).toEqual({ text: "Request berubah saat Anda memutuskan. Baca lagi, lalu putuskan.", original: e.message });
    expect(errorWords(en, e)).toEqual({ text: e.message });
  });
  it("a refusal that gave its own reason says that, in the words the API client put it in", () => {
    const e = new ApiError(403, "forbidden", "Superadmin perlu peran di project ini.", "A Superadmin needs a role.", true);
    expect(errorWords(id, e)).toEqual({ text: "Superadmin perlu peran di project ini.", original: "A Superadmin needs a role." });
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
    viewer: { roles: ["Approver"], blocked: { g1: { code: "notAt" as const, d: "g1" }, g2: { code: "notAt" as const, d: "g2" }, g3: { code: "notAt" as const, d: "g3" }, rollback: { code: "notLatestRelease" as const, run: 12 }, answer: null, parked: { code: "wrongRole" as const, d: "parked", need: "Admin", have: "Approver" }, release: { code: "killSwitchOn" as const } }, moveFull: false, stop: false, reopen: false, tryAgain: false, review: null },
  };
  it("line, failure card and each gate's block, in Indonesian with the English kept", () => {
    const w = runWords(id, detail);
    expect(w.line.text).toBe("Diparkir: Pengecekan otomatis project terus gagal. Menunggu Admin.");
    expect(w.failure?.card.what).toBe("Pengecekan otomatis project terus gagal.");
    expect(w.failure?.original?.what).toBe("The project's tests kept failing in CI.");
    expect(w.blocked.answer).toBeNull();
    expect(blockWords(en, { code: "needsRole", act: "g3", role: "Owner", escalated: false }).text).toBe("Only the person who sent it, a Product Owner or an Admin decides this.");
    // Stopping one request is its sender's, a Product Owner's or an Admin's too, never "a Product Owner" alone.
    expect(blockWords(id, { code: "needsRole", act: "stop", role: "Owner", escalated: false })).toEqual({ text: "Hanya pengirimnya, Product Owner, atau Admin yang memutuskan ini.", original: "This person cannot decide whether this request stops: it is decided by the requester, a Product Owner or an Admin." });
    expect(w.blocked.rollback).toEqual({ text: "Hanya rilis terbaru yang bisa di-rollback: request 12 sedang live.", original: "Only the latest release can be rolled back: request 12 is live now." });
    expect(w.blocked.release?.text).toBe("Kill switch menyala: tidak ada yang dirilis sampai Admin project mematikannya.");
    expect(w.blocked.parked).toEqual({ text: "Request yang diparkir ini diputuskan oleh Admin. Anda melihat sebagai Admin.", original: "This paused request is decided by an Admin. You are viewing as Approver." });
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
      expect(w.original ?? w.text, title).toBe(title);
      expect(w.text, title).not.toMatch(/\{\w+\}|undefined/);
    }
  });
  it("parameters are worded too; a command or a file stays as written", () => {
    expect(titleWords(id, "Triage: light path, risk Medium").text).toBe("Triage: perubahan kecil, risiko sedang");
    expect(titleWords(id, "The question escalated").text).toBe("Pertanyaan: menunggu terlalu lama");
    expect(titleWords(id, "CI failed (1/2)").text).toBe("Pengecekan otomatis gagal (1 dari 2)");
    expect(titleWords(id, "Ran bun test").text).toBe("Menjalankan bun test");
  });
  it("in English a title that is plain already is shown as recorded, with no original", () => {
    expect(titleWords(en, "CI failed (1/2)")).toEqual({ text: "Automatic checks failed (1 of 2)", original: "CI failed (1/2)" });
    expect([titleWords(en, "QA verdict: FAIL").text, titleWords(id, "QA verdict: BLOCKED").text]).toEqual(["QA result: Failed", "Hasil QA: Terhambat"]);
  });
  it("a gate is named as people say it, in both languages, with the recorded title as the original (B9)", () => {
    expect(titleWords(en, "G1 approved")).toEqual({ text: "Plan approved", original: "G1 approved" });
    expect(titleWords(id, "G2: rework requested (1/2)")).toEqual({ text: "Persetujuan akhir: perbaikan diminta (1 dari 2)", original: "G2: rework requested (1/2)" });
    expect(titleWords(en, "G2 approval not applied").text).toBe("Final approval not applied");
    expect(titleWords(id, "G1 escalated").text).toBe("Persetujuan rencana: menunggu terlalu lama");
    for (const t of [en, id]) for (const title of Object.values(SAMPLE)) expect(titleWords(t, title).text, title).not.toMatch(/\bG[123]\b|Goal Baseline|\bCI\b|\b[Rr]ework\b|\b[Rr]eplan\b|\bPASS\b|run branch|effort (medium|high)/);
  });
  it("an unknown title (an older log's) is shown as recorded, with no translation, no original and no error", () => {
    expect(titleWords(id, "Request forwarded to the planner")).toEqual({ text: "Request forwarded to the planner" });
    expect(titleWords(id, "")).toEqual({ text: "" });
  });
});

describe("a stop for a change outside the request's part (Alvien, 23 Dec 2026)", () => {
  // The engine parks it as qaLimit, so its card said QA did not pass it; the gate refused it and QA never ran.
  const T = Date.UTC(2026, 11, 23), M = { cost: 0.2, ms: 1000 };
  let r: RunState = triaged(intakeDone(areaResolved(newRun({ id: 1, title: "Fix a label", text: "The label says Recieve.", requester: "Rina", at: T, area: "checkout" }),
    { id: "checkout", name: "Cart and checkout", paths: ["src/checkout/"] }), T), T);
  for (let i = 0; i <= POLICY.rework; i++) r = areaRefused(r, "The change touches the area Product catalog.", T, M);
  const detail = (run: RunState) => ({ run: run as unknown as Record<string, unknown>, rules: { ci: POLICY.ci, rework: POLICY.rework, replan: POLICY.replan },
    viewer: { roles: ["Owner"], blocked: { g1: null, g2: null, g3: null, rollback: null, answer: null, parked: null, release: null }, moveFull: false, stop: false, reopen: false, tryAgain: false, review: null } });
  it("says what happened and why in plain words, in both languages, without blaming QA", () => {
    expect([r.stage, r.parkCause]).toEqual(["parked", "qaLimit"]);
    expect(runWords(en, detail(r)).failure?.card).toMatchObject({
      what: "The change kept going outside the part this request is for.",
      cause: "The automatic check refused the change each time: it still wrote outside Cart and checkout. QA never saw it." });
    expect(runWords(id, detail(r)).failure?.card).toMatchObject({
      what: "Perubahannya terus keluar dari bagian yang dituju request ini.",
      cause: "Pengecekan otomatis menolak perubahan itu setiap kali: masih menulis di luar Cart and checkout. QA tidak pernah melihatnya." });
  });
  it("a QA limit that QA reached keeps its own words, and the engine's cause as recorded", () => {
    const qa = Object.fromEntries(lineCases())["parked qaLimit"]! as RunState;
    const card = runWords(en, detail(qa)).failure!.card;
    expect(card.what).toBe("QA did not pass the change within the limits.");
    expect(card.cause).toBe(qa.log.findLast((e) => e.card)!.card!.cause);
  });
});
