import { eventFlows } from "@starterkit/shared/aidlc/event-flows.test-util";
import { ACTOR_NAMES } from "@starterkit/shared/aidlc/names";
import { triage } from "@starterkit/shared/aidlc/triage";
import { pushText, takeText } from "@starterkit/shared/aidlc/source-push";
import { describe, expect, it } from "vitest";
import { getT } from "./i18n";
import { titleWords } from "./title-words";
import { storedText } from "./stored-text";
import { ruleWords } from "./triage-words";

const en = getT("en"), id = getT("id");
const CODE = /\bG[123]\b|Goal Baseline|\bPlanner\b|\bBuilder\b|\bApprover\b|\{\w+\}|undefined/;

describe("a run's log in plain words, both languages (B9)", () => {
  const log = eventFlows().flatMap((r) => r.log);
  // The scenarios' own words: what an agent, a person or a machine said is shown as written.
  const OWN = ["Goal Baseline changed.", "Bigger than it looked."];
  const strip = (s: string) => OWN.reduce((x, w) => x.replace(w, ""), s);
  it("no gate code, no Goal Baseline, no internal agent name, no unfilled place, in a sentence or a title", () => {
    for (const t of [en, id]) {
      expect(log.map((e) => storedText(t, e.text)).filter((s) => CODE.test(strip(s)))).toEqual([]);
      expect(log.map((e) => titleWords(t, e.title).text).filter((s) => CODE.test(s))).toEqual([]);
    }
  });
  it("every sentence the rules write is said in Indonesian: what is left in English is someone's own words", () => {
    const english = /\b(the|is|are|was|were|and|of|this|not|it)\b/i;
    const names = new RegExp([...new Set(Object.values(ACTOR_NAMES).flatMap((n) => [n.en, n.id]))].map((s) => s.replace(/[()]/g, "\\$&")).join("|"), "g");
    const own = /"[^"]*"|The (Goal Baseline|branch|start command|stop command|release command|rollback command|worker|change|total)\b[^.]*(\.|$)|the (branch|Goal Baseline)[^.]*\.|A locked test changed\.|Bigger than it looked\.|\S+\/\S+|\S+\.md|: The old export used it\./gi;
    const left = [...new Set(log.map((e) => storedText(id, e.text)))].filter((s) => english.test(s.replace(own, "").replace(names, "")));
    expect(left).toEqual([]);
  });
  it("reads as a person would say it", () => {
    expect(storedText(en, "One-page Goal Baseline, spec delta, plan, tasks and acceptance tests. Cost $0.10."))
      .toBe("A one-page plan, what changes in the spec, the steps, the tasks and the tests of what was asked. Cost $0.10.");
    expect(storedText(id, 'Goal Baseline agreed; the acceptance tests are locked next. Reason: "Looks right.".'))
      .toBe('Rencana disetujui; berikutnya tes sesuai request dikunci. Alasan: "Looks right.".');
    expect(storedText(id, "Dimas approved G2; git no longer matches it. Commits after the approved one (abc1234..def5678) changed src/a.ts."))
      .toBe("Dimas memberi persetujuan akhir, tetapi kodenya sudah tidak sama. Commit sesudahnya (abc1234..def5678) mengubah src/a.ts.");
    expect(storedText(en, "G1 waited past its time; the project Admin may now decide too. It is never approved by itself."))
      .toBe("Plan approval waited too long; the project Admin may now decide too. It is never approved by itself.");
  });
  it("the agents of a run: names and reasons in the page's language, none said as none", () => {
    expect(storedText(id, "Assigned: System Analyst (full path), Software Engineer (every run). Not assigned: UI/UX Designer (tasks.md has a screen task)."))
      .toBe("Yang bekerja: Analis Sistem (perubahan besar), Software Engineer (semua request). Yang tidak ikut: Desainer UI/UX (ada layar yang dibuat di rencana).");
    expect(storedText(en, "Assigned: QA Engineer (every run). Not assigned: none.")).toBe("Working on it: QA Engineer (every request). Not working on it: none.");
    expect(storedText(id, "Assigned: Software Engineer (every run). Not assigned: Solution Architect (role not enabled)."))
      .toBe("Yang bekerja: Software Engineer (semua request). Yang tidak ikut: Arsitek Solusi (dimatikan).");
    expect(storedText(id, "The light-path change is set aside; the work restarts on the full path. Changed: src/a.ts (1 lines), src/b.ts (12 lines)."))
      .toBe("Perubahan yang sudah dibuat disisihkan; pekerjaan dimulai lagi dengan rencana. Yang sempat diubah: src/a.ts (1 baris), src/b.ts (12 baris).");
  });
  it("an agent step names its agent by its display name, whichever the log used", () => {
    expect(storedText(id, "Planner, attempt 1.")).toBe("Analis Sistem, percobaan ke-1.");
    expect(storedText(id, "Software Engineer, attempt 1, started but its result was never recorded.")).toBe("Software Engineer, percobaan ke-1: sudah mulai, tetapi hasilnya tidak pernah tercatat.");
  });
  it("someone's own words stay as written, the fixed sentences around them do not", () => {
    expect(storedText(id, "The importer skips empty rows. Cost $0.10.")).toBe("The importer skips empty rows. Biaya $0.10.");
    expect(storedText(id, 'Every agent stops. Reason: "QA could not decide. Nothing to fix.".')).toBe('Semua agent berhenti. Alasan: "QA could not decide. Nothing to fix.".');
    expect(storedText(en, "Fix the Builder settings page")).toBe("Fix the Builder settings page");
    expect(storedText(id, "")).toBe("");
  });
  it("an older log: the internal names and an old next step read right too", () => {
    expect(storedText(en, "The Builder fixes the code.")).toBe(`The ${en.actor("Builder")} fixes the code.`);
    expect(storedText(en, "Nobody answered the Builder's question in time.")).toBe(`Nobody answered the ${en.actor("Builder")}'s question in time.`);
    expect(storedText(en, "Small change. Next: Business Analyst, then Planner and G1.")).toBe(`Small change. Next: ${en.actor("Planner")}, then plan approval.`);
    expect(storedText(en, "Planner and G1 are skipped. Next: Builder.")).toBe(`${en.actor("Planner")} and plan approval are skipped. Next: ${en.actor("Builder")}.`);
    const said = 'The Builder fixes the code. Reason: "The Builder page is wrong".';
    expect(storedText(en, said)).toBe(`The ${en.actor("Builder")} fixes the code. Reason: "The Builder page is wrong".`);
  });
});

describe("the source's lines in the run's log (F-A5): said in the page's language", () => {
  it("a send's outcome and a take read back to their words, values kept", () => {
    expect(storedText(id, pushText("sent", { source: "D:/work/app", sha: "abc1234" }))).toBe("Sudah di aplikasi dan dikirim ke D:/work/app sebagai abc1234.");
    expect(storedText(id, takeText("took", { source: "D:/work/app", n: "3" }))).toBe("Main terbaru dari D:/work/app diambil ke project ini (commit baru: 3).");
    expect(storedText(en, pushText("moved", { source: "D:/s", app: "App", copy: "\"D:/my repos/x\"" }))).toContain("git pull \"D:/my repos/x\" main");
  });
});

describe("the triage rule in the page's language and plain words (design, 23 Dec 2026)", () => {
  const cases = [
    triage("Add export", "Tambahkan tombol ekspor ke halaman laporan."), triage("Fix login", "Fix the login token check."), triage("Typo", "Fix a typo in the footer text."),
    triage("Something", "Make it better for the business."), triage("Broken page", "The page crashes."), triage("Broken page", "The page crashes. Steps to reproduce: open it."),
  ];
  it("every rule triage() gives is recognised, its word filled in; the recorded English is the original", () => {
    for (const c of cases) {
      const w = ruleWords(id, c.rule);
      expect([c.rule, w.original]).toEqual([c.rule, c.rule]);
      for (const t of [id, en]) expect(ruleWords(t, c.rule).text).not.toMatch(CODE);
    }
    expect(ruleWords(id, 'A new feature or behaviour change: mentions "tambahkan". It needs a Goal Baseline and G1.').text)
      .toBe('Fitur baru atau perubahan perilaku: menyebut "tambahkan". Perlu rencana dan persetujuannya.');
  });
  it("a rule it does not know is shown as recorded", () => {
    expect(ruleWords(id, "Some older rule.")).toEqual({ text: "Some older rule." });
  });
  it("the Triage step's stored sentence reads the same way", () => {
    expect(storedText(id, "Unclear or a business change: no light-path case fits. When in doubt, the full path with a Goal Baseline and G1. Next: System Analyst, then G1."))
      .toBe("Belum jelas atau perubahan bisnis: tidak terbaca sebagai perubahan kecil. Bila ragu, rencana dulu dan seseorang menyetujuinya. Berikutnya: Analis Sistem, lalu persetujuan rencana.");
    expect(storedText(en, "x. Next: Planner, then G1.")).toBe(`x. Next: ${en.actor("Planner")}, then plan approval.`);
  });
});
