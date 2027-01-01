/**
 * The steps of the AI-DLC run state machine: every function here takes a run and returns the run after something happened. What only
 * reads a run stays in `run.ts`, which gives these too (`export *`), so whoever needs both imports one file. They are apart because
 * a page that only shows a run must not load them (DEC-067): the triage words, the readers of a person's words and the log's texts
 * come with them. Nothing at the top level here may use a value of `run.ts` before a function is called: the two import each other.
 */
import { type Effort, effortOnTry } from "./model";
import { ACTOR_NAMES } from "./names";
import { healthText, readinessOk, readinessText, releaseBlockText, validHealth, validReadiness, validReleaseBlock, type Health, type Readiness, type ReleaseBlock } from "./deploy";
import type { PlanField } from "./plan-summary";
import { EVIDENCE_CRITERIA_MAX, type QaCriterion } from "./evidence";
import { findingList, type Finding } from "./findings";
import type { ProductPiece, ProductQuestion, ProductProposal } from "./product";
import type { Stage } from "./stages";
import { TRIAGE_RULES } from "./triage-rules";
import { triage } from "./triage";
import { chosenKind, kindAfter, kindAnswered } from "./build-words";
import { CI_GREEN, CI_UNTRIED, missingText, untriedOf, UNTRIED_KIND, type Untried } from "./untried";
import { mayWriteCode, noProjectFile, topFile } from "./writable";
import {
  APPLYING_PROBLEM, COST_UNKNOWN, DEPLOY_STAGES, DEPLOY_STOPS, ENDED, LOG_REASON_MAX, LOOK_CHECK, LOOK_ROUNDS, PIECE_AGENT, POLICY, QA_NO_ANSWER, QA_VERDICT_TEXT,
  REVIEW_TEXT, SEVERITIES, STANDSTILL, STRUCTURE_CHECK, SYSTEM_STOPS, add, assigned, baseRoster, blockReason, decisionProblem, deploySha,
  designsFirst, enabled, enter, ev, findsCause, firstOn, isDeployEffect, isEnded, lastRelease, park, parkedWays, rostered, runCost, turnOf,
  usd, usedOf, why, withSuggestion, withTurn,
} from "./run";
import type {
  Agent, Area, BlockedBy, Clash, DecisionNote, DirectionKind, Effect, LogEv, Meter, OpenCriterion, ParkCause, ParkedWay, Path, Policy, Question,
  ReviewLabel, Risk, RosterEntry, RunPreview, RunState, SetAside, Severity, SystemStop, Triage, Verdict, Viewer,
} from "./run";

const only = <R extends RunState>(r: R, s: Stage): boolean => r.stage === s;

/** The Orchestrator took the request snapshot. */
export function intakeDone<R extends RunState>(r: R, at: number): R {
  if (!only(r, "intake")) return r;
  return enter(r, "triage", at, ev("Orchestrator", "Request snapshot taken", "Title and description saved as request.md. Triage by the written rubric starts.", at, r.area ? { area: r.area } : {}));
}
/** A product plan is documents only: nothing of it runs. */
const PRODUCT_TRIAGE: Triage = { path: "full", risk: "Low", rule: TRIAGE_RULES.product };
const productRoster = (r: RunState): RosterEntry[] => (["Planner", "Architect", "Designer", "Builder", "Security", "QA"] as const).map((agent) => {
  const on = agent !== "Builder" && agent !== "Security" && !(agent === "QA" && r.product!.from === "code");
  return { agent, assigned: on, reason: on ? "productPlan" : "documentsOnly" };
});
/** Triage by the rubric: the full path goes to the Planner, the light path to the Builder. */
export function triaged<R extends RunState>(r: R, at: number): R {
  if (!only(r, "triage")) return r;
  if (r.product) {
    const doc = enter({ ...r, triage: PRODUCT_TRIAGE }, "planning", at, ev("Orchestrator", "Triage: full path, risk Low", `${PRODUCT_TRIAGE.rule} Next: the product's PRD.`, at));
    return rostered(doc, productRoster(r), at, "Agents for this run");
  }
  const t = triage(r.title, r.text);
  const roles = { ...r, triage: t };
  const ba = t.path === "full" && enabled(roles, "BusinessAnalyst");
  const nr = enter(roles, t.path === "full" ? "planning" : "building", at, ev("Orchestrator", `Triage: ${t.path} path, risk ${t.risk}`,
    `${t.rule} ${t.path === "full" ? "Next: System Analyst, then G1." : "System Analyst and G1 are skipped. Next: Software Engineer."}`, at));
  return withTurn(rostered(nr, baseRoster(nr, t.path), at, "Agents for this run"), ba ? "BusinessAnalyst" : null);
}
/** An agent needs a person: the run waits (needs input) and goes back to the same step once an Owner answers (§5.4). */
export function askQuestion<R extends RunState>(r: R, by: Agent, q: Question, at: number, m?: Meter): R {
  if (!only(r, "planning") && !only(r, "building")) return r;
  const asked = withSuggestion(q);
  // The suggestion goes into the log too (review C2), so the events, not only the record, say what the AI suggested.
  const hint = asked.suggested !== undefined ? ` AI suggests "${asked.options[asked.suggested]}": ${asked.suggestedWhy}` : "";
  return enter({ ...r, question: asked, resume: r.stage }, "needsInput", at,
    ev(by, "Blocking question for the Owner", `"${q.text}" The run waits until an Owner answers.${hint}`, at, m ? { cost: m.cost, ms: m.ms } : {}));
}
/** The Planner finished: the Goal Baseline waits for G1, or after a replan the Builder starts again. */
export function planReady<R extends RunState>(r: R, at: number, m: Meter, defaults: string[] = []): R {
  if (!only(r, "planning")) return r;
  if (r.replanning) {
    return enter({ ...r, replanning: false }, "building", at, ev("Planner", "Replan ready",
      `New plan and tasks after the reworks ran out. Goal Baseline and locked tests unchanged. Cost ${usd(m.cost)}.`, at, { ...m }));
  }
  const done = [
    ev("Planner", "Goal Baseline, spec and acceptance tests ready", `One-page Goal Baseline, spec delta, plan, tasks and acceptance tests. Cost ${usd(m.cost)}.`, at, { ...m }),
    ...defaults.map((d) => ev("Planner", "Non-blocking question answered by default", d, at)),
  ];
  // The Solution Architect reviews the plan before G1 (PRD §4.5.2); a G1 "change" goes through it again.
  if (assigned(r, "Architect")) return add({ ...r, turn: "Architect" }, ...done);
  return planned(r, at, ...done);
}
/** How often a plan goes back by itself for where it puts files, before a person is asked. */
const PLAN_BACKS = 2;
/** The plan puts new files where the project's code structure has no place for them (PRD 19.4 S-3): it is written again before anyone reads it. */
export function planMisplaced<R extends RunState>(r: R, reason: string, at: number, m: Meter, by: "Planner" | "Architect" = "Planner"): R {
  if (!only(r, "planning")) return r;
  const since = r.log.slice(r.log.findLastIndex((e) => e.person || e.title === "Run parked") + 1);
  if (since.filter((e) => e.title === "Plan sent back").length >= PLAN_BACKS) return gateFailed(r, reason, at, m, by);
  return add(r, ev(by, "Change refused", "The agent's change was undone by the gate.", at, { cost: m.cost, ms: m.ms }), ev("Orchestrator", "Plan sent back", reason, at));
}
const PIECE_DONE: Record<ProductPiece, [string, string] | null> = {
  prd: ["Product PRD ready", "What the product is, its first version and the requests that build it."],
  prdCode: ["Product PRD ready", "What the app does now, read from its code: facts with their file, guesses apart."],
  references: null, // said with what was seen on the pictures
  read: ["References looked up", "Pages of similar products were pictured and looked at, to learn from and never to copy."],
  design: ["Product design ready", "The look of the whole product and its most important screens, as pages that open."],
  style: ["Look of the app written down", "The app's colours, type and parts as they are now, so new work matches them."],
  look: ["Product design judged", "Scored from pictures of the pages, on a desktop and a phone."],
  fix: ["Product design improved", "What scored too low was worked on again."],
  guide: ["Technical guide ready", "How the product is built, and which requests may be built at the same time."],
};
/** A piece of the product plan began: shown while it works, not logged. */
export function productDoing<R extends RunState>(r: R, piece: ProductPiece, round: number): R {
  return r.product && only(r, "planning") ? { ...r, product: { ...r.product, doing: { piece, round } } } : r;
}
/** A piece came back: its cost at once on the log, so a worker that dies later hides none of it. `m` null: nobody knows what it cost. */
export function productPiece<R extends RunState>(r: R, piece: ProductPiece, at: number, m: Meter | null): R {
  if (!r.product || !only(r, "planning")) return r;
  const { doing: _, ...product } = r.product, said = PIECE_DONE[piece] ?? ["References looked up", "The internet was searched for similar products."];
  return add({ ...r, product, ...(m ? {} : { costLowerBound: true }) }, ev(PIECE_AGENT[piece], said[0]!, m ? `${said[1]} Cost ${usd(m.cost)}.` : said[1]!, at, m ? { ...m } : {}));
}
/** Blocking questions of the PRD, asked one after another; the work goes on once the last one is answered. */
export function productAsks<R extends RunState>(r: R, questions: readonly ProductQuestion[], at: number): R {
  const [first, ...rest] = questions;
  if (!r.product || !first || !only(r, "planning")) return r;
  return askQuestion({ ...r, product: { ...r.product, asks: rest } }, "Planner", { text: first.text, options: first.options, blocking: true, ...(first.suggested === undefined ? {} : { suggested: first.suggested, suggestedWhy: first.suggestedWhy }) }, at);
}
/** The plan is written: one person approves it whole. `version`: product.json's, which names every document by its sha256. */
export function productReady<R extends RunState>(r: R, result: ProductProposal, version: string, at: number): R {
  if (!r.product || !only(r, "planning")) return r;
  const { doing: _, ...product } = r.product;
  return enter({ ...r, product: { ...product, result }, baselineVersion: version }, "g1", at, ev("Orchestrator", "Waiting for G1", "A person reads the product plan and decides. Nothing is built before that.", at));
}
/** What a person said of a plan they read, for the next version. */
const withWish = <R extends RunState>(r: R, wish: string): R =>
  r.product && wish.trim() ? { ...r, product: { ...r.product, answers: [...r.product.answers, { question: "What should change in the plan?", answer: wish.trim() }] } } : r;

/** The plan is written and reviewed: G1 is asked, or the UI/UX Designer designs it first. */
const planned = <R extends RunState>(r: R, at: number, ...done: LogEv[]): R => (designsFirst(r) ? add({ ...r, turn: "Designer" }, ...done) : enter(r, "g1", at, ...done, WAITING_G1(at)));
const WAITING_G1 = (at: number) => ev("Orchestrator", "Waiting for G1", "An Owner reads the Goal Baseline and decides.", at);
/** The Business Analyst wrote requirements.md (PRD §4.5.1): the System Analyst plans from it next. */
export function requirementsReady<R extends RunState>(r: R, at: number, m: Meter): R {
  if (!only(r, "planning") || turnOf(r) !== "BusinessAnalyst") return r;
  return add({ ...r, turn: "Planner" }, ev("BusinessAnalyst", "Business requirements ready",
    `requirements.md: business needs and draft acceptance criteria, in plain words. Cost ${usd(m.cost)}.`, at, { ...m }));
}
/** The Solution Architect's review is ready: a recommendation for the Owner at G1, an opinion and never evidence. */
export function reviewReady<R extends RunState>(r: R, at: number, m: Meter): R {
  if (!only(r, "planning") || turnOf(r) !== "Architect") return r;
  return planned(r, at, ev("Architect", "Architecture review ready",
    `architecture-review.md: a recommendation for the Product Owner, shown at G1 as an opinion, not as evidence. Cost ${usd(m.cost)}.`, at, { ...m }));
}
/**
 * The UI/UX Designer's design.md is ready: the QA Automation Engineer (when on the run) or the Software Engineer is next.
 * Before G1 the plan is asked now, with its design; its drawing in Figma is made from this commit while it waits.
 */
export function designReady<R extends RunState>(r: R, at: number, m: Meter): R {
  if (turnOf(r) !== "Designer") return r;
  if (r.stage === "planning") {
    return enter({ ...r, designRound: (r.designRound ?? 0) + 1 }, "g1", at, ev("Designer", "Screen design ready",
      `design.md: the app's look, its screens and their states, decided with the plan. Cost ${usd(m.cost)}.`, at, { ...m }), WAITING_G1(at));
  }
  if (!only(r, "building")) return r;
  return add({ ...r, turn: assigned(r, "TestAutomation") ? "TestAutomation" : "Builder" }, ev("Designer", "Screen design ready",
    `design.md: screens and states from the project's existing components. Cost ${usd(m.cost)}.`, at, { ...m }));
}
/** The QA Automation Engineer's tests are ready; the Orchestrator locks them before the Software Engineer starts. */
export function testsReady<R extends RunState>(r: R, at: number, m: Meter): R {
  if (!only(r, "building") || turnOf(r) !== "TestAutomation") return r;
  return add({ ...r, turn: "Builder" }, ev("TestAutomation", "Automated tests ready",
    `Edge and failure cases the acceptance test leaves out, if any, in the test folder only; locked before the Software Engineer starts. Cost ${usd(m.cost)}.`, at, { ...m }));
}
/** The Builder pushed its change: CI runs next. A retry runs at high effort (cascade, §7). */
/**
 * The Software Engineer finished; `fields`: the kinds of work it changed (pesanan C3), on its event for the 3D desk. `effort`: the
 * one it worked at; one an Admin chose is on the event itself, not in the title.
 */
export function buildReady<R extends RunState>(r: R, at: number, m: Meter, fields: readonly PlanField[] = [], effort?: string): R {
  if (!only(r, "building")) return r;
  const high = r.ci > 0 || r.reworks > 0 || r.replans > 0 || !!r.open?.length;
  return enter(r, "ci", at, ev("Builder", high ? (effort && effort !== "high" ? "Fix pushed" : "Fix pushed (effort high)") : effort && effort !== "medium" ? "Code and self-tests pushed" : "Code and self-tests pushed (effort medium)",
    `One branch, one pull request. Locked tests untouched. Cost ${usd(m.cost)}.`, at, { ...m, ...(fields.length ? { fields: [...fields] } : {}) }));
}
const ciRounds = (r: RunState, p: Policy): string => `Failed CI rounds this run: ${p.noLimits ? r.ci : `${r.ci} of ${p.ci}`}.`;
/**
 * CI finished. A failure retries until the CI limit, then parks; with no limits it always retries. `untried`: nothing failed, but the
 * app itself could not be built or tried here. Asked for by a person and still so, the run goes back to where it stood: QA read this
 * very version before, and would only read it again. `effort`: what the Software Engineer begins with where the run itself keeps no
 * settings (the Admin's rules, PRD 19.7), so the log names the right one.
 */
export function ciResult<R extends RunState>(r: R, pass: boolean, at: number, ms: number, p: Policy = POLICY, untried?: Untried, effort: Effort = "medium"): R {
  if (!only(r, "ci")) return r;
  if (pass && untried) {
    const u = untriedOf(untried), lacks = `Nobody has built or tried this ${UNTRIED_KIND[u.kind]} app. Not on this computer: ${missingText(u)}.`;
    if (r.again) {
      const { stage, verdict, sha } = r.again;
      return enter({ ...r, untried: u, again: undefined, verdict, reviewSha: sha }, stage, at, ev("CI", "App still not tried", `${lacks} Nothing changed, and no AI worked on it.`, at, { ms }));
    }
    return withTurn(enter({ ...r, untried: u }, "qa", at, ev("CI", CI_UNTRIED, `What can run here passes. ${lacks} ${ciRounds(r, p)}`, at, { ms })), assigned(r, "Security") ? "Security" : null);
  }
  if (pass) return withTurn(enter(r, "qa", at, ev("CI", CI_GREEN, `Lint, build and tests pass. ${ciRounds(r, p)}`, at, { ms })), assigned(r, "Security") ? "Security" : null);
  const n = r.ci + 1;
  const nr = add({ ...r, ci: n, totals: { ...r.totals, ci: r.totals.ci + 1 } }, ev("CI", `CI failed (${usedOf({ used: n, max: p.noLimits ? null : p.ci })})`, "Lint, build or tests failed on the pull request.", at, { ms }));
  if (!p.noLimits && n >= p.ci) return park(nr, "ciLimit", at, `CI failed ${n} times, the CI limit of ${p.ci} is used up.`, nr.escalated, p);
  return enter(nr, "building", at, ev("Orchestrator", effortOnTry(r.agentSettings?.Builder?.effort ?? effort, 2) === "high" ? "Retry at high effort" : "The Software Engineer tries again", `CI round ${p.noLimits ? n : `${n} of ${p.ci}`} used. The Software Engineer retries.`, at));
}
/**
 * QA's verdict. PASS waits for G2; FAIL reworks, then replans (full path), then parks; INCONCLUSIVE and BLOCKED park at once.
 * With no limits the agents complete missing evidence and look for the root cause themselves (`STANDSTILL`); BLOCKED by the
 * goal, the scope, a locked test or access is a person's all the same.
 */
export function qaResult<R extends RunState>(r: R, v: Verdict, at: number, m: Meter | null, p: Policy = POLICY, blockedBy?: BlockedBy, note?: string, criteria?: QaCriterion[], notChecked?: string[], whatToTry?: string | null): R {
  if (!only(r, "qa")) return r;
  const nr: R = { ...r, verdict: v };
  delete nr.proving; delete nr.unread;
  // The goals ride on every verdict (QA Evaluator view), not only a PASS's Verified PR evidence.
  // No meter: QA's call ended without saying what it cost (`callFailed` said so just before).
  const qa = (text: string) => ev("QA", `QA verdict: ${v}`, `${note ?? text}${m ? ` Cost ${usd(m.cost)}.` : ""}`, at, { ...m, ...(criteria ? { criteria } : {}), ...(notChecked ? { notChecked } : {}), ...(whatToTry ? { whatToTry } : {}) });
  if (v === "PASS") {
    return enter(unstuck(nr), "verified", at, qa(QA_VERDICT_TEXT.PASS),
      ev("Orchestrator", "Verified PR: waiting for G2", "Evidence bundle attached. The requester, a Product Owner or an Admin decides.", at));
  }
  if (p.noLimits && v === "INCONCLUSIVE") return unproven(add(nr, qa(QA_VERDICT_TEXT.INCONCLUSIVE)), at, p, criteria, r.unread);
  if (p.noLimits && v === "BLOCKED" && (blockedBy ?? "technical") === "technical") return unproven(add(nr, qa(QA_VERDICT_TEXT.TECHNICAL)), at, p, criteria, r.unread);
  if (v === "INCONCLUSIVE") return park(add(nr, qa(QA_VERDICT_TEXT.INCONCLUSIVE)), "inconclusive", at, "QA could not decide.", nr.escalated, p);
  if (v === "BLOCKED") {
    const by = blockedBy ?? "technical";
    return park(add({ ...nr, blockedBy: by }, qa(QA_VERDICT_TEXT.BLOCKED(by))), "blocked", at, "QA is blocked. Escalated.", true, p);
  }
  const failed = add(nr, qa(QA_VERDICT_TEXT.FAIL));
  if (p.noLimits && onlyLook(criteria)) {
    const n = (failed.looks ?? 0) + 1;
    // The verdict stays FAIL: the card says QA did not pass it and recommends nothing. Only a person may take it as it is.
    if (n > LOOK_ROUNDS) {
      return enter(failed, "verified", at, ev("Orchestrator", "Verified PR: waiting for G2",
        `${OPEN_POINTS[finishOf(criteria)]} after ${LOOK_ROUNDS} rounds; they are listed for whoever decides. Evidence bundle attached. The requester, a Product Owner or an Admin decides.`, at));
    }
    return enter({ ...failed, looks: n, lookReworks: (failed.lookReworks ?? 0) + 1, reworks: failed.reworks + 1, totals: { ...failed.totals, reworks: failed.totals.reworks + 1 } }, "building", at,
      ev("Orchestrator", `Rework ${failed.reworks + 1}`, `${LEFT_TO_FIX[finishOf(criteria)]} left to fix: round ${n} of ${LOOK_ROUNDS}. The Software Engineer fixes the code from QA's findings.`, at));
  }
  if (p.noLimits) return failedAgain(failed, at, p, criteria);
  return sentBack(failed, at, p, FIX_QA, `QA failed after ${p.rework} reworks${r.triage?.path === "full" ? ` and ${p.replan} replan` : ""}.`);
}
const FIX_QA = "The Software Engineer fixes the code from QA's findings.";
/** Nothing is open any more, or a person directed the run: what was counted against a criterion starts again. */
function unstuck<R extends RunState>(r: R): R {
  const { open: _o, ways: _w, proving: _p, unread: _u, ...rest } = r;
  return (findsCause(r) ? { ...rest, turn: null } : rest) as R;
}
/**
 * Which criterion a finding is about, however QA words it: one of the plan's by its words or its number, a look, or else the
 * request as a whole, so a finding worded anew each time cannot go round without end.
 */
function criterionKey(r: RunState, criterion: string): string {
  const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(), c = flat(criterion), plan = r.planSummary?.criteria ?? [];
  if (c === flat(LOOK_CHECK) || c === flat(STRUCTURE_CHECK) || c === "screen check") return c;
  const said = Number(/^ac (\d{1,2})\b/.exec(c)?.[1] ?? 0);
  if (said > 0 && (!plan.length || said <= plan.length)) return `AC-${said}`;
  // The longest one in it: "log in with Google" also holds the words of "log in".
  const at = plan.reduce((best, x, i) => (flat(x) !== "" && c.includes(flat(x)) && (best < 0 || flat(x).length > flat(plan[best]!).length) ? i : best), -1);
  return at >= 0 ? `AC-${at + 1}` : "request";
}
/** The criteria of a verdict that are not met, one entry each, by their key; the request as a whole when QA named none. */
function stillOpen(r: RunState, criteria: readonly QaCriterion[] | undefined, look: boolean): { key: string; name: string }[] {
  const out = new Map<string, string>();
  for (const c of criteria ?? []) if (!c.met && (look || !isFinish(c))) { const key = criterionKey(r, c.criterion); if (!out.has(key)) out.set(key, plainName(c.criterion)); }
  return out.size ? [...out].map(([key, name]) => ({ key, name })) : [{ key: "request", name: "the request as a whole" }];
}
/** A criterion in one short line of a sentence: no line break, no quote that would end one, no sentence that ends inside it. */
const plainName = (t: string) => { const s = t.replace(/[\s"]+/g, " ").replace(/[.;\s]+$/, "").replace(/[.!?] (?=\p{Lu})/gu, "; ").trim(); return s.length > 140 ? `${s.slice(0, 137)}...` : s; };
const namesOf = (xs: readonly { name: string }[]) => xs.map((x) => `"${x.name}"`).join(", ");
const counted = (r: RunState, x: { key: string; name: string }): OpenCriterion => r.open?.find((o) => o.key === x.key) ?? { ...x, asked: 0, failed: 0, ways: 0 };
const withOpen = <R extends RunState>(r: R, now: readonly OpenCriterion[]): R => ({ ...r, open: [...(r.open ?? []).filter((o) => !now.some((n) => n.key === o.key)), ...now] });
/** QA could not judge (PRD 19.1 Q-1): the Software Engineer completes the evidence, and nobody is asked. */
function unproven<R extends RunState>(r: R, at: number, p: Policy, criteria: readonly QaCriterion[] | undefined, again?: true): R {
  // No answer at all says nothing about the change: the same change is judged once more, then a person is asked.
  if (r.verdict === "INCONCLUSIVE" && criteria?.length && criteria.every((c) => c.criterion === QA_NO_ANSWER)) {
    if (again) return park(r, "inconclusive", at, "QA gave no usable answer twice in a row.", r.escalated, p);
    return add({ ...r, at, unread: true }, ev("Orchestrator", "QA judges again", "QA gave no usable answer. It judges the same change once more.", at));
  }
  const now = stillOpen(r, criteria, true).map((x) => { const o = counted(r, x); return { ...o, name: x.name, asked: o.asked + 1 }; });
  if (now.some((o) => o.asked > STANDSTILL.asks)) {
    const short = now.filter((o) => o.asked > STANDSTILL.asks), rest = now.filter((o) => o.asked <= STANDSTILL.asks);
    const next = stuck(add(withOpen(r, rest), ev("Orchestrator", "Evidence still not enough", `Asked for ${STANDSTILL.asks} times and still not enough for ${namesOf(short)}. That counts as not met.`, at)), at, p, short);
    // What was asked of the others stands: the same round completes it.
    return rest.length && next.stage === "building" ? { ...next, proving: rest.map((o) => o.name) } : next;
  }
  return enter({ ...withOpen(r, now), proving: now.map((o) => o.name) }, "building", at,
    ev("Orchestrator", "Evidence asked for", `QA could not tell whether this is met: ${namesOf(now)}. The Software Engineer completes the evidence, then QA judges again.`, at));
}
const failedAgain = <R extends RunState>(r: R, at: number, p: Policy, criteria: readonly QaCriterion[] | undefined): R => stuck(r, at, p, stillOpen(r, criteria, false).map((x) => ({ ...counted(r, x), name: x.name })));
/** One more failure of each of `now` (PRD 19.1 Q-2): a fix, or once the same one keeps failing its root cause and another way, or a person. */
function stuck<R extends RunState>(r: R, at: number, p: Policy, now: readonly OpenCriterion[]): R {
  const next = now.map((o) => ({ ...o, asked: 0, failed: o.failed + 1 })), due = next.filter((o) => o.ways > 0 || o.failed >= STANDSTILL.fails), nr = withOpen(r, next);
  if (!due.length) return sentBack(nr, at, p, FIX_QA, "");
  const spent = due.filter((o) => o.ways >= STANDSTILL.ways);
  if (spent.length) {
    const tried = (nr.ways ?? []).filter((w) => w.for.some((k) => spent.some((o) => o.key === k))).map((w, n) => ` Way ${n + 1}: ${w.way ? `"${w.way}"` : "another way, not described"}.`).join("");
    return park(nr, "qaLimit", at, `Still not met after ${STANDSTILL.ways} other ways: ${namesOf(spent)}.${tried}`, nr.escalated, p);
  }
  const turned = { ...withOpen(nr, due.map((o) => ({ ...o, ways: o.ways + 1 }))), ways: [...(nr.ways ?? []), { for: due.map((o) => o.key) }] };
  const failed = `Not met ${Math.max(...due.map((o) => o.failed))} times: ${namesOf(due)}.`;
  if (!enabled(r, "Architect")) return enter(turned, "building", at, ev("Orchestrator", "Another way asked for", `${failed} The Software Engineer tries another way.`, at));
  return withTurn(enter(turned, "building", at, ev("Orchestrator", "Root cause asked for", `${failed} The Solution Architect looks for the root cause, then the Software Engineer tries another way.`, at)), "Architect");
}
/** The Solution Architect's answer to that: the cause and the other way, as root-cause.md says them. Null: it did not say them in the form asked. */
export function rootCauseReady<R extends RunState>(r: R, at: number, m: Meter, found: { cause: string; way: string } | null): R {
  if (!findsCause(r)) return r;
  const last = r.ways?.at(-1), said = found && { cause: plainName(found.cause), way: plainName(found.way) };
  return add({ ...r, turn: null, ...(last && said ? { ways: [...r.ways!.slice(0, -1), { ...last, ...said }] } : {}) }, ev("Architect", "Root cause found",
    `${said ? `Cause: "${said.cause}". Another way: "${said.way}".` : "root-cause.md: why it keeps failing and another way."} Cost ${usd(m.cost)}.`, at, { ...m }));
}
/** A finding on how the result looks or how its code is laid out, not on what it does. */
const isFinish = (c: QaCriterion): boolean => [LOOK_CHECK, STRUCTURE_CHECK].includes(c.criterion.trim());
const finishOf = (criteria?: readonly QaCriterion[]): "look" | "structure" | "both" => {
  const open = new Set(criteria?.filter((c) => !c.met).map((c) => c.criterion.trim()));
  return !open.has(STRUCTURE_CHECK) ? "look" : open.has(LOOK_CHECK) ? "both" : "structure";
};
const LEFT_TO_FIX = { look: "Only the look is", structure: "Only the structure of the code is", both: "Only the look and the structure of the code are" } as const;
const OPEN_POINTS = { look: "The look still has open points", structure: "The structure of the code still has open points", both: "The look and the structure of the code still have open points" } as const;
const ONLY_IN = { look: "the look", structure: "the structure of the code", both: "the look and the structure of the code" } as const;
/** QA found nothing wrong but the look or the code's structure. A list at its cap may hide a goal that is not met: then it is not only that. */
const onlyLook = (criteria?: readonly QaCriterion[]): boolean => {
  const open = criteria?.filter((c) => !c.met) ?? [];
  return open.length > 0 && criteria!.length < EVIDENCE_CRITERIA_MAX && open.every(isFinish);
};
/** At G2 with only its look not passed, after every round for it was used: a person may approve it as it is. */
export const lookLeftOpen = (r: RunState): boolean => r.stage === "verified" && r.verdict === "FAIL" && (r.looks ?? 0) >= LOOK_ROUNDS;
/** Work sent back to the Software Engineer (a QA FAIL, or Security findings Medium and up): rework, then replan (full path), then park. With no limits: a rework each time, and on the full path a new plan whenever one plan's work came back `p.rework` times. */
function sentBack<R extends RunState>(failed: R, at: number, p: Policy, rework: string, parked: string): R {
  const full = failed.triage?.path === "full", max = (n: number) => (p.noLimits ? null : n);
  const again = p.noLimits ? !full || failed.reworks - (failed.lookReworks ?? 0) - failed.replans * p.rework < p.rework : failed.reworks < p.rework;
  if (again) {
    const n = failed.reworks + 1;
    return enter({ ...failed, reworks: n, totals: { ...failed.totals, reworks: failed.totals.reworks + 1 } }, "building", at,
      ev("Orchestrator", `Rework ${usedOf({ used: n, max: max(p.rework) })}`, rework, at));
  }
  if (full && (p.noLimits || failed.replans < p.replan)) {
    const n = failed.replans + 1;
    // A replan rewrites plan and tasks only. A change to the Goal Baseline or a locked acceptance test is never a
    // replan: it needs the Owner at G1, and a locked test changes only through a parked run (design review 2026-12-16).
    return enter({ ...failed, replans: n, replanning: true, totals: { ...failed.totals, replans: failed.totals.replans + 1 } }, "planning", at,
      ev("Orchestrator", `Replan ${usedOf({ used: n, max: max(p.replan) })}`, `${p.noLimits ? "The work kept coming back on this plan." : "Reworks used up."} The System Analyst rewrites the plan and tasks.`, at));
  }
  return park(failed, "qaLimit", at, parked, failed.escalated, p);
}
/**
 * The Security Engineer's review (PRD §4.5.2), after green CI and before QA: findings Medium and up go back to the Software
 * Engineer and count as a rework, like a QA FAIL; Low findings are notes for G2 and QA goes on. Never an approval.
 */
/** `list`: the findings in words (PRD 0.62), carried on the event redacted and capped so See the work can show them. */
export function securityResult<R extends RunState>(r: R, counts: Record<Severity, number>, at: number, m: Meter, p: Policy = POLICY, list?: readonly Finding[]): R {
  if (!only(r, "qa") || turnOf(r) !== "Security") return r;
  const c = { Low: counts.Low, Medium: counts.Medium, High: counts.High, Critical: counts.Critical };
  const returned = c.Medium + c.High + c.Critical > 0;
  const found = SEVERITIES.map((s) => `${c[s]} ${s}`).join(", ");
  const e = ev("Security", returned ? "Security review: work sent back" : "Security review: no blocking finding",
    `Findings: ${found}. ${returned ? "Medium and up go back to the Software Engineer and count as a rework." : c.Low ? "Low findings are notes for G2." : "Nothing to fix."} Cost ${usd(m.cost)}.`,
    at, { ...m, security: { counts: c, returned }, ...(list ? { findings: findingList(list) } : {}) });
  if (!returned) return add({ ...r, turn: "QA" }, e);
  return sentBack(add(r, e), at, p, "The Software Engineer fixes the code from the Security Engineer's findings.",
    `The Security Engineer's findings were still open after ${p.rework} reworks${r.triage?.path === "full" ? ` and ${p.replan} replan` : ""}.`);
}
/** A gate waited past its SLA: G1 parks, G2 is escalated and stays open. Never an approval. */
export function gateTimeout<R extends RunState>(r: R, at: number): R {
  const name: Partial<Record<Stage, [string, ParkCause, string]>> = {
    g1: ["G1", "g1Timeout", "G1 waited past its time. A run never goes on by itself."],
    needsInput: ["The question", "questionTimeout", "The question waited past its time for an answer. A run never guesses."],
    verified: ["G2", "g2Timeout", "G2 waited past its time. The pull request stays open; it is never approved by itself."],
  };
  const g = name[r.stage];
  if (!g) return r;
  if (!r.escalated) return add({ ...r, escalated: true }, ev("Orchestrator", `${g[0]} escalated`, `${g[0]} waited past its time; the project Admin may now decide too. It is never approved by itself.`, at));
  return park(r, g[1], at, g[2]);
}

/**
 * A step that was applied to git but whose record was never saved (the store went away in between): the Orchestrator undid
 * the unrecorded commits and runs the step again. The lost call's cost stays on the run (TR-05, TR-06): never hidden.
 */
export function stepRetried<R extends RunState>(r: R, at: number, lost: number, commits: number): R {
  return add(r, ev("Orchestrator", "Step retried",
    `A step was applied to git but its record was not saved. ${commits} unrecorded commit${commits === 1 ? " was" : "s were"} undone and the step runs again. Both attempts count in the run's cost (${usd(lost)} lost).`, at, { cost: lost }));
}

export const setAsideText = (s: SetAside) => s.files.map((f) => `${f.path} (${f.lines} lines)`).join(", ");
const MOVABLE: readonly Stage[] = ["building", "ci", "qa", "verified"];
/**
 * The Orchestrator moves a light run to the full path (layer 2): the Builder's change is set aside (its cost stays on the
 * run), the Planner writes a Goal Baseline, then G1. Counters are not reset; the log keeps both attempts.
 */
export function rerouteToFull<R extends RunState>(r: R, reason: string, at: number, m?: Meter, highRisk = /high-risk/.test(reason), setAside?: SetAside): R {
  const risk: Risk = highRisk ? "High" : r.triage?.risk === "High" ? "High" : "Medium";
  const t: Triage = { path: "full", risk, rule: `Rerouted after the Software Engineer: ${reason}` };
  return toFull(enter(add({ ...r, triage: t }, ...(m ? [{ ...ev("Builder", "Change set aside", `The light-path change is set aside; the work restarts on the full path.${setAside ? ` Changed: ${setAsideText(setAside)}.` : ""}`, at, { cost: m.cost, ms: m.ms }), ...(setAside ? { setAside } : {}) }] : [])),
    "planning", at, ev("Orchestrator", "Rerouted to the full path", `${reason} Next: the System Analyst writes a Goal Baseline, then G1. Counters are kept.${r.triage ? ` Triage was: ${r.triage.rule}` : ""}`, at)), at);
}
/** On the full path now: the list is written again and the Business Analyst (when enabled) goes first. */
const toFull = <R extends RunState>(r: R, at: number): R => {
  const nr = rostered(unstuck(r), baseRoster(r, "full"), at, "Agents for this run changed");
  return withTurn(nr, firstOn(nr, ["BusinessAnalyst"]));
};
/** Why `v` may not move this run to `to`, or null. A run only moves up: the Owner may move a light run to full, nobody down. */
export function pathChangeProblem(v: Viewer, r: RunState, to: Path): string | null {
  if (to === "light") return "A plan that was asked for first can't be skipped again.";
  if (r.triage?.path === "full") return "This request already gets a plan first.";
  if (v.role !== "Owner") return `Only an Owner may move a run to the full path. You act as ${v.role}.`;
  if (!MOVABLE.includes(r.stage)) return "A plan can be asked for while the request is built, checked or waiting for final approval.";
  return null;
}
/** An Owner moves a light run to the full path: Planner, then G1. Approvals so far and the counters stay as they were. */
export function upgradeToFull<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (pathChangeProblem(v, r, "full")) return null;
  const t: Triage = { path: "full", risk: r.triage?.risk === "High" ? "High" : "Medium", rule: `${r.triage?.rule ?? ""} Moved to the full path by ${v.person}.`.trim() };
  return toFull(enter({ ...noted(rechosen(r, reason), "path", v, reason, at), triage: t }, "planning", at, human(v, "Moved to the full path", `The System Analyst writes a Goal Baseline, then G1.${said(reason)}`, at)), at);
}

/**
 * An agent's call, or the plan check's (`agent` null), that ended without an answer the run can use: it failed, or ran past
 * its time. What it cost counts all the same, on an event before the outcome's own; null: it ended without saying, so the
 * run's cost becomes a lower bound.
 */
export function callFailed<R extends RunState>(r: R, at: number, agent: Agent | null, attempt: number, m: Meter | null): R {
  if (!m) {
    const who = agent ? `${ACTOR_NAMES[agent].en}, attempt ${attempt},` : "The plan check";
    return add({ ...r, costLowerBound: true }, ev("Orchestrator", "Step interrupted, cost unknown", `${who} ended without saying what it cost. ${COST_UNKNOWN}`, at));
  }
  // Nothing spent (it could not sign in, for one): nothing to tell.
  return m.cost > 0 ? add(r, ev(agent ?? "Orchestrator", "Step ended without an answer", `It cost ${usd(m.cost)}, which counts for this run all the same.`, at, { cost: m.cost, ms: m.ms })) : r;
}
/**
 * An agent step saved as started and never saved as finished, with nothing of it in git: its cost is unknown, so the run's
 * cost becomes a lower bound (design ruling E5.2b). The step runs again.
 */
export function stepInterrupted<R extends RunState>(r: R, at: number, agent: Agent, attempt: number): R {
  return add({ ...r, costLowerBound: true }, ev("Orchestrator", "Step interrupted, cost unknown",
    `${ACTOR_NAMES[agent].en}, attempt ${attempt}, started but its result was never recorded. Nothing of it reached git. ${COST_UNKNOWN} The step runs again.`, at));
}
/**
 * A person stopped the work while an agent, or the plan check (`agent` null), was at it: the call was cut off with nothing of
 * it kept. What it cost until then is as unknown as after a crash. The run stays where it was, so the step is still due.
 */
export function stepCutOff<R extends RunState>(r: R, at: number, agent: Agent | null, attempt = 1): R {
  const who = agent ? `${ACTOR_NAMES[agent].en}, attempt ${attempt},` : "The plan check";
  return add({ ...r, costLowerBound: true }, ev("Orchestrator", "Step interrupted, cost unknown",
    `${who} was cut off because a person stopped the work. Nothing of it was kept. ${COST_UNKNOWN} The step runs again once the run goes on.`, at));
}

/**
 * A deterministic backstop for G1 (design review 2026-12-16): the Orchestrator found existing locked tests named in the
 * Planner's artifacts or default answers. Only a person may retire a locked test, so the Owner sees it before deciding.
 */
export function lockedTestsNamed<R extends RunState>(r: R, files: string[], at: number): R {
  // Or while the Solution Architect still reviews the plan before G1 (PRD §4.5.2), or a new app's Designer works before it:
  // the Owner sees it at G1 all the same.
  if ((!only(r, "g1") && !(only(r, "planning") && (r.turn === "Architect" || r.turn === "Designer"))) || !files.length) return r;
  return add(r, ev("Orchestrator", "Locked tests named in the plan",
    `The plan mentions existing locked tests: ${files.join(", ")}. No agent may change them; only a person can retire one.`, at));
}

const WORKING: readonly Stage[] = ["planning", "building", "ci", "qa"];
const AGENT_AT: Record<string, Agent> = { planning: "Planner", building: "Builder", ci: "Builder", qa: "QA" };
/** The deterministic gate refused an agent's change: the run parks with the gate's reason, nothing is applied (fail closed). */
/** `by` and `m`: the agent whose change was refused and what its call cost; the cost counts though nothing was applied. */
/**
 * PRD 0.64 (decision 20 revised): the run's cost passed its cap. A warning only, logged once per run; the run goes on and
 * the turn, time and CI / rework / replan limits still bound it. "Budget limit reached" parks remain only in old logs.
 */
export function costOverCap<R extends RunState>(r: R, capUsd: number, at: number): R {
  const cost = runCost(r);
  if (cost <= capUsd || r.log.some((e) => e.title === "Over the cost cap")) return r;
  return add(r, ev("Orchestrator", "Over the cost cap", `This run cost $${cost.toFixed(2)}, over its $${capUsd.toFixed(2)} cap. It goes on; the cap only warns.`, at));
}
const STOP_TITLE: Record<SystemStop, string> = { repoMissing: "Repository not found", liveOff: "Live mode not available", killSwitch: "Kill switch is on", projectNotLive: "Project not live", stepFailed: "Step could not be finished" };
/**
 * The worker cannot move this run on (design ruling on WB 5, principle 11): the run parks with the system cause, for the
 * project Admin, from wherever it was (a gate included); resume goes back there. A parked or ended run is left as it is.
 */
export function systemStop<R extends RunState>(r: R, cause: SystemStop, reason: string, at: number, projectOnly = false): R {
  if (r.stage === "parked") return r;
  // A deploy step under way is never cut off half done by a switch (a release, a rollback, a stop, a test server
  // starting). One that cannot run at all has failed, as when its own command fails: the version before goes back or a
  // person decides, and the run never stays at a step nobody can move. One only waiting for its readiness check stops
  // before anything starts, and its resume checks again (decideParked).
  const waiting = r.applying?.kind === "staging" && !r.applying.ready;
  if (isDeployEffect(r.applying) && !waiting) return cause === "stepFailed" || cause === "repoMissing" ? deployCommandFailed(r, reason, at) : r;
  if (ENDED.includes(r.stage)) return r;
  const { projectStop: _was, ...rest } = r;
  const base = { ...rest, ...(waiting ? { applying: null } : {}), ...(projectOnly && cause === "killSwitch" ? { projectStop: true as const } : {}) } as R;
  return park(add(base, ev("Orchestrator", STOP_TITLE[cause], reason, at)), cause, at, reason);
}
export function gateFailed<R extends RunState>(r: R, reason: string, at: number, m?: Meter, by?: Agent): R {
  if (!WORKING.includes(r.stage)) return r;
  const spent = m ? [ev(by ?? turnOf(r) ?? AGENT_AT[r.stage] ?? "Builder", "Change refused", "The agent's change was undone by the gate.", at, { cost: m.cost, ms: m.ms })] : [];
  return park(add(r, ...spent, ev("Orchestrator", "Gate failed", reason, at)), "gate", at, "The gate refused the change.");
}
// ---------------------------------------------------------------- areas (engine contract 0.79 section 3)

/** The run's area as `main` held it at run start. Only the area the request named, and only once. */
export function areaResolved<R extends RunState>(r: R, area: Area): R {
  if (r.area || r.areaId !== area.id) return r;
  return { ...r, area: { id: area.id, name: area.name, paths: [...area.paths] } };
}
/** The request names an area the project's settings no longer hold: the run is refused before it starts (section 3.2). */
export function areaMissing<R extends RunState>(r: R, at: number): R {
  if (!r.areaId || r.area || ENDED.includes(r.stage)) return r;
  return enter({ ...r, closed: true, applying: null }, "rejected", at, ev("Orchestrator", "Area not found", `The area ${r.areaId} is not in this project's settings.`, at));
}
/** The Software Engineer's change also writes shared code (section 3.3): allowed, and said once with the files. */
/**
 * The run's test server answered or not (kontrak-agent-0.79 section 5): "Test server ready at <address>" or "Test server is
 * not healthy". Never a park: the G2 card shows it, and the requester decides with it or without it.
 */
export function previewChecked<R extends RunState>(r: R, url: string | null, healthy: boolean, why: string | null, at: number, account?: string): R {
  // No address: the settings could not be read, so no server started; the log says why and the card shows nothing.
  if (url === null) return add(r, ev("Orchestrator", "Test server is not healthy", `${why ? (/[.!?…]$/.test(why) ? why : `${why}.`) : "Its settings could not be read."} No test server started; the final approval does not wait for it.`, at));
  const preview: RunPreview = { url, healthy, ...(account ? { account } : {}) }, origin = new URL(url).origin;
  const e = healthy
    ? ev("Orchestrator", "Test server ready", `Test server ready at ${origin}. Try this change there before the final approval; it stops once the decision is made.`, at, { preview })
    : ev("Orchestrator", "Test server is not healthy", `${why ?? "Its health check did not pass."} The final approval does not wait for it: the requester decides.`, at, { preview });
  return add({ ...r, preview }, e);
}
/** The run left G2 and its test server was stopped; `stopped` false: its process would not stop, and the log says so. */
/** The titles of a run's own test server events, to tell whether one was tried since the run last came back to G2. */
export const PREVIEW_TITLES: readonly string[] = ["Test server ready", "Test server is not healthy", "Test server of this run did not stop", "Test server not started"];
/**
 * Main has no test server settings and this run's commit has some: the engine runs only main's settings (the owner's), so the
 * request gets none until it is merged. Said once; never a park.
 */
export function previewDeferred<R extends RunState>(r: R, at: number): R {
  return add(r, ev("Orchestrator", "Test server not started", "Main has no test server settings, so this run has no test server. Settings in this request take effect once it is merged; the final approval does not wait for one.", at));
}
export function previewStopped<R extends RunState>(r: R, stopped: boolean, at: number): R {
  if (!r.preview) return r;
  const out = { ...r, preview: null };
  return stopped ? out : add(out, ev("Orchestrator", "Test server of this run did not stop", "Its process did not stop. It runs on this computer only: stop it by hand.", at));
}

/** At most this many runs and files per run in a clash warning; the rest are counted in its text. */
export const CLASH_MAX_RUNS = 10;
export const CLASH_MAX_FILES = 20;
/**
 * A path as a plan writes one: letters of any language, and in a folder's or a file's name the brackets a web framework
 * routes by (`app/(shop)/[id]/page.tsx`), only in pairs, so the ones around a path stay out of it.
 */
const PATH_TOKEN = /(?<![\p{L}\p{M}\p{N}_/.:@-])(?:\.\/)?([\p{L}\p{N}_-][\p{L}\p{M}\p{N}_.-]*(?:\/(?:[\p{L}\p{M}\p{N}_.@-]|\([\p{L}\p{M}\p{N}_.-]+\)|\[{1,2}[\p{L}\p{M}\p{N}_.-]+\]{1,2})+)+)/gu;
/**
 * The repository files a plan names (its Goal Baseline and tasks.md; kontrak-agent-0.79 section 3.4 asks it to list them):
 * paths with a folder and a file extension, once each, in the order named. The run's own folder (.aidlc/) and folders are
 * left out, and so is anything that is part of an address.
 */
export function plannedFiles(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(PATH_TOKEN)) {
    // A note right after the name ("src/a.ts(new)") is none of it.
    const f = m[1]!.replace(/(\.[A-Za-z0-9]+)(?:\([^/]*\)|\[[^/]*\])$/, "$1").replace(/\.+$/, "");
    if (f.startsWith(".aidlc/") || !/\/[^/]*[\p{L}\p{M}\p{N}_\])-]\.[A-Za-z0-9]+$/u.test(f) || out.includes(f)) continue;
    out.push(f);
  }
  return out;
}
/**
 * The files the plan's task list changes that no area and no shared folder holds, where the Software Engineer may write at
 * all. Read from the tasks alone: they say what will be changed, the other documents may name a file to leave alone.
 * A file at the root has no folder to know it by, so only the ones the settings name and the usual ones (`topFile`) count.
 */
export function looseFiles(tasks: string, cfg: { builderPaths: readonly string[]; lockedPaths: readonly string[]; sharedPaths: readonly string[]; areas: readonly Area[] }): string[] {
  const under = (f: string, dirs: readonly string[]) => dirs.some((d) => f === d || f.startsWith(d.endsWith("/") ? d : `${d}/`));
  const words = new Set(tasks.split(/[\s`'"(),;:\[\]]+/).map((w) => w.replace(/^\.\//, "").replace(/\.+$/, "")));
  const root = [...words].filter((w) => !w.includes("/") && (cfg.builderPaths.includes(w) || topFile(w)));
  const held = [...cfg.areas.flatMap((a) => a.paths), ...cfg.sharedPaths, ...cfg.lockedPaths];
  return [...new Set([...root, ...plannedFiles(tasks)])].filter((f) => mayWriteCode(f, cfg) && !under(f, held) && (!noProjectFile(f) || under(f, cfg.builderPaths)));
}
/**
 * The early clash warning (kontrak-agent-0.79 section 4, pesanan B3): when the plan reaches G1, each other active run of
 * the project that plans or already changed a file this plan names. One event; nothing is blocked: the requester decides,
 * and the merge (section 2) still catches a real conflict.
 */
export function clashWarning<R extends RunState>(r: R, clashes: readonly Clash[], at: number): R {
  const found = clashes.filter((c) => c.files.length);
  if (!found.length) return r;
  const kept = found.slice(0, CLASH_MAX_RUNS).map((c) => ({ run: c.run, files: c.files.slice(0, CLASH_MAX_FILES) }));
  const line = (c: Clash) => {
    const more = c.files.length - CLASH_MAX_FILES;
    return `Run #${c.run} also changes ${c.files.slice(0, CLASH_MAX_FILES).join(", ")}${more > 0 ? ` and ${more} more` : ""}.`;
  };
  const extra = found.length - CLASH_MAX_RUNS;
  const text = `${found.slice(0, CLASH_MAX_RUNS).map(line).join(" ")}${extra > 0 ? ` ${extra} more runs share files too.` : ""} Nothing is blocked: you decide, and the merge still checks for a real conflict.`;
  return add(r, ev("Orchestrator", "Same files as another run", text, at, { clash: kept }));
}
/**
 * The tasks of the plan now at G1 change files in other areas than the request's own (PRD 1.10, Q53): `files` come from
 * tasks.md alone, the other documents may name a file to leave alone. Kept on the run and said once per
 * plan; a rewritten plan that stays inside the area clears it. A run for the whole app has no other areas.
 *
 * `loose`: files the plan's tasks change that no area holds (package.json at the root). The gate would refuse them, so a person
 * approved a plan that could not pass (first real web run, 23 Dec 2026): each is named like another area, by its path, and
 * the approval covers that file alone.
 */
export function planAlsoChanges<R extends RunState>(r: R, files: readonly string[], areas: readonly Area[], at: number, loose: readonly string[] = []): R {
  if (!r.area || r.stage !== "g1") return r;
  const under = (f: string, dirs: readonly string[]) => dirs.some((d) => f === d || f.startsWith(d.endsWith("/") ? d : `${d}/`));
  const also = areas.filter((a) => a.id !== r.area!.id && files.some((f) => under(f, a.paths) && !under(f, r.area!.paths)))
    .map((a) => ({ id: a.id, name: a.name, paths: [...a.paths] }));
  for (const f of loose) if (!under(f, r.area.paths)) also.push({ id: `file:${f}`, name: f, paths: [f] });
  if (!also.length) return r.alsoAreas?.length ? { ...r, alsoAreas: [] } : r;
  return add({ ...r, alsoAreas: also }, ev("Orchestrator", "Plan changes another part", `This plan also changes ${also.map((a) => a.name).join(", ")}. Once it is approved, this request works like one for the whole app: after the requests at work now.`, at));
}
/**
 * Other areas the plan at G1 names a file of while no task changes one: the run may not write there. Either the plan says to
 * leave them alone, or a task was forgotten and the work would be refused after the approval; only a person can tell, so the
 * G1 card says it. After `planAlsoChanges`, for the same plan. `files`: every file the plan's documents name.
 */
export function planOnlyNames<R extends RunState>(r: R, files: readonly string[], areas: readonly Area[]): R {
  if (!r.area || r.stage !== "g1") return r;
  const under = (f: string, dirs: readonly string[]) => dirs.some((d) => f === d || f.startsWith(d.endsWith("/") ? d : `${d}/`));
  const names = areas.filter((a) => a.id !== r.area!.id && !r.alsoAreas?.some((x) => x.id === a.id) && files.some((f) => under(f, a.paths) && !under(f, r.area!.paths))).map((a) => a.name);
  return names.length || r.namedAreas?.length ? { ...r, namedAreas: names } : r;
}
export function sharedTouched<R extends RunState>(r: R, files: readonly string[], at: number): R {
  if (!files.length) return r;
  return add(r, ev("Orchestrator", "Touches shared code", `This change also writes shared code: ${files.join(", ")}.`, at));
}
/**
 * The gate refused a change that wrote into another area (section 3.3): the work goes back to the Software Engineer and
 * counts as a rework, then a replan on the full path, then the run parks, as after a QA FAIL. This one stops also with no
 * limits: the agent may not write there, so trying forever costs money and changes nothing; only a person can widen the area.
 */
export function areaRefused<R extends RunState>(r: R, reason: string, at: number, m: Meter, p: Policy = POLICY): R {
  if (!only(r, "building")) return r;
  const noted = add(r, ev("Builder", "Change refused", "The agent's change was undone by the gate.", at, { cost: m.cost, ms: m.ms }), ev("Orchestrator", "Change outside the area", reason, at));
  const full = r.triage?.path === "full";
  if (p.noLimits) {
    const tries = noted.log.slice(noted.log.findLastIndex((e) => e.title === "Run parked") + 1).filter((e) => e.title === "Change outside the area").length;
    const max = (full ? 2 : 1) * (POLICY.rework + 1);
    if (tries >= max) return park(noted, "qaLimit", at, `The change was still outside the request's area after ${full ? max - 2 : max - 1} reworks${full ? " and 1 replan" : ""}.`, noted.escalated, p);
  }
  return sentBack(noted, at, p, "The Software Engineer keeps the change inside the area this request is for.",
    `The change was still outside the request's area after ${p.rework} reworks${full ? ` and ${p.replan} replan` : ""}.`);
}

/**
 * An agent's step reached its own dollar limit (PRD 0.98 section 7, keputusan 20; pesanan A4): the run parks, with what the
 * step cost on its event. A guard per step, not the run's cost cap: that one only warns and the run goes on (PRD 0.64,
 * `costOverCap`). A person tries the step again, asks for a new plan or closes the run, as after a gate refusal.
 */
export function stepCostStopped<R extends RunState>(r: R, at: number, m: Meter, by: Agent, limitUsd: number): R {
  if (!WORKING.includes(r.stage)) return r;
  const spent = ev(by, "Step stopped at its cost limit", `This step reached its cost limit of ${usd(limitUsd)}. It cost ${usd(m.cost)}.`, at, { cost: m.cost, ms: m.ms });
  return park(add(r, spent), "stepCostLimit", at, "This step reached its cost limit.");
}
export const withNote = <R extends RunState>(r: R, n: DecisionNote): R =>
  n.text.trim() ? { ...r, notes: [...(r.notes ?? []), { ...n, text: n.text.trim() }] } : r;
const noted = <R extends RunState>(r: R, gate: DecisionNote["gate"], v: Viewer, reason: string, at: number): R =>
  reason.trim().length > LOG_REASON_MAX ? withNote(r, { gate, person: v.person, at, text: reason }) : r;
/** What a new app is built with follows what a person writes with a decision that has its plan written again. */
const rechosen = <R extends RunState>(r: R, reason: string): R => {
  const k = kindAfter(chosenKind(r) ?? undefined, reason);
  return k === null ? { ...r, buildWith: undefined, buildOpen: true } : k && k !== r.buildWith ? { ...r, buildWith: k } : r;
};
const said = (reason: string) => (why(reason) ? ` Reason: "${why(reason)}".` : " No reason given.");
const DIRECTS: Record<DirectionKind, RegExp> = {
  requirements: /^Moved to the full path$/,
  plan: /^(G1: changes requested|Moved to the full path|Manual replan|Run resumed|G2: rework requested.*)$/,
  review: /^(G1: changes requested|Moved to the full path|Manual replan|Run resumed)$/,
  build: /^(Run resumed$|G2: rework requested)/,
};
export function directions(r: RunState, kind: DirectionKind): { title: string; reason: string }[] {
  const approved = r.log.findLastIndex((e) => e.person && e.title === "G1 approved");
  return r.log
    .filter((e, n) => n > approved && e.person && DIRECTS[kind].test(e.title))
    // Greedy: a reason may hold `".` itself; what follows the reason (the escalation note) never does.
    .map((e) => ({ title: e.title, reason: /Reason: "([\s\S]*)"\./.exec(e.text)?.[1] ?? "" }))
    .filter((d) => d.reason || d.title !== "Run resumed");
}
const human = (v: Viewer, title: string, text: string, at: number): LogEv => ({ actor: v.role, person: v.person, title, text, at });
/** An Admin deciding an escalated gate: the log says so and names the pool that should have decided (design ruling, E5.1). */
const POOL: Record<"g1" | "g2" | "answer", string> = { g1: "the Owners", answer: "the Owners", g2: "the Approvers" };
const decided = (v: Viewer, r: RunState, gate: "g1" | "g2" | "answer", title: string, text: string, at: number): LogEv =>
  v.role === "Admin" && r.escalated
    ? { ...human(v, title, `${text} Decided through escalation by the project Admin; the decision belonged to ${POOL[gate]}.`, at), viaEscalation: true }
    : human(v, title, text, at);

/** `answer`: one of the options the AI offered, or the person's own words (the question card has a field for them). */
export function answerQuestion<R extends RunState>(r: R, v: Viewer, words: string, at: number): R | null {
  const answer = words.trim();
  if (blockReason(v, r, "answer") || !r.question || !answer || !r.resume) return null;
  // The sentence brings its own full stop.
  const { asks, ...product } = r.product ?? { from: "idea" as const, answers: [] };
  const built = kindAnswered(r.question, answer);
  const next = { ...(r.product ? { product: { ...product, answers: [...product.answers, { question: r.question.text, answer }] } } : {}), ...(built ? { buildWith: built } : {}) };
  const a = decided(v, r, "answer", "Question answered", `"${r.question.text}" Answer: ${answer.replace(/\.$/, "")}.`, at);
  if (asks?.length) return productAsks(enter({ ...r, ...next, question: { ...r.question, answer }, resume: null }, r.resume, at, a), asks, at);
  return enter({ ...r, ...next, question: { ...r.question, answer }, resume: null }, r.resume, at, r.resume === "building" ? { ...a, directed: true } : a);
}
/**
 * `version`: the Goal Baseline version the person read; refused when it is no longer the current one. `design`: the version
 * of the design drawn in Figma that is approved with the plan, for the log.
 */
export function decideG1<R extends RunState>(r: R, v: Viewer, d: "approve" | "change" | "reject", reason: string, at: number, version?: string, design?: string): R | null {
  if (decisionProblem(v, r, "g1", d, reason, version)) return null;
  const at1 = r.baselineVersion ? { version: r.baselineVersion } : {};
  if (r.product && d === "approve") {
    return enter({ ...noted(r, "g1", v, reason, at), applying: { kind: "merge", sha: null, by: v.person } }, "g1", at, { ...decided(v, r, "g1", "G1 approved", `The product plan is agreed; its documents go into the project next.${said(reason)}`, at), ...at1 });
  }
  if (r.product && d === "change") return withWish(enter(noted(rechosen(r, reason), "g1", v, reason, at), "planning", at, { ...decided(v, r, "g1", "G1: changes requested", `The product plan is written again with this; its approval is asked again.${said(reason)}`, at), ...at1 }), reason);
  if (d === "approve") {
    const lock: Effect = { kind: "lock", version: r.baselineVersion, by: v.person };
    // After G1 the UI/UX Designer and the QA Automation Engineer, when on the run, work before the Software Engineer (PRD §4.5.2).
    return withTurn(enter({ ...noted(r, "g1", v, reason, at), ...(r.buildDefault && !r.buildWith ? { buildWith: r.buildDefault } : {}), applying: lock }, "building", at, { ...decided(v, r, "g1", "G1 approved", `Goal Baseline${design ? ` and design v${design}` : ""} agreed; the acceptance tests are locked next.${said(reason)}`, at), ...at1 }),
      firstOn(r, designsFirst(r) && r.designRound ? ["TestAutomation"] : ["Designer", "TestAutomation"]));
  }
  if (d === "change") return enter(noted(rechosen(r, reason), "g1", v, reason, at), "planning", at, { ...decided(v, r, "g1", "G1: changes requested", `The System Analyst revises the Goal Baseline${designsFirst(r) ? ", then the UI/UX Designer the design" : ""}; G1 is asked again.${said(reason)}`, at), ...at1 });
  return enter({ ...r, from: r.stage }, "rejected", at, { ...decided(v, r, "g1", "G1 rejected", `Every agent stops.${said(reason)}`, at), ...at1 });
}
/**
 * `sha`: the commit the person read; refused when the change moved on. One Approver's approval merges, whatever the risk
 * (owner's ruling, 2026-12-17: one person approves); one rejection ends the run.
 */
export function decideG2<R extends RunState>(r: R, v: Viewer, d: "approve" | "rework" | "reject", reason: string, at: number, p: Policy = POLICY, sha?: string, untriedRead = false): R | null {
  if (decisionProblem(v, r, "g2", d, reason, sha, p, untriedRead)) return null;
  const on = r.reviewSha ? { version: r.reviewSha } : {};
  if (d === "approve") {
    if (r.verdict !== "PASS" && !lookLeftOpen(r)) return null;
    const merge: Effect = { kind: "merge", sha: r.reviewSha, by: v.person, ...(r.untried ? { untried: true } : {}) };
    const knows = r.untried ? ` Approved knowing that nobody has built or tried the app. Not on this computer: ${missingText(r.untried)}.` : "";
    return add({ ...r, applying: merge, ...(r.synced ? { synced: null } : {}), ...(r.again ? { again: undefined } : {}) }, { ...decided(v, r, "g2", "G2 approved", `Evidence bundle read.${knows} The merge is applied next.${said(reason)}`, at), ...on });
  }
  if (d === "rework") {
    const asked = { ...decided(v, r, "g2", "G2: rework requested", `The Approver asked for another rework.${said(reason)}`, at), ...on, directed: true };
    const kept = unstuck(noted(r, "g2", v, reason, at));
    if (!p.noLimits && r.reworks >= p.rework) return park(add(kept, asked), "reworkRequestLimit", at, `The Approver's rework request hit the rework limit of ${p.rework}.`, r.escalated, p);
    const n = r.reworks + 1;
    // A person asked again: the look gets its rounds back.
    return enter({ ...kept, reworks: n, ...(kept.looks ? { looks: 0 } : {}), verdict: null, totals: { ...r.totals, reworks: r.totals.reworks + 1 } }, "building", at,
      { ...decided(v, r, "g2", `G2: rework requested (${usedOf({ used: n, max: p.noLimits ? null : p.rework })})`, `The Software Engineer fixes the code.${said(reason)}`, at), ...on, directed: true });
  }
  return enter({ ...r, from: r.stage }, "rejected", at, { ...decided(v, r, "g2", "G2 rejected", `Every agent stops.${said(reason)}`, at), ...on });
}
/**
 * The kill switch (FR-UI-13): an Admin stops a run that has not ended. A killed run never resumes. A run at the test
 * server has its test server stopped (`stopStaging`); a release under way is never cut off half done, so it is refused.
 */
export function kill<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (v.role !== "Admin" || ENDED.includes(r.stage) || r.stage === "releasing" || r.applying?.kind === "release" || r.applying?.kind === "rollback") return null;
  const server = atTestServer(r);
  // A killed run applies nothing: a decision's pending git effect is dropped, so `isEnded` holds once the test server is
  // stopped (the engine and the worker read it; before, a killed run could keep a pending merge).
  // Killed while parked: it stays at the stage it was parked at, so the stepper shows where the work stopped.
  return enter({ ...r, applying: null, ...stopServer(r, v), from: r.stage === "parked" ? r.from : r.stage }, "killed", at, human(v, "Kill switch", `Every agent of this run stops.${server ? " The test server is stopped next." : ""}${said(reason)}`, at));
}
/** Where one request may be stopped: an agent or the checks work on it, or it waits for its turn or for an answer to one. */
const STOPPABLE: readonly Stage[] = ["intake", "triage", "planning", "building", "ci", "qa", "needsInput"];
/** Why this request cannot be stopped now, or null. Who may stop it is `viewerCode`'s rule (act "stop"). */
export function stopProblem(r: RunState): string | null {
  if (STOPPABLE.includes(r.stage)) return null;
  if (r.stage === "parked") return "This request is paused already.";
  return isEnded(r) ? "This request has ended." : "This request waits for a decision or is being released, so no AI is stopped here. Decide it on its card.";
}
/**
 * A person stops this one request (PRD 1.34): whoever sent it, a Product Owner or an Admin. The run parks where it is, its
 * limits and an open question kept, and `decideParked` lets it go on from there, plans anew or closes it. `open`: the
 * agent's step this cuts off.
 */
export function stopRun<R extends RunState>(r: R, v: Viewer, reason: string, at: number, open: { agent: Agent; attempt: number } | null = null): R | null {
  if (stopProblem(r) || (v.person !== r.requester && v.role !== "Owner" && v.role !== "Admin")) return null;
  const asked = add({ ...r, stoppedBy: v.person }, human(v, "Request stopped", `The AI stops working on this request.${said(reason)}`, at));
  return park(open ? stepCutOff(asked, at, open.agent, open.attempt) : asked, "stopped", at, `The work was stopped on purpose; nothing failed.${said(reason)}`, false);
}
/** The run may have its test server running: at the test server or G3, or parked from there. */
const atTestServer = (r: RunState): boolean => {
  const where = r.stage === "parked" ? r.from : r.stage;
  return where === "staging" || where === "g3";
};
/** Ending a run that may have a test server running leaves `stopStaging` for the worker, so no test server is left behind. */
const stopServer = (r: RunState, v: Viewer): Partial<RunState> => (atTestServer(r) ? { applying: { kind: "stopStaging", by: v.person } } : {});

/**
 * A human review (PRD §11.1): an Approver labels the change after QA judged it. It is the human label False PASS QA and the
 * AC gap rate are measured against; it changes nothing in the run. `verdictSeq` names the verdict event judged: the event
 * seq in the engine's store, or here, by default, the last verdict's place in the log (`toEvents` numbers it the same way).
 */
export function humanReview<R extends RunState>(r: R, v: Viewer, o: { label: ReviewLabel; blind: boolean; note: string; verdictSeq?: number }, at: number): R | null {
  const last = r.log.findLastIndex((e) => e.title.startsWith("QA verdict: "));
  if (v.role !== "Approver" || last < 0) return null;
  const how = o.blind ? "Blind: QA's verdict was not read first." : "Not blind: QA's verdict was read first.";
  return add(r, { ...human(v, "Human review", `${REVIEW_TEXT[o.label]}. ${how} ${o.note.trim() || "No note."}`, at), review: { label: o.label, blind: o.blind, verdictSeq: o.verdictSeq ?? last + 1 } });
}

// ---------------------------------------------------------------- decisions' git effects (Option A)

const short = (sha: string) => sha.slice(0, 7);
/**
 * The worker applied the pending effect: its own Orchestrator event with the commit. A merge ends the run as merged, or,
 * `deploy` true (the project has deploy settings on main), goes on to the test server with the readiness check first;
 * `deploy` false says the project has none. A rollback ends the run rolled back to `sha`; a stopped test server after a
 * cancel ends it merged. The readiness, test server and release steps report through their own functions below.
 */
/** `nothingBefore`: a rollback of a first release, with no earlier version to put back (production is stopped). */
/** `added`: main had no deploy settings and this request brings them; `fixed`: main's could not be read and this request repairs
 * them. Either way they count from the next run. */
export function effectApplied<R extends RunState>(r: R, e: { kind: Effect["kind"]; sha: string }, at: number, o: { deploy?: boolean; nothingBefore?: boolean; added?: boolean; fixed?: boolean; /** An app for phones, which has no release yet (PRD 19.5). */ phone?: boolean; /** A rebase: the product's rules this run changes were changed in main too, so its plan is written and approved again; `tests`: an old test it retires was. */ planAgain?: boolean | "tests" } = {}): R {
  if (r.applying?.kind !== e.kind || e.kind === "staging" || e.kind === "release") return r;
  const done = { ...r, applying: null, ...(e.kind === "merge" && r.synced ? { synced: null } : {}) };
  if (e.kind === "start") return add(done, ev("Orchestrator", "Run branch created", `aidlc/run-${r.id} from main at ${short(e.sha)}.`, at));
  if (e.kind === "rebase" && o.planAgain) {
    return enter({ ...done, replanning: false, ...(r.turn ? { turn: null } : {}) }, "planning", at, ev("Orchestrator", "Run branch restarted from main",
      o.planAgain === "tests" ? `aidlc/run-${r.id} from main at ${short(e.sha)}. An old test this plan retires was changed there, so the plan is written again and a person approves it.`
        : `aidlc/run-${r.id} from main at ${short(e.sha)}. The product's PRD was changed there in the same place, so the plan is written again and a person approves it.`, at));
  }
  if (e.kind === "rebase") return add(done, ev("Orchestrator", "Run branch restarted from main", `aidlc/run-${r.id} from main at ${short(e.sha)}; the run's own files kept.`, at));
  if (e.kind === "lock") return add(done, ev("Orchestrator", "Acceptance tests locked", `Locked at ${short(e.sha)}.`, at));
  if (e.kind === "rollback") {
    // A project's own rollback command may not name the commit it put back: then the words say so, and no version is kept.
    const back = e.sha ? ev("Orchestrator", "Rolled back", `Rolled back to ${short(e.sha)}.`, at, { version: e.sha })
      : ev("Orchestrator", "Rolled back", o.nothingBefore ? "Rolled back: there was no version before this one, so production is stopped." : "Rolled back to the previous version.", at);
    return enter({ ...done, parkCause: null, from: null }, "rolledBack", at, back);
  }
  if (e.kind === "stopStaging") {
    if (r.stage === "g3") return enter(done, "merged", at, ev("Orchestrator", "Release cancelled", "The code stays in main; the test server is stopped.", at));
    return add(done, ev("Orchestrator", "Test server stopped", "The test server of this run is stopped.", at));
  }
  const merged = ev("Orchestrator", "Merged", `Merged into main as ${short(e.sha)}.`, at);
  // What nobody has tried is never put anywhere. Its version is kept, so that it can be released once it was tried.
  if (r.untried) return enter(done, "merged", at, { ...merged, ...(o.deploy === true && e.sha ? { version: e.sha } : {}) }, ev("Orchestrator", "Not released", "Nobody has built or tried this app, so it is not released. The run ends at the merge.", at));
  if (o.deploy === true) {
    return enter({ ...done, applying: { kind: "staging", ready: false, sha: e.sha || null } }, "staging", at, { ...merged, ...(e.sha ? { version: e.sha } : {}) });
  }
  if (o.deploy === false) return enter(done, "merged", at, merged, ev("Orchestrator", "No deploy set up", o.phone ? "An app for phones is tried in a browser with each request. It has no release yet, so the run ends at the merge." : o.added || o.fixed ? `This request ${o.added ? "adds" : "fixes"} the deploy settings. They apply from the next run, so this run ends at the merge.` : "This project has no deploy set up. The run ends at the merge.", at));
  return enter(done, "merged", at, merged);
}
/**
 * Git no longer matches what was approved: the decision stays in the log, marked not applied, and the run parks for the
 * role that decided ("Changed after the decision", the system's). `baselineVersion`: the Goal Baseline now in git, which
 * G1 is asked on again.
 */
export function effectRefused<R extends RunState>(r: R, what: string, at: number, o: { baselineVersion?: string } = {}): R {
  const a = r.applying;
  if (!a || (a.kind !== "lock" && a.kind !== "merge")) return r;
  const gate = a.kind === "lock" || r.product ? "G1" : "G2";
  const base: R = { ...r, applying: null, ...(o.baselineVersion ? { baselineVersion: o.baselineVersion } : {}) };
  const noted = add(base, ev("Orchestrator", `${gate} approval not applied`, `${a.by} approved ${gate}; git no longer matches it. ${what}`, at));
  return park(noted, "changed", at, `${a.by} approved ${gate}, but ${what.charAt(0).toLowerCase()}${what.slice(1)}`);
}

/**
 * The approved change no longer fits main: another run already merged changes to the same lines (PRD 0.17 section 7). The
 * merge is not made and main stays as it was; the G2 approval lapses (kept in the log, marked not applied) and the run
 * parks for an Approver. Only a pending merge can conflict.
 */
export function mergeConflicted<R extends RunState>(r: R, files: readonly string[], at: number): R {
  const a = r.applying;
  if (a?.kind !== "merge") return r;
  if (r.product) {
    // These two come from the plan itself, so no agent works from what was changed in them.
    const names = files.join(", "), anew = files.filter((f) => /^docs\/product\/(?:requests\.json|references\.md)$/.test(f));
    const kept = add({ ...r, applying: null }, ev("Orchestrator", "G1 approval not applied", `${a.by} approved the product plan; meanwhile ${names} changed in the project. Nothing was merged.`, at));
    return park(withWish(kept, `These documents changed in the project meanwhile: ${names}. They lie there as the project has them now: keep what they say, and make the others fit.`), "mergeConflict", at,
      `${a.by} approved the product plan, but ${names} changed in the project meanwhile.${anew.length ? ` The next version writes ${anew.join(" and ")} anew, without what was changed there by hand.` : ""}`);
  }
  const where = files.length ? files.join(", ") : "files another run changed";
  const noted = add({ ...r, applying: null, ...(r.synced ? { synced: null } : {}) }, ev("Orchestrator", "G2 approval not applied", `${a.by} approved G2; the change clashes with main in ${where}. Nothing was merged.`, at));
  return park(noted, "mergeConflict", at, `${a.by} approved G2, but the change clashes with another run already merged into main, in ${where}.`);
}

/**
 * Sync before merge (PRD section 7, kontrak-agent-0.79 section 2): main moved after the run was checked, and the branch
 * now holds main at `sha` without a clash. The pending merge waits: the automatic checks and QA run again on the combined
 * code (the commit G2 approved is no longer the one to merge). `overlap`: the run's files main changed meanwhile.
 */
export function syncedWithMain<R extends RunState>(r: R, sha: string, overlap: readonly string[], at: number): R {
  const a = r.applying;
  if (a?.kind !== "merge") return r;
  const both = overlap.length ? ` Main also changed ${overlap.join(", ")}, so the final approval is asked again once they pass.` : "";
  return enter({ ...r, applying: null, verdict: null, reviewSha: null, synced: { sha, by: a.by, overlap: [...overlap], ...(a.untried ? { untried: true } : {}) } }, "ci", at,
    ev("Orchestrator", "Synced with main", `This run's branch now holds main at ${short(sha)}: another change reached main after this one was checked. The automatic checks and QA run again on the combined code.${both}`, at, { version: sha }));
}
/**
 * After a sync, once QA passed again on the commit now bound for review (`reviewSha`): with no overlap the G2 approval
 * already given stands and the merge is applied; with an overlap, or with points open in the look, the run waits for a new
 * final approval. Anything else as is.
 */
export function mergeAfterSync<R extends RunState>(r: R, at: number): R {
  const s = r.synced;
  if (!s || r.stage !== "verified") return r;
  // The person took the look as it was; what is open on the combined code may be something else.
  if (lookLeftOpen(r)) {
    return add(r, ev("Orchestrator", "Final approval asked again", `On the combined code QA found open points in ${ONLY_IN[finishOf(r.log.findLast((e) => e.criteria)?.criteria)]} only. ${s.by}'s earlier approval was for the change before that, so the final approval is asked again.`, at));
  }
  if (r.verdict !== "PASS") return r;
  // Approved as an app that was tried; on the combined code nobody could.
  if (r.untried && !s.untried) {
    return add(r, ev("Orchestrator", "Final approval asked again", `This time nobody could build or try the app. ${s.by}'s earlier approval was for the change before that, so the final approval is asked again.`, at));
  }
  if (s.overlap.length) {
    return add(r, ev("Orchestrator", "Final approval asked again", `QA passed again on the combined code, but main also changed ${s.overlap.join(", ")}. ${s.by}'s earlier approval was for the change before that, so the final approval is asked again.`, at));
  }
  return add({ ...r, applying: { kind: "merge", sha: r.reviewSha, by: s.by, ...(r.untried ? { untried: true } : {}) } },
    ev("Orchestrator", "Merging after the sync", `The automatic checks and QA passed again on the combined code, and main changed none of this run's files meanwhile: ${s.by}'s final approval stands. The merge is applied next.`, at, r.reviewSha ? { version: r.reviewSha } : {}));
}

/** Why the checks cannot run again on this version, or null: it waits for the final approval or is in main, and nobody has tried it. Who may ask: whoever gives the final approval. */
export function checkAgainProblem(r: RunState): string | null {
  if (r.applying) return APPLYING_PROBLEM;
  if (!r.untried || (r.stage !== "verified" && r.stage !== "merged")) return "This request has no app that is still to be tried.";
  return null;
}
/** The run whose "g2" seat may ask for it: the final approval's, also once it was given. */
export const checkAgainSeat = (r: RunState): RunState => ({ ...r, stage: "verified", applying: null });
/**
 * A person has the checks run again on a version nobody had tried, once the tools are there. QA judges it anew when the app was tried;
 * anything red goes back to the Software Engineer as in any round, also when the version is in main already: the request is then open
 * again, and its repair needs a final approval of its own.
 */
export function checkAgain<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (checkAgainProblem(r) || blockReason(v, checkAgainSeat(r), "g2")) return null;
  const again = { stage: r.stage as "verified" | "merged", sha: r.reviewSha, verdict: r.verdict };
  return enter({ ...r, ci: 0, verdict: null, escalated: false, again }, "ci", at,
    human(v, "App checked again", `The automatic checks run once more on the same version, to build and try the app.${said(reason)}`, at));
}
/** QA passed what was in main already: nothing is merged a second time. A version that changed meanwhile waits for its approval. */
export function settleAgain<R extends RunState>(r: R, at: number, same: boolean): R {
  if (!r.again || r.stage !== "verified") return r;
  const { stage } = r.again, rest = { ...r, again: undefined };
  if (stage !== "merged") return rest;
  if (!same || r.verdict !== "PASS" || r.untried) return add(rest, ev("Orchestrator", "Final approval asked again", "After the version in main was tried, something is left to decide, so the final approval is asked again.", at));
  return enter(rest, "merged", at, ev("Orchestrator", "App tried", "The version in main was built and tried, and QA passed it. Nothing had to change.", at));
}

/** Where `resume` sends a parked run back to, by what parked it. */
const RESUME: Record<ParkCause, Stage> = { ciLimit: "building", qaLimit: "building", reworkRequestLimit: "building", inconclusive: "qa", blocked: "building", g1Timeout: "g1", gate: "building", questionTimeout: "needsInput", g2Timeout: "verified", budget: "building", changed: "g1", mergeConflict: "building", stepCostLimit: "building", stopped: "building", repoMissing: "building", liveOff: "building", projectNotLive: "building", stepFailed: "building", killSwitch: "building", deployNotReady: "staging", stagingUnhealthy: "staging", rollbackFailed: "live" };
/** G1's approval still stands: a person approved the plan and, since then, git matched it and nobody was asked again. */
const planApproved = (r: RunState): boolean =>
  r.log.findLastIndex((e) => e.person && e.title === "G1 approved") > r.log.findLastIndex((e) => /^(Waiting for G1|G1: changes requested|G1 approval not applied)$/.test(e.title));
export function decideParked<R extends RunState>(r: R, v: Viewer, d: ParkedWay, reason: string, at: number): R | null {
  if (!r.parkCause || blockReason(v, r, "parked") || !parkedWays(r).includes(d)) return null;
  if (DEPLOY_STOPS.includes(r.parkCause)) return deployParked(r, v, d, reason, at);
  // Nothing failed on a request a person stopped, so nothing is reset: it goes on as if it had not been stopped.
  if (r.parkCause === "stopped" && d === "resume") {
    return enter({ ...noted(r.from === "planning" && !r.replanning ? rechosen(r, reason) : r, "parked", v, reason, at), parkCause: null, from: null }, r.from!, at, human(v, "Run resumed", `The run goes on where it stopped.${said(reason)}`, at));
  }
  if (d !== "close" && r.from && DEPLOY_STAGES.includes(r.from)) {
    if (d === "replan") return null;
    const again: Partial<RunState> = r.from === "staging" ? { applying: { kind: "staging", ready: false, sha: deploySha(r) } } : {};
    return enter({ ...r, ...again, parkCause: null, from: null, escalated: false }, r.from, at, human(v, "Run resumed", `The run goes on where it stopped.${said(reason)}`, at));
  }
  // A closed run applies nothing: a pending effect (an approved merge that could not run) is only kept, for `reopenRun`.
  if (d === "close") {
    const text = r.from && DEPLOY_STAGES.includes(r.from) ? "Closed without a release. The change stays in main." : "Closed without a merge.";
    return enter({ ...r, closed: true, closedWith: r.applying ?? null, applying: null, ...stopServer(r, v) }, "rejected", at, human(v, "Parked run closed", `${text}${said(reason)}`, at));
  }
  // Stopped by something that says nothing about the criteria (a usage limit, a refused file): what was counted stays, and the
  // Solution Architect, when it was at work, still knows what it looks for.
  const judged = d === "replan" || r.parkCause === "qaLimit" || r.parkCause === "inconclusive" || r.parkCause === "blocked", known = noted(r, "parked", v, reason, at);
  const fresh: R = { ...(judged ? unstuck(known) : known), ci: 0, reworks: 0, ...(r.looks || r.lookReworks ? { looks: 0, lookReworks: 0 } : {}), replans: 0, escalated: false, parkCause: null, blockedBy: null, from: null, verdict: null };
  // After a merge conflict both ways go on from the latest main (PRD 0.17 section 7): the worker restarts the branch first.
  const rebase: Partial<RunState> = r.parkCause === "mergeConflict" ? { applying: { kind: "rebase" }, reviewSha: null } : {};
  if (d === "replan") {
    if (r.triage?.path !== "full") return null;
    // Only an approved plan is rewritten inside what was agreed and goes straight back to the code. One G1 never approved
    // (stopped while it was planned, G1 past its time, an approval git no longer matched) is written like the first: G1 is asked.
    const again: Partial<RunState> = planApproved(r) ? { replanning: true, replans: 1, totals: { ...r.totals, replans: r.totals.replans + 1 } } : { replanning: false };
    // An approved merge that was not applied yet lapses: whoever asks for a new plan does not want this version in the app.
    const lapsed = r.applying?.kind === "merge" ? r.applying : null;
    const notMerged = lapsed ? [ev("Orchestrator", "G2 approval not applied", `${lapsed.by} approved G2; a new plan was asked for before the merge. Nothing was merged.`, at)] : [];
    return enter({ ...(planApproved(r) ? fresh : rechosen(fresh, reason)), ...rebase, ...(lapsed ? { applying: null } : {}), ...(r.turn ? { turn: null } : {}), ...again }, "planning", at, ...notMerged,
      human(v, "Manual replan", `Limits reset by a person. The System Analyst rewrites the plan.${said(reason)}`, at));
  }
  // A change after G2 goes through CI and QA again; a Goal Baseline changed after G1 is decided again at G1.
  const by = r.parkCause === "budget" || r.parkCause === "stepCostLimit" || SYSTEM_STOPS.includes(r.parkCause) ? (r.from ?? RESUME[r.parkCause]) : r.parkCause === "changed" ? (r.product ? "planning" : r.from === "verified" ? "ci" : "g1") : RESUME[r.parkCause];
  // A run stopped while it was planned goes back to planning: code is never written before G1 (a gate refusal of the
  // Planner, Business Analyst or Solution Architect parks with RESUME "building", which would skip G1).
  const back: Stage = (r.from === "planning" || r.product) && by === "building" ? "planning" : by;
  // Back at G2 (a G2 timeout, a system stop while it waited there): QA's verdict on the same commit still stands, or the
  // final approval could never be given.
  const kept: Partial<RunState> = back === "verified" ? { verdict: r.verdict, ...(r.looks ? { looks: r.looks } : {}) } : {};
  return enter({ ...(back === "planning" ? withWish(rechosen(fresh, reason), r.product?.result && r.parkCause !== "changed" ? reason : "") : fresh), ...kept, ...rebase, ...(r.turn && back !== r.from ? { turn: null } : {}) }, back, at, human(v, "Run resumed", `Limits reset by a person.${said(reason)}`, at));
}
/** A closed run as it was just before it was closed: paused, with the same cause, ways on and pending effect. */
export function parkedAgain<R extends RunState>(r: R): R {
  const { closedWith, ...was } = r;
  return { ...was, stage: "parked", closed: false, applying: closedWith ?? null } as R;
}
/**
 * The run whose "parked" seat may reopen it (`viewerCode`): whoever could decide it before it was closed. A stop its sender
 * may undo is theirs only while they closed it too: what a Product Owner or an Admin closed is not the sender's to reopen.
 */
export function reopenSeat(r: RunState): RunState {
  const by = r.log.findLast((e) => e.title === "Parked run closed")?.person;
  return { ...parkedAgain(r), ...(r.parkCause === "stopped" && by ? { stoppedBy: by } : {}) };
}
/** A run closed before its pending effect was kept: whether its branch or its approved tests were still to be made, which going on would skip. */
const missedStep = (r: RunState): boolean => {
  const last = (title: string) => r.log.findLastIndex((e) => e.title === title);
  return r.closedWith === undefined && (last("Run branch created") < 0 || last("G1 approved") > last("Acceptance tests locked"));
};
/** Why this run cannot be reopened, or null (PRD 1.38). Who may is `viewerCode`'s rule for `reopenSeat` (act "parked"). */
export function reopenProblem(r: RunState): string | null {
  if (r.stage !== "rejected" || !r.closed || !r.parkCause) return "This request is not closed, so there is nothing to reopen.";
  if (DEPLOY_STOPS.includes(r.parkCause) || (r.from && DEPLOY_STAGES.includes(r.from))) return "This request's change is in the app's code already, so it can't be reopened. Send a new request for what is still needed.";
  if (!parkedWays(r).includes("resume")) return "This request can't go on in this project, so it can't be reopened. Send it as a new request.";
  return missedStep(r) ? "This request was closed before its first steps were done, so it can't be reopened. Send it as a new request." : null;
}
/**
 * A person opens a closed run again (PRD 1.38): it is paused where it was closed and nothing starts by itself; going on, a
 * new plan or closing it once more is the decision on its card, under the same rules as before.
 */
export function reopenRun<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (reopenProblem(r)) return null;
  const was = parkedAgain(r);
  if (blockReason(v, was, "parked")) return null;
  return enter({ ...was, reopenedAt: at }, "parked", at, human(v, "Request reopened", `The request is paused again where it was closed. No agent works until a person decides.${said(reason)}`, at));
}
/**
 * A stopped deploy step (kontrak G3 sections 4 and 8): resume runs it again, the readiness check first for the test
 * server, the rollback again for a rollback; the change is in main, so there is no replan and the agents' limits stay.
 * Close ends the run without a release (the code stays in main).
 */
function deployParked<R extends RunState>(r: R, v: Viewer, d: "resume" | "replan" | "close", reason: string, at: number): R | null {
  if (d === "replan") return null;
  const rollback = r.parkCause === "rollbackFailed";
  if (d === "close") {
    return enter({ ...r, closed: true, applying: null, ...stopServer(r, v) }, "rejected", at, human(v, "Parked run closed",
      rollback ? `Closed with the rollback unfinished: check production.${said(reason)}` : `Closed without a release. The change stays in main.${said(reason)}`, at));
  }
  const again: Effect = rollback ? { kind: "rollback", by: v.person } : { kind: "staging", ready: false, sha: deploySha(r) };
  const back: Stage = rollback ? (r.from === "releasing" ? "releasing" : "live") : "staging";
  return enter({ ...r, parkCause: null, from: null, escalated: false, applying: again }, back, at,
    human(v, "Run resumed", `${rollback ? "The rollback runs again." : "The deploy check and the test server run again."}${said(reason)}`, at));
}
/** A health report that does not hold together (ok without a 2xx, a test server off 127.0.0.1): never taken as healthy. */
const UNREADABLE = "The health check result could not be read, so it counts as not healthy.";
const WAITING_G3 = (at: number) => ev("Orchestrator", "Waiting for G3", "The requester, a Product Owner or an Admin opens the test server, then releases, holds or cancels. Nothing is released by itself.", at);
/**
 * The readiness check (section 8), before the test server starts: the settings parse and every deploy key named is set.
 * Ready: the test server starts next. Not ready: the run parks for the Admin, the test server is not started and
 * production is not touched.
 */
export function deployReadiness<R extends RunState>(r: R, reported: Readiness, at: number): R {
  if (!only(r, "staging") || r.applying?.kind !== "staging" || r.applying.ready) return r;
  // A report that does not hold together is never taken as ready (fail closed).
  const readiness = validReadiness(reported) ?? { config: false, secrets: [], problem: "The readiness check could not be read" };
  const text = readinessText(readiness);
  const checked = add(r, ev("Orchestrator", "Deploy readiness checked", text, at, { readiness }));
  if (readinessOk(readiness)) return { ...checked, applying: { ...r.applying, ready: true } };
  return park({ ...checked, applying: null }, "deployNotReady", at, `${text} The test server was not started.`);
}
/** The test server's health check: healthy waits for G3; not healthy parks for the Admin (the engine stops what it started). */
export function stagingChecked<R extends RunState>(r: R, reported: Health, at: number): R {
  if (!only(r, "staging") || r.applying?.kind !== "staging" || !r.applying.ready || reported.target !== "staging") return r;
  // A check that does not hold together (ok without a 2xx, an address off 127.0.0.1) counts as not healthy.
  const health = validHealth(reported), sha = r.applying.sha;
  if (!health) return park(add({ ...r, applying: null }, ev("Orchestrator", "Test server not healthy", UNREADABLE, at)), "stagingUnhealthy", at, `${UNREADABLE} Production is not touched.`);
  const e = ev("Orchestrator", health.ok ? "Test server healthy" : "Test server not healthy", healthText(health), at, { health, ...(sha ? { version: sha } : {}) });
  if (health.ok) return enter({ ...r, applying: null }, "g3", at, e, WAITING_G3(at));
  return park(add({ ...r, applying: null }, e), "stagingUnhealthy", at, `${healthText(health)} Production is not touched.`);
}
/**
 * G3 (section 2): release (production next), hold (the run waits, the test server keeps running) or cancel (a reason is
 * required; the test server is stopped and the run ends merged). Never timed out, never released by itself.
 */
export function decideG3<R extends RunState>(r: R, v: Viewer, d: "release" | "hold" | "cancel", reason: string, at: number, p: Policy = POLICY): R | null {
  if (decisionProblem(v, r, "g3", d, reason, undefined, p)) return null;
  if (d === "release") {
    return enter({ ...r, applying: { kind: "release", by: v.person, sha: deploySha(r) } }, "releasing", at,
      human(v, "G3 released", `Test server checked. Production is updated next, then its health is checked.${said(reason)}`, at));
  }
  if (d === "hold") return add(r, human(v, "G3 held", `The release waits; the test server keeps running.${said(reason)}`, at));
  return add({ ...r, applying: { kind: "stopStaging", by: v.person } }, human(v, "G3 cancelled", `Nothing is released. The test server is stopped next; the code stays in main.${said(reason)}`, at));
}
/**
 * What would make the release fail was found before anything in production changed (PRD 19.6 R-1): the run waits at G3 again,
 * its test server still running, and the next "release" is all it takes once the cause is gone.
 */
export function releaseBlocked<R extends RunState>(r: R, reported: ReleaseBlock, at: number): R {
  if (!only(r, "releasing") || r.applying?.kind !== "release") return r;
  const block = validReleaseBlock(reported);
  return enter({ ...r, applying: null }, "g3", at, ev("Orchestrator", "Release not started", releaseBlockText(reported), at, block ? { releaseBlock: block } : {}), WAITING_G3(at));
}
/** Whether production is, or is becoming, this run's: a release was given that neither was turned back nor was rolled back. */
export const releaseStands = (r: RunState): boolean => r.stage !== "rolledBack" && lastRelease(r)?.title === "G3 released";
/**
 * Why this run's version cannot be released from the project's page (PRD 19.6 R-3), or null: it is in main, set up to go
 * live, and not live because its release failed, was cancelled or was closed. Which run is offered is the caller's rule.
 */
export function releaseAgainProblem(r: RunState): string | null {
  if (!deploySha(r)) return "This request's change was not set up to go live, so there is nothing to release.";
  if (r.untried) return "Nobody has built or tried this app, so it can't be released.";
  if (!AGAIN_FROM.includes(r.stage)) return "This request's release is not over, so it can't be started again.";
  return r.applying ? APPLYING_PROBLEM : null;
}
const AGAIN_FROM: readonly Stage[] = ["merged", "rolledBack", "rejected", "killed"];
/**
 * The one run of a project whose version may be released again: the one merged last, since main then holds every earlier
 * change too. An app nobody has tried counts only once it was. Null when no version ever reached main with a way to go live.
 */
export function versionInMain<T extends { run: RunState }>(runs: readonly T[]): T | null {
  return runs.reduce<T | null>((best, x) => (mergedAt(x.run) > (best ? mergedAt(best.run) : -1) ? x : best), null);
}
const mergedAt = (r: RunState): number => (deploySha(r) && !r.untried ? r.log.findLast((e) => e.title === "Merged")!.at : -1);
/**
 * The run that was merged after this one and is live or being released, or null. Then this one stays out of production: main's
 * order is the order of the versions, and the newer one would be gone from production with nobody told.
 */
export function newerLive<T extends { run: RunState }>(runs: readonly T[], r: RunState): T | null {
  return runs.find((x) => (x.run.stage === "live" || x.run.stage === "releasing") && mergedAt(x.run) > mergedAt(r)) ?? null;
}
/** Going on with a parked run would bring its version towards production: not when what is left is to undo a release. */
export const resumesRelease = (r: RunState): boolean => r.parkCause !== "rollbackFailed" && r.from != null && DEPLOY_STAGES.includes(r.from) && r.from !== "live";
/** The run whose "g3" seat may ask for its release again: whoever could release it. */
export const releaseSeat = (r: RunState): RunState => ({ ...r, stage: "g3", applying: null });
/** A person asks for the release of a version that is in main and not live: readiness, the test server, then G3 as always. No agent works. */
export function decideReleaseAgain<R extends RunState>(r: R, v: Viewer, reason: string, at: number): R | null {
  if (releaseAgainProblem(r) || blockReason(v, releaseSeat(r), "g3")) return null;
  const { closedWith: _done, ...was } = r;
  return enter({ ...was, closed: false, parkCause: null, from: null, escalated: false, applying: { kind: "staging", ready: false, sha: deploySha(r) } } as unknown as R, "staging", at,
    human(v, "Release asked again", `The version in main goes to the test server, then waits for the release approval. No agent works on it.${said(reason)}`, at));
}
/** Production's health check after the release: healthy is live; not healthy puts the previous version back at once. */
export function productionChecked<R extends RunState>(r: R, reported: Health, at: number): R {
  if (!only(r, "releasing") || r.applying?.kind !== "release" || reported.target !== "production") return r;
  const health = validHealth(reported), sha = r.applying.sha;
  const e = health ? ev("Orchestrator", health.ok ? "Production healthy" : "Production not healthy", healthText(health), at, { health }) : ev("Orchestrator", "Production not healthy", UNREADABLE, at);
  if (health?.ok) {
    return enter({ ...r, applying: null }, "live", at, e, ev("Orchestrator", "Live", `The release is live${sha ? ` at ${short(sha)}` : ""}. The requester, a Product Owner or an Admin may still roll it back.`, at, sha ? { version: sha } : {}));
  }
  return add({ ...r, applying: { kind: "rollback", by: null } }, e, ev("Orchestrator", "Rolling back", "Production is not healthy after the release; the previous version is put back next.", at));
}
/** A person asks for a rollback once live (a reason is required): the previous version is put back next. */
export function decideRollback<R extends RunState>(r: R, v: Viewer, reason: string, at: number, p: Policy = POLICY): R | null {
  if (decisionProblem(v, r, "rollback", "rollback", reason, undefined, p)) return null;
  return add({ ...r, applying: { kind: "rollback", by: v.person } }, human(v, "Roll back asked", `The previous version is put back next.${said(reason)}`, at));
}
/**
 * A deploy command failed before any health check (it exited non-zero, or timed out): the test server did not start (the
 * run parks for the Admin, production untouched), the release failed (the previous version goes back at once), the
 * rollback did not finish (`rollbackFailed`), or the test server did not stop (the run ends anyway, the log says so).
 */
export function deployCommandFailed<R extends RunState>(r: R, why: string, at: number): R {
  const a = r.applying, reason = why.trim().slice(0, 300);
  if (a?.kind === "staging" && a.ready && r.stage === "staging") {
    const text = reason || "The test server's start command failed.";
    return park(add({ ...r, applying: null }, ev("Orchestrator", "Test server did not start", text, at)), "stagingUnhealthy", at, `${text} Production is not touched.`);
  }
  if (a?.kind === "release" && r.stage === "releasing") {
    return add({ ...r, applying: { kind: "rollback", by: null } }, ev("Orchestrator", "Release failed", reason || "The release command failed.", at),
      ev("Orchestrator", "Rolling back", "The release did not finish; the previous version is put back next.", at));
  }
  if (a?.kind === "rollback") return rollbackFailed(r, reason, at);
  if (a?.kind === "stopStaging") {
    // Never stuck on a stop: the run goes on to its end, and the log says the server may still be running.
    const e = ev("Orchestrator", "Test server did not stop", `${reason || "The test server's stop command failed."} It may still be running: stop it by hand.`, at);
    if (r.stage === "g3") return enter({ ...r, applying: null }, "merged", at, e, ev("Orchestrator", "Release cancelled", "The code stays in main. The test server may still be running.", at));
    return add({ ...r, applying: null }, e);
  }
  return r;
}
/** The rollback did not finish: the run parks for the Admin; production may still run the new version. */
export function rollbackFailed<R extends RunState>(r: R, why: string, at: number): R {
  if (r.applying?.kind !== "rollback") return r;
  const reason = why.trim() || "The rollback command failed.";
  return park(add({ ...r, applying: null }, ev("Orchestrator", "Rollback failed", reason, at)), "rollbackFailed", at, `${reason} Production may still run the new version.`);
}
