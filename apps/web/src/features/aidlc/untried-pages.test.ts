import { createElement as h } from "react";
import { describe, expect, it } from "vitest";
import { evidenceOf } from "@starterkit/shared/aidlc/evidence";
import { toEvents, type RunEvent } from "@starterkit/shared/aidlc/events";
import { buildReady, checkAgain, ciResult, intakeDone, newRun, POLICY, qaResult, steps, triaged, withEvidence, type RunState, type Viewer } from "@starterkit/shared/aidlc/run";
import { activityEntries } from "./activity-entries";
import { CiTerminal } from "./components/ci-view";
import { QaColumns } from "./components/qa-view";
import { html } from "./components/render.test-util";
import { flowRows, kpis } from "./detail-model";
import { filesOf } from "./files-model";
import { g2View } from "./g2-model";
import { getT } from "./i18n";
import { aboutWords, stateWord } from "./lists-model";
import { deskStateText, networkOfRun } from "./network";
import { officeOf } from "./office-model";
import { rackOf } from "./office-monitor";
import { storyOf } from "./office-story";
import { stood } from "./run-place";
import { titleWords } from "./title-words";
import { ciRounds } from "./work-model";

/** An app whose tools are not on this computer: no page may read as if its checks had passed (peer's request, part 3). */
const en = getT("en"), id = getT("id"), NONE = { kind: "flutter" as const, missing: ["Flutter"] };
const v: Viewer = { person: "Rina", role: "Approver" };
const built = () => buildReady(triaged(intakeDone(newRun({ id: 1, title: "Fix the header text", text: "Fix the header text when no task is open.", requester: "Rina", at: 1 }), 1), 1), 2, { cost: 0.03, ms: 5 });
function verified(untried = true): RunState {
  const run = qaResult(ciResult(built(), true, 3, 5, POLICY, untried ? NONE : undefined), "PASS", 4, { cost: 0.01, ms: 5 });
  return withEvidence({ ...run, reviewSha: "c".repeat(40) }, evidenceOf({
    ci: { pass: true, round: 1, ...(untried ? { untried: NONE } : {}) }, qa: { verdict: "PASS", findings: [{ criterion: "The list shows", met: true, evidence: "lib/a.dart", proof: "code" }] },
    lockedUnchanged: true, configUnchanged: true, killSwitchActive: false, security: null, files: [{ path: "lib/a.dart", added: 2, removed: 1 }], risk: "Low",
  }));
}
/** The run's events as the engine keeps them: the checks' commands stand beside the run's own log, before the round's end. */
const eventsOf = (r: RunState): RunEvent[] => toEvents(r).flatMap((e): RunEvent[] => e.title !== "CI green, app not tried" ? [e]
  : [{ ...e, seq: e.seq - 0.5, kind: "command", title: "Did not run flutter test", text: "NOT RUN. Not on this computer: Flutter.", command: "flutter test", ms: 0 }, e]);
const run = verified(), log = eventsOf(run), tried = verified(false);
const office = (r: RunState) => officeOf(steps(r), networkOfRun(r));

describe("an app nobody has built or tried never reads as passed", () => {
  it("the final approval: neither the tests nor QA are said to have passed, and the checks are not counted as passed", () => {
    expect(g2View(run).said).toEqual(["ciUntried", "qaOnlyRead", "securityNotCalled"]);
    expect(g2View(run).checks).not.toHaveProperty("ci");
    expect(g2View(tried).said).toEqual(["ciPassed", "qaPassed", "qaReadOnly", "securityNotCalled"]);
    expect([aboutWords(en, "g2", run), aboutWords(en, "g2", tried)]).toEqual(["The code is written, but nobody has built or tried the app yet.", "Built and checked. The finished work is ready to check."]);
  });
  it("the run page: its steps, numbers and files", () => {
    const rows = flowRows(run, log, () => undefined, 9), of = (k: string) => rows.find((r) => r.key === k)!.outcome;
    expect(of("checks")).toEqual({ code: "checks", passed: false, untried: true, tone: "warn" });
    expect(of("qa")).toEqual({ code: "verdict", verdict: "PASS", onlyRead: true, tone: "warn" });
    expect([kpis(run, log, 9).checks.code, kpis(tried, toEvents(tried), 9).checks.code]).toEqual(["untried", "passed"]);
    const f = filesOf(run, log).items;
    expect([f.checks.mark, f.checks.rounds.map((r) => r.exit), f.review.mark]).toEqual(["untried", [null], "onlyRead"]);
  });
  it("See the work: the round, a check that did not run, and QA's result", () => {
    expect(ciRounds(log).map((r) => [r.result, r.checks.map((c) => c.notRun)])).toEqual([["untried", [true]]]);
    const ci = html(h(CiTerminal, { events: log, max: null })), qa = html(h(QaColumns, { events: log }));
    expect(ci).toContain("nothing failed, app not tried");
    expect(ci).toContain('data-status="notRun"');
    expect(ci).not.toMatch(/>passed<|>running</);
    expect(qa).toContain("Nobody has built or tried the app.");
    expect(qa).not.toContain("Passed");
  });
  it("the 3D office and the network: the lamp, the rack and the gate", () => {
    expect([office(run).ci, office(tried).ci]).toEqual(["untried", "pass"]);
    const gate = networkOfRun(run).columns.flat().find((d) => d.id === "ci")!;
    expect([deskStateText(en, gate), deskStateText(id, gate)]).toEqual(["nothing failed, app not tried", "tidak ada yang gagal, aplikasi belum dicoba"]);
    expect(rackOf(en, log, "untried", null)).toMatchObject({ side: "nothing failed, app not tried", rows: [{ dot: "open", end: { text: "did not run" } }] });
  });
  it("the history and the lists, in both languages", () => {
    const shown = activityEntries(log, () => undefined).rows.filter((e) => !e.system).map((e) => e.title);
    expect(shown).toContain("CI green, app not tried");
    for (const t of [en, id]) for (const title of ["CI green, app not tried", "App still not tried", "App checked again", "App tried", "Not released"]) {
      const w = titleWords(t, title).text;
      expect(w, title).not.toMatch(/passed|lulus|lolos|CI/);
      if (t === id) expect(w, title).not.toBe(title);
    }
    expect([stateWord(en, { ...run, stage: "merged" }), stateWord(en, { ...tried, stage: "merged" })]).toEqual(["Added to the app, not tried yet", "Added to the app"]);
  });
  it("checked again without the tools it stands where it stood, before the approval or after", () => {
    for (const stage of ["verified", "merged"] as const) {
      const merged = { actor: "Orchestrator" as const, title: "Merged", text: "", at: 5 };
      const before = { ...run, stage, ...(stage === "merged" ? { log: [...run.log, merged] } : {}) } as RunState;
      const at = checkAgain(before, v, "", 6)!;
      expect([at.stage, office(at).ci]).toEqual(["ci", "run"]);
      const after = ciResult(at, true, 7, 5, POLICY, NONE);
      expect([after.stage, office(after).ci, kpis(after, toEvents(after), 9).checks.code]).toEqual([stage, "untried", "untried"]);
      expect(stood({ ...after, stage: "parked", from: "parked" } as RunState).from).toBe(stage);
      const story = storyOf(toEvents(after), { scene: office(after) });
      expect(story.folder!.at).toBe(stage === "merged" ? "archive" : "table");
    }
  });
});
