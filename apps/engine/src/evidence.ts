import { runCostText, type RunState } from "@starterkit/shared/aidlc/run";
import type { QaOut } from "./agents";
import type { CiRun } from "./ci";

/** What the Orchestrator measured for the evidence bundle; every value comes from git, CI or the run, none from an agent. */
export interface EvidenceFacts {
  goalBaseline: string | null;
  ci: CiRun | null;
  acceptanceTests: string[];
  lockedUnchanged: boolean;
  changedFiles: string[];
  testsChanged: string[];
  /** Unit tests the Builder added or changed: tests changed outside the locked paths. */
  builderTests: string[];
  projectConfigUnchanged: boolean;
  killSwitchActive: boolean;
  qa: QaOut | null;
  /** The event log exported beside the bundle (design ruling E5.2b): up to which event, and its sha256. */
  eventLog?: { seq: number; sha256: string } | null;
}

const list = (xs: string[], none: string) => (xs.length ? xs.map((x) => `- \`${x}\``).join("\n") : `- ${none}`);
const yes = (b: boolean) => (b ? "yes" : "**no**");

/** The evidence bundle of PRD §12.6, in its fixed reading order: the Goal Baseline and proof first, AI comments last. */
export function evidenceMarkdown(r: RunState, f: EvidenceFacts): string {
  const ms = r.log.reduce((n, e) => n + (e.ms ?? 0), 0);
  const ci = f.ci;
  const qa = f.qa;
  return [
    `# Evidence bundle: run ${r.id}, ${r.title}`,
    "",
    "## 1. Goal Baseline",
    f.goalBaseline ?? `Light path: no Goal Baseline. Request: ${r.title}. ${r.text}`,
    "",
    "## 2. CI results",
    ci ? `${ci.pass ? "Green" : "Red"} on the last round. CI rounds failed this run: ${r.totals.ci}.` : "CI has not run.",
    ...(ci ? ci.commands.map((c) => `- \`${c.command}\`: exit ${c.exit}, ${c.ms} ms`) : []),
    "",
    "## 3. Acceptance tests",
    list(f.acceptanceTests, "none"),
    `Locked acceptance tests unchanged: ${yes(f.lockedUnchanged)}`,
    "",
    "## 4. Diff against the baseline",
    "Files changed:",
    list(f.changedFiles, "none"),
    "Tests changed:",
    list(f.testsChanged, "none"),
    `Unit tests added or changed by the Builder: ${f.builderTests.length ? `yes (${f.builderTests.map((t) => `\`${t}\``).join(", ")})` : "**no**"}`,
    "",
    "## 5. QA verdict",
    qa ? `**${qa.verdict}**${qa.blockedBy ? ` (blocked by: ${qa.blockedBy})` : ""}` : "No verdict.",
    ...(qa ? qa.findings.map((x) => `- ${x.criterion}: ${x.met ? "met" : "not met"}. ${x.evidence}`) : []),
    "",
    "## 6. Security controls",
    "- Agents run without tokens or keys (scrubbed environment) and never commit: the Orchestrator applies gated changes.",
    `- Project configuration unchanged from the base branch: ${yes(f.projectConfigUnchanged)}`,
    `- Kill switch inactive: ${yes(!f.killSwitchActive)}`,
    f.eventLog ? `- Event log exported with this bundle: \`events.jsonl\`, events 1 to ${f.eventLog.seq}, sha256 \`${f.eventLog.sha256}\`.` : "- Event log: not exported.",
    "",
    "## 7. Cost and duration",
    `- Cost: ${runCostText(r)} (failed attempts included). Agent and CI time: ${Math.round(ms / 1000)} s.`,
    `- Attempts: CI failures ${r.totals.ci}, reworks ${r.totals.reworks}, replans ${r.totals.replans}.`,
    `- Models: Planner ${r.models.Planner}; Builder ${r.models.Builder}; QA ${r.models.QA}. Policy ${r.policyVersion}.`,
    "",
    "## 8. AI comments",
    "<details><summary>QA's notes (read after the evidence above)</summary>",
    "",
    qa?.note ?? "No comments.",
    "",
    "</details>",
    "",
  ].join("\n");
}
