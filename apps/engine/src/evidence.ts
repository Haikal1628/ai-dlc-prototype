import type { Proof } from "@starterkit/shared/aidlc/evidence";
import { actorName } from "@starterkit/shared/aidlc/names";
import { AGENTS, isAgentActor, runCostText, type RunState } from "@starterkit/shared/aidlc/run";
import type { QaOut, SecurityFinding } from "./agents";
import type { CiRun } from "./ci";
import { visibleText } from "./request-text";
import { missingText, UNTRIED_KIND } from "@starterkit/shared/aidlc/untried";

/** What the Orchestrator measured for the evidence bundle; every value comes from git, CI or the run, none from an agent. */
export interface EvidenceFacts {
  goalBaseline: string | null;
  ci: CiRun | null;
  acceptanceTests: string[];
  lockedUnchanged: boolean;
  /** Old tests the approved plan took out of the checks, one line each. */
  retired?: string[];
  changedFiles: string[];
  testsChanged: string[];
  /** Unit tests the Builder added or changed: tests changed outside the locked paths. */
  builderTests: string[];
  projectConfigUnchanged: boolean;
  killSwitchActive: boolean;
  qa: QaOut | null;
  /** The event log exported beside the bundle (design ruling E5.2b): up to which event, and its sha256. */
  eventLog?: { seq: number; sha256: string } | null;
  /** The Security Engineer's last findings, when it reviewed this run (PRD §4.5): Low ones are notes for G2. */
  security?: SecurityFinding[] | null;
  /** The Solution Architect's review, an opinion for G1 kept with the AI comments. */
  architectureReview?: string | null;
  /** Where the Software Engineer says its change departs from the plan or design.md (`departures.md`); null: not reported. */
  departures?: string[] | null;
  /** The "Differs from the plan" section of the UI/UX Designer's design.md, when it wrote one. */
  designDiffers?: string | null;
}

/** The engine's record of the Software Engineer's departures, beside the run's other files; the list again as data at its end. */
export const DEPARTURES = "departures.md";
export function departuresMarkdown(d: string[]): string {
  return [
    "# Departures from the plan",
    "",
    "The Software Engineer's own account of where its change does not do what the plan (spec.md, plan.md) or design.md says.",
    "",
    ...(d.length ? d.map((x) => `- ${x}`) : ["None reported: the change follows the plan and design.md, by the Software Engineer's account."]),
    "",
    `<!-- departures: ${JSON.stringify(d)} -->`,
    "",
  ].join("\n");
}
export function readDepartures(text: string): string[] | null {
  const m = text.match(/<!-- departures: (.*) -->/);
  try { const x: unknown = m ? JSON.parse(m[1]!) : null; return Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : null; } catch { return null; }
}
/** The design's "Differs from the plan" section, up to the next heading of the same or a higher level; null without one. */
export function designDiffers(design: string): string | null {
  const lines = design.split(/\r?\n/);
  const at = lines.findIndex((l) => /^#{1,6}\s+differs from the plan\s*$/i.test(l.trim()));
  if (at < 0) return null;
  const level = lines[at]!.trim().match(/^#+/)![0].length;
  const end = lines.findIndex((l, i) => i > at && /^#{1,6}\s/.test(l.trim()) && l.trim().match(/^#+/)![0].length <= level);
  const body = lines.slice(at + 1, end < 0 ? undefined : end).join("\n").trim();
  return body || null;
}

const list = (xs: string[], none: string) => (xs.length ? xs.map((x) => `- \`${x}\``).join("\n") : `- ${none}`);
const PROOF_WORDS: Record<Proof, string> = { test: "checked by a test", picture: "seen in a picture", code: "only read in the code" };
const yes = (b: boolean) => (b ? "yes" : "**no**");

/** The evidence bundle of PRD §12.6, in its fixed reading order: the Goal Baseline and proof first, AI comments last. */
export function evidenceMarkdown(r: RunState, f: EvidenceFacts): string {
  const ms = r.log.reduce((n, e) => n + (e.ms ?? 0), 0);
  const ci = f.ci;
  const qa = f.qa;
  const sec = f.security ?? null;
  const spent = new Map<string, number>();
  for (const e of r.log) if (isAgentActor(e.actor) && e.cost) spent.set(e.actor, (spent.get(e.actor) ?? 0) + e.cost);
  const perAgent = AGENTS.filter((a) => spent.has(a)).map((a) => `${actorName(a)} $${spent.get(a)!.toFixed(2)}`);
  const models = AGENTS.filter((a) => r.models[a]).map((a) => `${actorName(a)} ${r.models[a]}`);
  return [
    `# Evidence bundle: run ${r.id}, ${r.title}`,
    "",
    "## 1. Goal Baseline",
    f.goalBaseline ?? `Light path: no Goal Baseline. Request: ${visibleText(r.title)}. ${visibleText(r.text)}`,
    "",
    "## 2. CI results",
    ...(ci?.untried ? [`**NOT BUILT OR TRIED.** Nobody has built or run this ${UNTRIED_KIND[ci.untried.kind]} app. Not on this computer: ${missingText(ci.untried)}. Green below means only that what can run here passes.`, ""] : []),
    ci ? `${ci.pass ? "Green" : "Red"} on the last round. CI rounds failed this run: ${r.totals.ci}.` : "CI has not run.",
    ...(ci ? ci.commands.map((c) => c.notRun ? `- \`${c.command}\`: did not run` : `- \`${c.command}\`: exit ${c.exit}, ${c.ms} ms${ci.pass && c.exit ? " (it could not run here, so nobody saw the page in a browser)" : ""}`) : []),
    "",
    "## 3. Acceptance tests",
    list(f.acceptanceTests, "none"),
    `Locked acceptance tests unchanged: ${yes(f.lockedUnchanged)}${f.retired?.length ? ", but for the old ones the approved plan retired:" : ""}`,
    ...(f.retired ?? []).map((x) => `- ${x}`),
    "",
    "## 4. Diff against the baseline",
    "Files changed:",
    list(f.changedFiles, "none"),
    "Tests changed:",
    list(f.testsChanged, "none"),
    `Unit tests added or changed by the Builder: ${f.builderTests.length ? `yes (${f.builderTests.map((t) => `\`${t}\``).join(", ")})` : "**no**"}`,
    "Departures from the plan or design.md (the Software Engineer's own account, `departures.md`):",
    ...(f.departures == null ? ["- not reported"] : f.departures.length ? f.departures.map((x) => `- ${x}`) : ["- none reported"]),
    "",
    "## 5. QA verdict",
    qa ? `**${qa.verdict}**${qa.blockedBy ? ` (blocked by: ${qa.blockedBy})` : ""}` : "No verdict.",
    ...(qa ? qa.findings.map((x) => `- ${x.criterion}: ${x.met ? "met" : "not met"}${x.proof ? ` (${PROOF_WORDS[x.proof]})` : ""}. ${x.evidence}`) : []),
    ...(qa ? ["Not checked, in QA's own words:", ...(qa.notChecked == null ? ["- not reported"] : qa.notChecked.length ? qa.notChecked.map((x) => `- ${x}`) : ["- nothing left unchecked"])] : []),
    "",
    "## 6. Security controls",
    "- Agents run without tokens or keys (scrubbed environment) and never commit: the Orchestrator applies gated changes.",
    `- Project configuration unchanged from the base branch: ${yes(f.projectConfigUnchanged)}`,
    `- Kill switch inactive: ${yes(!f.killSwitchActive)}`,
    sec ? `- Security Engineer review: ${sec.length ? ["Critical", "High", "Medium", "Low"].map((l) => `${sec.filter((x) => x.level === l).length} ${l}`).join(", ") : "no finding"}; open findings Medium and up: ${sec.filter((x) => x.level !== "Low").length} (\`security-review.md\`).` : "- Security Engineer review: not called (no high-risk path in the diff, or the role is not enabled).",
    f.eventLog ? `- Event log exported with this bundle: \`events.jsonl\`, events 1 to ${f.eventLog.seq}, sha256 \`${f.eventLog.sha256}\`.` : "- Event log: not exported.",
    "",
    "## 7. Cost and duration",
    `- Cost: ${runCostText(r)} (failed attempts included). Agent and CI time: ${Math.round(ms / 1000)} s.`,
    `- Attempts: CI failures ${r.totals.ci}, reworks ${r.totals.reworks}, replans ${r.totals.replans}.`,
    ...(perAgent.length ? [`- Cost per agent: ${perAgent.join("; ")}.`] : []),
    `- Models: ${models.join("; ")}. Policy ${r.policyVersion}.`,
    "",
    "## 8. AI comments",
    "<details><summary>QA's notes (read after the evidence above)</summary>",
    "",
    qa?.note ?? "No comments.",
    "",
    "</details>",
    ...(sec?.some((x) => x.level === "Low") ? ["", "<details><summary>Security Engineer's Low findings (notes, not failures)</summary>", "",
      ...sec.filter((x) => x.level === "Low").map((x) => `- ${x.title}${x.file ? ` (\`${x.file}\`)` : ""}: ${x.advice}`), "", "</details>"] : []),
    ...(f.architectureReview ? ["", "<details><summary>Solution Architect's review (an opinion given before G1)</summary>", "", f.architectureReview.trim(), "", "</details>"] : []),
    ...(f.designDiffers ? ["", "<details><summary>UI/UX Designer's suggestions that differ from the approved plan (not built unless listed as a departure)</summary>", "", f.designDiffers, "", "</details>"] : []),
    "",
  ].join("\n");
}
