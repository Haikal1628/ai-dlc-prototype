import { toEvents } from "@starterkit/shared/aidlc/events";
import { listRun, requestStatus } from "@starterkit/shared/aidlc/lists";
import * as R from "@starterkit/shared/aidlc/run";
import type { Lang } from "../i18n/core";
import { EXAMPLES } from "./example";
import type { Training } from "./list";
import { type Frame, PLAN_SHA, type Recorded, SHA, T0, TRAINEE } from "./server";

/**
 * The example's requests as the real state machine takes them (`aidlc/run.ts`), one frame per state, for the training to play
 * in the page. Made on the server when the page is asked for: the state machine in the browser's code would ride along on
 * every page that uses a small part of it (10 KiB more on eight of them). Never imported by client code.
 */
const FREE = { cost: 0, ms: 4000 };
const OWNER = { person: TRAINEE, role: "Owner" } as R.Viewer;
/** How long each step seems to take. */
const MS = { planning: 6000, building: 5000, ci: 2500, qa: 3500, applying: 700, piece: 1600 } as const;

/** Plays one request: each `next` is a state, at the time its frame begins (`T0` plus its number, filled in by the page). */
function player(first: (at: number) => R.RunState) {
  const frames: Frame[] = [];
  let run = first(T0);
  const keep = (ms: number | null) => {
    const events = toEvents(run).map((e, n) => ({ seq: n + 1, at: e.at, event: { ...e, seq: n + 1 } }));
    const is = requestStatus(run.stage, "live");
    // As it would come over the wire: nothing but plain values.
    frames.push(JSON.parse(JSON.stringify({ stage: run.stage, applying: !!run.applying, ms, run, listed: listRun(run), events, status: is === "running" ? "working" : is })) as Frame);
  };
  return {
    frames, keep,
    next(step: (r: R.RunState, at: number) => R.RunState | null, ms: number | null) {
      const n = step(run, T0 + frames.length);
      if (!n || n === run) throw new Error(`The training's example does not move on from "${run.stage}".`);
      run = n;
      keep(ms);
    },
  };
}
const sent = (id: number, title: string, text: string, product?: "idea") => (at: number) =>
  R.triaged(R.intakeDone(R.newRun({ id, title, text, requester: TRAINEE, at, roles: [], ...(product ? { product } : {}) }), at), at);

function change(lang: Lang): Frame[] {
  const x = EXAMPLES[lang], p = player(sent(1, x.title, x.request)), slug = lang === "id" ? "kontak" : "contact";
  p.keep(MS.planning);
  p.next((r, at) => R.withPlanSummary(R.withBaseline(R.planReady(r, at, FREE), PLAN_SHA), x.plan as Parameters<typeof R.withPlanSummary>[1]), null);
  p.next((r, at) => R.decideG1(r, OWNER, "approve", "", at, PLAN_SHA), MS.applying);
  p.next((r, at) => R.effectApplied(r, { kind: "lock", sha: SHA }, at), MS.building);
  p.next((r, at) => R.buildReady(r, at, FREE), MS.ci);
  p.next((r, at) => R.ciResult(r, true, at, MS.ci), MS.qa);
  p.next((r, at) => {
    const criteria = x.plan.criteria.map((criterion) => ({ criterion, met: true, evidence: x.tryIt, proof: "test" as const }));
    const q = R.withReviewSha(R.qaResult(r, "PASS", at, FREE, undefined, undefined, undefined, criteria, [], x.tryIt), SHA);
    return { ...R.withEvidence(q, {
      ci: { green: true, round: 1 }, qa: { verdict: "PASS", criteria }, lockedUnchanged: true, configUnchanged: true, safety: { killSwitchOff: true, security: "notCalled" },
      files: [{ path: `src/pages/${slug}.html`, added: 42, removed: 0 }, { path: "src/menu.html", added: 1, removed: 0 }], risk: "Low",
    } as Parameters<typeof R.withEvidence>[1]), preview: { url: "http://example.invalid/", healthy: true } } as R.RunState;
  }, null);
  p.next((r, at) => R.decideG2(r, OWNER, "approve", "", at, undefined, SHA), MS.applying);
  p.next((r, at) => R.effectApplied(r, { kind: "merge", sha: SHA }, at), null);
  return p.frames;
}
function plan(lang: Lang): Frame[] {
  const x = EXAMPLES[lang], begin = sent(1, x.planTitle, x.idea, "idea"), p = player((at) => R.productDoing(begin(at), "prd", 1));
  p.keep(MS.piece);
  p.next((r, at) => R.productDoing(R.productPiece(r, "prd", at, FREE), "design", 1), MS.piece);
  p.next((r, at) => R.productDoing(R.productPiece(r, "design", at, FREE), "guide", 1), MS.piece);
  p.next((r, at) => R.productReady(R.productPiece(r, "guide", at, FREE), x.product, PLAN_SHA, at), null);
  p.next((r, at) => R.decideG1(r, OWNER, "approve", "", at, PLAN_SHA), MS.applying);
  p.next((r, at) => R.effectApplied(r, { kind: "merge", sha: SHA }, at), null);
  return p.frames;
}
/** A request the training ends on: it was sent, and the AI is at its plan. */
function only(id: number, title: string, text: string): Frame[] {
  const p = player(sent(id, title, text));
  p.keep(null);
  return p.frames;
}

export function recorded(kind: Training, lang: Lang): Recorded {
  const x = EXAMPLES[lang], first = x.product.requests[0]!;
  if (kind === "request") return { plan: null, change: { title: x.title, text: x.request, frames: change(lang) } };
  if (kind === "project") return { plan: { title: x.planTitle, text: x.idea, frames: plan(lang) }, change: { title: first.title, text: first.text, frames: only(2, first.title, first.text) } };
  // The trainings about the project itself send no request.
  if (kind !== "security") return { plan: null, change: { title: x.title, text: x.request, frames: [] } };
  const text = x.fixText + x.findings.slice(0, 2).map((f, n) => `\n- F-${n + 1}: ${f.title}`).join("");
  return { plan: null, change: { title: x.fixTitle, text, frames: only(1, x.fixTitle, text) } };
}
