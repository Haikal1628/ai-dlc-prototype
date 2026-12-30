import { describe, expect, it } from "vitest";
import { eventFlows } from "./event-flows.test-util";
import { EVENT_TEXTS, readText, type EventTextKey, type TextPiece } from "./event-texts";
import { healthText, readinessText } from "./deploy";
import { triage } from "./triage";
import { TRIAGE_RULES } from "./triage-rules";

const keys = (text: string) => readText(text).filter((p) => typeof p !== "string").map((p) => ("rule" in p ? `rule.${p.rule}` : p.key));
const unknown = (text: string) => readText(text).filter((p): p is string => typeof p === "string").join("").trim();
/** What the scenarios put in as an agent's, a person's or a machine's own words: no entry, shown as written. */
const OWN_WORDS = [
  "A locked test changed.", "Run cap reached.", "Default: CSV uses commas.", "One. Two.", "The Goal Baseline changed.", "The branch moved.",
  "the Goal Baseline changed.", "the branch moved.", "The start command exited 1.", "The stop command exited 1.", "The release command exited 1.",
  "The rollback command failed (1).", "The change touched 5 files.", "The worker cannot go on.",
];

describe("event texts", () => {
  const texts = [...new Set(eventFlows().flatMap((r) => r.log.map((e) => e.text)))].filter(Boolean).sort();
  it("every sentence the run rules write has an entry; only a person's or an agent's own words are left as written", () => {
    const left = texts.map((t) => [t, OWN_WORDS.reduce((s, w) => s.replace(w, ""), unknown(t)).trim()]).filter(([, u]) => u);
    expect(left).toEqual([]);
    expect(texts.length).toBeGreaterThan(100);
  });
  it("the pieces put back together are the recorded text", () => {
    const back = (p: TextPiece) => typeof p === "string" ? p
      : ("rule" in p ? TRIAGE_RULES[p.rule] : EVENT_TEXTS[p.key] as string).replace(/\{(\w+)\}/g, (_, v: string) => p.vars[v]!);
    for (const t of texts) {
      const joined = readText(t).map(back).join("");
      expect(joined.replaceAll("check(s)", "check"), t).toBe(t.replaceAll(" checks (", " check ("));
    }
  });
  it("every triage reason is read, with the word it saw", () => {
    const said = [
      ["Add export", "Add an export button."], ["Login", "The login page."], ["Typo", "A typo in the footer."],
      ["Broken page", "The page crashes."], ["Broken page", "The page crashes. Steps to reproduce: open it."], ["Something", "Make it better."],
    ].map(([a, b]) => readText(triage(a!, b!).rule));
    for (const p of said) expect(p).toHaveLength(1);
    expect(said.map((p) => (p[0] as { rule: string }).rule).sort()).toEqual(Object.keys(TRIAGE_RULES).filter((k) => k !== "bugOld" && k !== "product").sort());
    expect(readText('A bug without clear reproduction steps is unclear: mentions "crash". When in doubt, the full path.')).toEqual([{ rule: "bug", vars: { word: "crash" } }]);
  });
  it("the deploy's readiness and health sentences are read in every form", () => {
    const key = (set: boolean, name = "DEPLOY_TOKEN") => ({ name, set });
    for (const r of [{ config: true, secrets: [] }, { config: true, secrets: [key(true)] }, { config: true, secrets: [key(false)] }, { config: true, secrets: [key(false), key(false, "API_KEY")] }, { config: false, secrets: [] }]) {
      expect(unknown(readinessText(r)), readinessText(r)).toBe("");
    }
    expect(unknown(readinessText({ config: false, secrets: [], problem: "staging.url is missing" }))).toBe("staging.url is missing.");
    for (const target of ["staging", "production"] as const) for (const status of [200, 503, null]) for (const checks of [1, 3]) {
      const t = healthText({ target, status, checks, ms: 5, ok: status === 200, url: "http://127.0.0.1:4801/health" });
      expect(unknown(t), t).toBe("");
    }
  });
  it("a person's reason is one value, whatever it says, and the escalation note after it is still read", () => {
    const said = 'Every agent stops. Reason: "QA could not decide. See \"x\". Nothing to fix.". Decided through escalation by the project Admin; the decision belonged to the Owners.';
    expect(keys(said)).toEqual(["agentsStop", "reason", "viaOwners"]);
    expect(readText(said).find((p) => typeof p !== "string" && "key" in p && p.key === "reason")).toMatchObject({ vars: { reason: 'QA could not decide. See "x". Nothing to fix.' } });
  });
  it("an answer, a review note and an error message are kept whole", () => {
    expect(readText('"Which delimiter? A comma?" Answer: comma. Nothing to fix.. Decided through escalation by the project Admin; the decision belonged to the Owners.'))
      .toEqual([{ key: "answered", vars: { question: "Which delimiter? A comma?", answer: "comma. Nothing to fix." } }, " ", { key: "viaOwners", vars: {} }]);
    expect(readText("Confirmed: no defect found. Not blind: QA's verdict was read first. Nothing to fix. I looked."))
      .toEqual([{ key: "reviewNone", vars: {} }, " ", { key: "seen", vars: { rest: "Nothing to fix. I looked." } }]);
    expect(readText("The gate could not check the change: spawn git ENOENT. Not healthy.")).toEqual([{ key: "gateError", vars: { rest: "spawn git ENOENT. Not healthy." } }]);
  });
  it("own words between known sentences stay as written, and reading goes on after them", () => {
    expect(readText("The importer skips empty rows. Checked by hand.\n- one\n- two Cost $0.10.")).toEqual(["The importer skips empty rows. Checked by hand.\n- one\n- two Cost $0.10."]);
    expect(readText("The importer skips empty rows. Cost $0.10.")).toEqual(["The importer skips empty rows. ", { key: "cost", vars: { cost: "$0.10" } }]);
    expect(readText("")).toEqual([]);
    expect(readText("no full stop")).toEqual(["no full stop"]);
    expect(readText("\n\n  spaced")).toEqual(["\n\n  spaced"]);
  });
  it("a name with a full stop in it stays whole on screen", () => {
    expect(readText("M. Haikal approved G2; git no longer matches it.").at(-1)).toMatchObject({ key: "staleWork", vars: { person: "Haikal" } });
  });
  it("an older log's agent names are read as today's", () => {
    expect(keys("CI round 2 of 3 used. The Builder retries.")).toEqual(["checksRound", "retries"]);
    expect(keys("Reworks used up. The Planner rewrites the plan and tasks.")).toEqual(["reworksUsed", "replans"]);
    expect(keys("Planner and G1 are skipped. Next: Builder.")).toEqual(["nextBuild"]);
  });
  it("no entry hides behind an earlier one: each recorded sentence reads back as itself", () => {
    const VALUE: Record<string, string> = {
      n: "3", m: "2", max: "4", low: "1", medium: "2", high: "3", critical: "0", pid: "4242", status: "503", ms: "12", run: "7", cost: "$1.20", cap: "$1.00", sha: "abc1234",
      url: "http://127.0.0.1:4801/health", branch: "aidlc/run-7", gate: "G1", agent: "QA Engineer", from: "Software Engineer",
    };
    for (const [key, tpl] of Object.entries(EVENT_TEXTS) as [EventTextKey, string][]) {
      const text = tpl.replace(/\{(\w+)\}/g, (_, v: string) => VALUE[v] ?? "x/y.ts").replace("check(s)", "checks");
      expect(readText(text).map((p) => (typeof p === "string" ? p : "key" in p ? p.key : p.rule)), text).toEqual([key]);
    }
  });
});
