import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACTOR_NAMES } from "./names";
import { POLICY, buildReady, ciResult, decideG1, effectApplied, intakeDone, newRun, planReady, qaResult, triaged, withBaseline } from "./run";

/**
 * Event texts are stored in the log and shown as they are (pesanan A8, PRD 1.09): they name an agent by the job name
 * people see (System Analyst, Software Engineer, QA Engineer), never by its id (Planner, Builder), and the six-agent
 * order: triage no longer announces a Business Analyst. Ids in code and event titles stay (pesanan rule 0.2, 0.3).
 */
const T = 1_800_000_000_000, M = { cost: 0.1, ms: 1000 };
const ID = /\b(Planner|Builder)\b/;

describe("the agent list of a run holds the six agents (PRD 4.5.3 point 2, 1.06)", () => {
  const FEATURE = { title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV." };
  it("a new run lists six: no Business Analyst and no QA Automation Engineer entry", () => {
    const r = triaged(intakeDone(newRun({ id: 1, ...FEATURE, requester: "Rina", at: T, roles: ["Architect", "Designer", "Security"] }), T), T);
    expect(r.roster!.map((e) => e.agent)).toEqual(["Planner", "Architect", "Designer", "Builder", "Security", "QA"]);
  });
  it("an old run that was given one of the two keeps its entry, so its log still reads", () => {
    const r = triaged(intakeDone(newRun({ id: 2, ...FEATURE, requester: "Rina", at: T, roles: ["BusinessAnalyst", "TestAutomation", "Security"] }), T), T);
    expect(r.roster!.map((e) => e.agent)).toEqual(["BusinessAnalyst", "Planner", "Architect", "Designer", "TestAutomation", "Builder", "Security", "QA"]);
  });
});

describe("event texts name agents by their display names (pesanan A8)", () => {
  it("no sentence in run.ts names the Planner or the Builder", () => {
    const src = readFileSync(new URL("./run.ts", import.meta.url), "utf8");
    const bad: string[] = [];
    src.split(/\r?\n/).forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      // Sentences only: a quoted or template text with a space in it, its ${...} parts taken out. A bare id ("Planner") is code.
      for (const m of line.matchAll(/"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
        const text = (m[1] ?? m[2] ?? "").replace(/\$\{[^}]*\}/g, "");
        if (text.includes(" ") && ID.test(text)) bad.push(`${i + 1}: ${text}`);
      }
    });
    expect(bad).toEqual([]);
  });

  it("a run's own log says System Analyst and Software Engineer, on both paths", () => {
    const full = triaged(intakeDone(newRun({ id: 1, title: "Export monthly report to CSV", text: "Admins download the monthly report as CSV.", requester: "Rina", at: T }), T), T);
    const light = triaged(intakeDone(newRun({ id: 2, title: "Fix typo in a label", text: "The label says Recieve.", requester: "Rina", at: T }), T), T);
    expect(full.log.map((e) => e.text).join("\n")).toContain(`Next: ${ACTOR_NAMES.Planner.en}, then G1.`);
    expect(light.log.map((e) => e.text).join("\n")).toContain(`${ACTOR_NAMES.Planner.en} and G1 are skipped. Next: ${ACTOR_NAMES.Builder.en}.`);
    // a red CI round, then a QA failure: the retry and the rework name the Software Engineer
    let r = decideG1(withBaseline(planReady(full, T, M), "a".repeat(64)), { person: "Rina", role: "Owner" }, "approve", "", T)!;
    r = effectApplied(r, { kind: "lock", sha: "b".repeat(40) }, T);
    r = ciResult(buildReady(r, T, M), false, T, 500);
    r = qaResult(ciResult(buildReady(r, T, M), true, T, 500), "FAIL", T, M, POLICY);
    const texts = [...full.log, ...light.log, ...r.log].map((e) => e.text).join("\n");
    expect(texts).toContain(`The ${ACTOR_NAMES.Builder.en} retries.`);
    expect(texts).toContain(`The ${ACTOR_NAMES.Builder.en} fixes the code from QA's findings.`);
    expect(texts).not.toMatch(ID);
    expect(texts).not.toMatch(/Business Analyst/);
  });
});
