"use client";
import Link from "next/link";
import { useCallback, useId, useState, type ReactNode } from "react";
import { dialogWords } from "../dialog-words";
import type { PlanField, PlanPhoto } from "@starterkit/shared/aidlc/plan-summary";
import type { ImpactCode } from "@starterkit/shared/aidlc/run";
import type { PlanCheck } from "@starterkit/shared/aidlc/plan-check";
import type { Recommendation } from "@starterkit/shared/aidlc/recommend";
import type { ParkedWay } from "@starterkit/shared/aidlc/run";
import type { G2Said } from "../g2-model";
import { BlockedButton, ChunkBoundary, Disclosure, InfoTip } from "@starterkit/ui/ds";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, InsightIcon, NavHelpIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { LazyShape } from "./lazy-shape";
import { changeReason, REASON_MAX } from "../design-model";
import { StoredSentence } from "./stored-sentence";
import dynamic from "next/dynamic";

// Only a release decision (G3) shows these: they load on demand, in a shape of their height, so the run page stays light.
const DesignNotesList = dynamic(() => import("./design-notes-list"), { ssr: false, loading: () => <LazyShape h={84} /> });
const ReadyBlock = dynamic(() => import("./g3-facts").then((m) => m.ReadyBlock), { ssr: false, loading: () => <LazyShape h={196} /> });
// Shown on some decisions only: the AI recommendation, and a plan's shared files with a request at work (G1).
const RecommendationBox = dynamic(() => import("./recommendation-box").then((m) => m.RecommendationBox), { ssr: false, loading: () => <LazyShape h={112} /> });
const PlanClash = dynamic(() => import("./recommendation-box").then((m) => m.PlanClash), { ssr: false, loading: () => <LazyShape h={124} /> });
// The answer, the note after a choice and a parked run's ways.
const NoteField = dynamic(() => import("./decision-fields").then((m) => m.NoteField), { ssr: false, loading: () => <LazyShape h={84} /> });
const WayPicker = dynamic(() => import("./decision-fields").then((m) => m.WayPicker<Choice>), { ssr: false, loading: () => <LazyShape h={164} /> });
// G2's evidence (try it, what changed, the checks, what was not checked, notes, cost): Approve waits until it shows.
// The first-time tip takes its own place above the evidence and pushes it down: it never covers what is decided on.
// G1's plan, with what it changes outside its part, and the decision's dashed word (Q25): first load of the request page
// stays under its ceiling (design 23 Dec 2026).
const PlanFacts = dynamic(() => import("./g1-facts").then((m) => m.PlanFacts), { ssr: false, loading: () => <LazyShape h={164} /> });
const TermLine = dynamic(() => import("./decision-term").then((m) => m.TermLine), { ssr: false, loading: () => <LazyShape h={20} /> });
const DueLine = dynamic(() => import("./due-line").then((m) => m.DueLine), { ssr: false, loading: () => <LazyShape h={20} /> });
const DecisionTip = dynamic(() => import("./decision-tip"), { ssr: false, loading: () => null });
const G2Facts = dynamic(() => import("./g2-facts").then((m) => m.G2Facts), { ssr: false, loading: () => <LazyShape h={280} /> });
const ReleaseFacts = dynamic(() => import("./g3-facts").then((m) => m.ReleaseFacts), { ssr: false, loading: () => <LazyShape h={132} /> });

export type DecisionVariant = "g1" | "g2" | "g3" | "question" | "parked";
type Choice = "approve" | "change" | "reject" | "rework" | "resume" | "replan" | "close" | "release" | "hold" | "cancel";
/**
 * The choices the decision contract allows per gate (`AidlcDecisionBody`), each with its words (they say the outcome, so
 * they differ per gate); a parked run offers only the ways `parkedWays` gives it, each with its effect.
 */
const CHOICES = {
  g1: [["approve", "choice.g1.approve"], ["change", "choice.g1.change"], ["reject", "choice.g1.reject"]],
  g2: [["approve", "choice.g2.approve"], ["rework", "choice.g2.rework"], ["reject", "choice.g2.reject"]],
  g3: [["release", "choice.g3.release"], ["hold", "choice.g3.hold"], ["cancel", "choice.g3.cancel"]],
  parked: [["replan", "choice.parked.replan"], ["resume", "choice.parked.resume"], ["close", "choice.parked.close"]],
} as const satisfies Record<Exclude<DecisionVariant, "question">, readonly (readonly [Choice, string])[]>;
const WAYS = { resume: "way.resume", replan: "way.replan" } as const;
/** A choice that asks for a note before it is sent (Alvien, 2026-12-17: a note only when the person disagrees). */
const NEEDS_NOTE: readonly Choice[] = ["change", "rework", "reject", "cancel"];
/** A choice that is sent only with its note (the contract refuses it without one). */
const NOTE_REQUIRED: readonly Choice[] = ["reject", "cancel"];
const GATES: readonly DecisionVariant[] = ["g1", "g2", "g3"];
/** The request's words, cut at two lines with Show more when they run longer (Q48, mockup teks-ringkas.html). */
function Clamped({ children }: { children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  return (
    <div className="grid justify-items-start gap-0.5">
      <p data-slot="decision-request" ref={(el) => { if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1); }}
        className={open ? "m-0 text-body-sm text-fg-3" : "m-0 line-clamp-2 text-body-sm text-fg-3"}>{children}</p>
      {long && <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="rounded-xs text-body-sm font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-solid">{t(open ? "ui.run.showLess" : "ui.run.showMore")}</button>}
    </div>
  );
}

/** The decisions named by a word from Help (Q25); every one but G3 also has a first-time tip (Q24). */
const TERM: Partial<Record<DecisionVariant, "g1" | "g2" | "parked">> = { g1: "g1", g2: "g2", parked: "parked" };

/**
 * G3's "Ready to release" block (kontrak G3 section 8), from the readiness check and the test server's health check the
 * run logged: whether the deploy settings were read, how many deploy keys are set, and the test server's answer with the
 * address to open it.
 */
export type DecisionReady = { settings: boolean; keys: { set: number; total: number }; server: { ok: boolean; status: number | null; ms: number; checks: number; url: string } | null };
/**
 * What the G3 card tells besides "Ready to release" (PRD 8.6 "Tampilan G3"): what users will get, who gave the final
 * approval, and the version put back if the release fails (null: the project's first release; absent: not known).
 */
export type DecisionRelease = {
  title: string; users: string; approval: { name: string | null; ago: string; reason: string | null } | null; before?: { run: number; sha: string | null } | null;
};

/** A G2 check as the card counts it ("N of 5 checks passed"); `ok` null: it did not run, never counted as passed. */
export type DecisionCheck = { label: string; ok: boolean | null };

export type DecisionCardProps = {
  variant: DecisionVariant;
  /** The viewer's job name for the eyebrow ("Your decision · as Product Owner"). */
  role?: string;
  /** The request, in the meta line under the title. */
  request: ReactNode;
  /** When it comes due and when the request is then paused (`decisionDue`); null or absent: no deadline, no line. */
  due?: { at: number; pauses: number | null } | null;
  /** A question's own words (its title). */
  summary?: ReactNode;
  /** G1: the plan itself, from the structured Goal Baseline. */
  /** The plan in short form (pesanan C1); absent at G1: the card says the plan is not available in short form. */
  plan?: { build: string; criteria: readonly string[]; notIncluded: readonly string[]; fields?: readonly PlanField[]; photos?: readonly PlanPhoto[] };
  /**
   * G1 of a new app: its design is approved with the plan. `view`: the design itself; `ready`: its pictures can be seen, so
   * it can be approved; `notes`: what this person wrote on them, sent only with "Ask for changes".
   */
  design?: { view: ReactNode; ready: boolean; notes: readonly { key: string; name: string; text: string }[]; onRemove: (key: string) => void };
  /** G1: other active runs that plan or changed a file this plan names (the early clash warning); nothing is blocked. */
  clashes?: readonly { run: number; files: readonly string[] }[];
  /** G1: parts this plan also changes where a request is at work (Q53): approved, this run starts after it. */
  alsoChanges?: readonly { part: string; run: number }[];
  /** G1: the parts and lone files outside the request's part this plan changes (`run.alsoAreas`), whether or not another request works there. */
  outside?: readonly string[];
  /** G1: other parts the plan names while no task changes them (`run.namedAreas`): this request will not change them. */
  named?: readonly string[];
  /** G2: what changed, before and after when the evidence has them, else a sentence. */
  change?: { before?: string; after?: string; text?: ReactNode };
  /** G2: the checks, counted in one line. */
  checks?: readonly DecisionCheck[];
  /** G2: the checks as one line of words (PRD 1.10), each from the logged evidence. */
  said?: readonly G2Said[];
  /** G2: QA's one sentence on what to try (PRD 1.10), shown as its words; absent or null: no row. */
  whatToTry?: string | null;
  /** G2: the Security Engineer's Low findings, titles only (PRD §4: "Low becomes a note on the final approval card"). */
  notes?: readonly string[];
  /** What QA did not check (PRD 12.4): always a row on the final approval; null: QA did not tell. */
  notChecked?: readonly string[] | null;
  /** G2: the full evidence, folded under "See the details". */
  details?: ReactNode;
  /** Room left (PRD 0.95, Q18): the small line of what is left of the retry limits, under the header. */
  room?: ReactNode;
  /** G2: the run's own test server (kontrak-agent-0.79 section 5): its health address and whether it answered. */
  preview?: { url: string; healthy: boolean; account?: string };
  /** G2: what the run has cost (no cap, PRD 1.27). */
  cost?: { usd: number };
  /** G3: the "Ready to release" block. */
  ready?: DecisionReady;
  /** G3: what is released, who approved it and what a failed release puts back. */
  release?: DecisionRelease;
  /** Parked: what happened, in one sentence, and its cause as the failure card words it. */
  happened?: string;
  cause?: string;
  /** `recommend()`'s answer (decision 24); null or absent: no box at all. */
  recommendation?: Recommendation | null;
  /** On a stopped run: what the stop means for the app (`impactCode`); before the merge when not given. */
  impact?: ImpactCode;
  /** On the plan approval: the plan check's own reasons and what a person should still check. */
  planCheck?: Pick<PlanCheck, "reasons" | "check"> | null;
  /** The Goal Baseline version (G1) or the commit (G2, G3) the decision is bound to. */
  bound?: string;
  /** A question's options, each one press. */
  options?: readonly string[];
  /** The option the agent suggests and why (pesanan C2): shown first, as the main button; a person still presses it. */
  suggested?: { option: string; why: string };
  /** Parked with the final approval's merge still pending (it could not be applied): going on adds that work. */
  pendingMerge?: boolean;
  /** Parked because a person stopped it (`stopRun`): going on is no new try, the same step starts again. */
  goesOn?: boolean;
  /** The ways on from a parked run (`parkedWays`, the decision's own rule); try again and close when not given. */
  ways?: readonly ParkedWay[];
  /** Why this viewer may not decide (every choice is then a BlockedButton with it); null when they may. */
  blocked?: string | null;
  /**
   * PRD 4.3 (1.18): the viewer sent this request and may not approve their own (Can approve own requests is off). The card
   * shows what is decided, read-only, with "A Product Owner decides this request." instead of its choices. G1, G2, G3 only.
   */
  readOnly?: boolean;
  /** Why one choice alone is refused while the others stay open (G3's Release under the kill switch). */
  choiceBlocked?: Partial<Record<string, string | null>>;
  /** The choice being sent: it shows pending, and no press sends anything meanwhile. */
  pending?: string | null;
  /** The last send's failure, kept in the card. */
  error?: string | null;
  /** Q22: G2's send-backs so far and the limit (the rework counter), said under "Send back". */
  sendBacks?: { used: number; max: number };
  /** Q21: the next decision waiting for the viewer (another run), for someone deciding one after another; none: no link. */
  next?: { href: string; title: string } | null;
  onDecide: (d: { choice: string; reason: string; followed: boolean }) => void;
};


/**
 * The Decision card (PRD §12.4 "Susunan kartu yang disederhanakan", decision 24): a plain eyebrow with the viewer's job,
 * one question as the title, the request under it; then what is judged in a tray (G1 the plan, G2 what changed with the
 * checks counted and the cost, parked what happened and the ways on as options); then the AI recommendation, where stage
 * 1 has one; then the buttons. The recommended choice is the one solid primary (with none, no choice is; at G3 it is Put it live, PRD 8.6); a parked run's
 * recommended way is picked already. A note is asked only after a choice that disagrees (change, send back, reject) and
 * is needed to reject. The gate's name and its version or commit fold under "Technical details". Presentational: it
 * holds the typed note and the picked way, and sends through `onDecide` with whether the choice followed the AI.
 */
export function DecisionCard(p: DecisionCardProps) {
  const { room, variant, role, due, request, summary, plan, alsoChanges = [], outside = [], named = [], clashes: shared = [], change, preview, checks, said, whatToTry, notes, notChecked, details, cost, ready, release, happened, cause, pendingMerge = false, goesOn = false, recommendation = null, planCheck = null, impact = "notMerged", bound, options, suggested, ways = ["resume", "close"], readOnly: readOnlyProp = false, blocked = null, choiceBlocked = {}, pending = null, error = null, next = null, sendBacks, design, onDecide } = p;
  const term = TERM[variant];
  // A request this one will wait for needs no warning about shared files: the two never work at once.
  const clashes = shared.filter((c) => !alsoChanges.some((a) => a.run === c.run));
  const t = useT();
  const id = useId();
  const [text, setText] = useState("");
  const recommended = recommendation?.choice ?? null;
  const offered = variant === "parked" && recommended !== null && (ways as readonly string[]).includes(recommended);
  const [way, setWay] = useState<Choice | "">(offered ? recommended : "");
  const [picked, setPicked] = useState<Choice | null>(null);
  const [closing, setClosing] = useState(false);
  const evidence = variant === "g2" && !!(change || checks || cost || preview);
  const [shown, setShown] = useState(false);
  const markShown = useCallback(() => setShown(true), []);
  // Nobody approves what they could not see: Approve waits for the evidence, also when its part failed to load.
  const unseen = evidence && !shown ? t("ui.run.g2.evidenceFirst") : null;
  const busy = pending != null;
  const readOnly = readOnlyProp && GATES.includes(variant);
  // A parked run this viewer may not decide (liveOff: an Admin): who decides comes first, and no way is offered to pick.
  const stuck = variant === "parked" && !!blocked;
  const send = (choice: string, reason = text.trim()) => { if (!busy && !blocked && !choiceBlocked[choice] && !(choice === "approve" && unseen)) onDecide({ choice, reason, followed: choice === recommended }); };
  // A pending merge goes on by adding the approved work; it is no new try for an agent.
  const choices = variant === "question" ? [] : CHOICES[variant].filter(([c]) => variant !== "parked" || (ways as readonly string[]).includes(c))
    .map(([c, l]) => design && c === "approve" ? [c, "choice.g1.approveDesign"] as const : (c === "resume" && (pendingMerge || goesOn) ? [c, pendingMerge ? "choice.parked.addToApp" : "choice.parked.goOn"] as const : [c, l] as const));
  const wayText = (c: Choice) => t(pendingMerge && c === "resume" ? "way.addToApp" : goesOn && c === "resume" ? "way.goOn" : impact !== "notMerged" && c === "resume" ? "way.deployAgain" : c === "close" ? `way.close.${impact}` : WAYS[c as keyof typeof WAYS]);
  const label = (c: Choice | null) => { const hit = choices.find(([x]) => x === c); return hit ? t(hit[1]) : null; };
  // What goes out with "Ask for changes": the notes on the design and whatever else was written.
  const notesOut = design?.notes ?? [], changeText = changeReason(notesOut, text), over = design ? changeText.length - REASON_MAX : 0;
  const reasonFor = (c: Choice | "answer") => blocked ?? (c === "change" && over > 0 ? t("decision.tooLong", { n: over }) : null) ?? ((c === "reject" || c === "cancel") && !text.trim() ? t("decision.needReason") : c === "answer" && !text.trim() ? t("decision.needAnswer") : null);

  // Q22: what each choice leads to, in one line; send back says the send-backs left (the rework counter, PRD 12.4).
  const consequence = (c: Choice): string => {
    if (design && c !== "reject") {
      const n = notesOut.length, counted = t(n === 1 ? "design.notesOne" : "design.notesN", { n });
      if (c === "approve") return !design.ready ? t("decision.needDesign") : n ? t("then.g1.unsent", { notes: counted }) : t("then.g1.approveDesign");
      return `${n ? `${counted}. ` : ""}${t("then.g1.changeDesign")}`;
    }
    if (c !== "rework") return t(`then.${variant}.${c}` as "then.g1.approve");
    if (!sendBacks) return t("then.g2.rework");
    const left = Math.max(0, sendBacks.max - sendBacks.used);
    return left > 0 ? `${t("then.g2.rework")} ${t("then.sendBacksLeft", { left, max: sendBacks.max })}` : t("then.g2.reworkNone");
  };
  const passed = checks?.filter((c) => c.ok === true).length ?? 0;
  const reasons = recommendation?.choice == null ? []
    : recommendation.because === "planChecked" ? planCheck?.reasons ?? []
    : variant === "g2" ? (checks ?? []).filter((c) => c.ok === true).slice(0, 3).map((c) => t("rec.passed", { check: c.label }))
      : [t(`rec.why.${recommendation.because as "replanFresh"}`)];
  const still = recommendation?.choice == null ? [] : recommendation.because === "planChecked" ? [...(planCheck?.check ?? []), t("rec.still.g1")] : [t(variant === "g2" ? "rec.still.g2" : "rec.still.parked")];

  return (
    <section data-slot="decision-card" data-variant={variant} aria-labelledby={`${id}-title`} className="grid content-start gap-4 rounded-lg border border-line bg-card p-5 shadow-xs">
      {/* U7: a question from an agent carries the KPI cards' 36 px icon box. */}
      <div className={variant === "question" ? "flex items-start gap-3.5" : "contents"}>
      {variant === "question" && <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-md bg-tray text-fg-2"><Icon icon={NavHelpIcon} size={20} /></span>}
      <header className="grid min-w-0 flex-1 gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="m-0 text-caption text-fg-3">{variant === "question" ? t("decision.eyebrowQuestion") : readOnly || !role ? t("decision.eyebrowReadOnly") : t("decision.eyebrow", { role })}</p>
          {next && (
            <Link href={next.href} aria-label={t("decision.nextLabel", { title: next.title })}
              className="inline-flex shrink-0 items-center gap-1 rounded-xs text-body-sm font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-solid">
              {t("decision.next")}<Icon icon={ArrowRightIcon} className="size-4" />
            </Link>
          )}
        </div>
        <h3 id={`${id}-title`} className="text-title-sm text-fg">{variant === "question" ? summary : variant === "g3" ? (release ? t("decision.ask.g3", { title: release.title }) : t("decision.ask.g3Plain")) : t(design ? "decision.ask.g1Design" : variant === "g2" && preview?.healthy ? "decision.ask.g2Try" : `decision.ask.${variant}`)}</h3>
        {variant === "g3" ? <p className="m-0 text-body-sm text-fg-3">{t("g3.nothingYet")}</p> : <Clamped>{request}</Clamped>}
        {/* Q25: the decision's name from Help's words, dashed, its meaning a press away. */}
        {term && !readOnly && <ChunkBoundary><TermLine term={term} /></ChunkBoundary>}
        {due && <ChunkBoundary><DueLine due={due} /></ChunkBoundary>}
      </header>
      </div>
      {/* Q24: once per person per kind of decision (this browser), under the title and above the evidence; it speaks to who decides. */}
      {variant !== "g3" && !readOnly && !blocked && <ChunkBoundary><DecisionTip tip={variant} /></ChunkBoundary>}
      {stuck && <p data-slot="decision-blocked" className="m-0 rounded-lg bg-tray px-4 py-3 text-body-sm font-medium text-fg">{blocked}</p>}
      {!((variant === "g1" || variant === "g2") && !readOnly) && room}

      {variant === "g1" && <ChunkBoundary><PlanFacts plan={plan} outside={outside} named={named} alsoChanges={alsoChanges} /></ChunkBoundary>}
      {variant === "g1" && clashes.length > 0 && <ChunkBoundary><PlanClash clashes={clashes} /></ChunkBoundary>}

      {design?.view}

      {/* G2's evidence loads on demand (bundle budget, design 23 Dec 2026); Approve waits until it shows. */}
      {evidence && <ChunkBoundary><G2Facts preview={preview} whatToTry={whatToTry} change={change} checks={checks} passed={passed} said={said} details={details}
        notChecked={notChecked} notes={notes} cost={cost} onShown={markShown} /></ChunkBoundary>}

      {variant === "g3" && ready && <ChunkBoundary><ReadyBlock ready={ready} /></ChunkBoundary>}
      {variant === "g3" && release && <ChunkBoundary><ReleaseFacts release={release} /></ChunkBoundary>}

      {variant === "parked" && (
        // Less text (Q48, mockup teks-ringkas.html): what happened, its cause and where things stand, in one paragraph.
        <p data-slot="parked-facts" className="m-0 rounded-lg bg-tray p-4 text-body text-fg">
          {pendingMerge ? `${t("parked.mergePending")} ` : happened && `${happened} `}
          {cause && !pendingMerge && <><StoredSentence text={cause} />{" "}</>}
          {t(`parked.now.${impact}`)}
        </p>
      )}

      {recommendation && <ChunkBoundary><RecommendationBox rec={recommendation} choiceLabel={label(recommended)} reasons={reasons} still={still} /></ChunkBoundary>}

      {variant === "parked" && !stuck && (
        <ChunkBoundary><WayPicker name={`${id}-way`} legend={t("decision.ask.parked")} value={way} onChange={setWay}
          options={choices.map(([c, l]) => ({ value: c, label: t(l), description: c === way ? wayText(c) : undefined }))} /></ChunkBoundary>
      )}

      {variant === "question" && suggested && options?.includes(suggested.option) && (
        <p data-slot="suggested" className="m-0 flex items-start gap-2 rounded-lg bg-tray px-4 py-3 text-body-sm text-fg-2">
          <Icon icon={InsightIcon} size={16} className="mt-0.5 shrink-0 text-fg-3" />
          <span><span className="font-medium text-fg">{t("q.suggests", { option: suggested.option.replace(/[.]+$/, "") })}</span> {suggested.why}</span>
        </p>
      )}
      {variant === "question" && options && options.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {[...options].sort((a, b) => Number(b === suggested?.option) - Number(a === suggested?.option)).map((o) => (
            <BlockedButton key={o} variant={o === suggested?.option ? "default" : "secondary"} reason={blocked} pending={busy ? pending === o : undefined}
              onClick={() => { if (!busy && !blocked && !choiceBlocked.answer) onDecide({ choice: "answer", reason: o, followed: o === suggested?.option }); }}>
              {o === suggested?.option ? `${o} · ${t("q.tag")}` : o}
            </BlockedButton>
          ))}
        </div>
      )}
      {variant === "question" && (
        <ChunkBoundary><NoteField id={`${id}-text`} label={t("decision.answer")} value={text} onChange={setText} placeholder={t("placeholder.question")} /></ChunkBoundary>
      )}

      {readOnly && <p data-slot="decision-readonly" className="m-0 text-body-sm text-fg-2">{t("decision.poDecides")}</p>}
      {!readOnly && !stuck && blocked && <p data-slot="decision-blocked" className="m-0 text-body-sm text-fg-2">{blocked}</p>}
      {error && <p role="alert" className="m-0 text-body-sm text-down-ink">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {variant === "question" && <BlockedButton variant={suggested && options?.includes(suggested.option) ? "secondary" : undefined} reason={reasonFor("answer")} pending={busy ? pending === "answer" : undefined} onClick={() => send("answer")}>{t("choice.answer")}</BlockedButton>}
        {variant === "parked" && !stuck && (
          <BlockedButton reason={blocked ?? (way ? null : t("parked.needPick"))} pending={busy ? pending === way : undefined} onClick={() => (way === "close" ? setClosing(true) : way && send(way, ""))}>{t("parked.go")}</BlockedButton>
        )}
        {/* Closing ends the run for good (AGENTS §7: a destructive action confirms with its impact). */}
        {closing && (
          <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) setClosing(false); }} auditFields={false} reasons={[]} destructive
            title={t("parked.closeTitle")} description={t("parked.closeBody")} impact={[t(`parked.closeImpact.${impact}`)]} actionLabel={t("choice.parked.close")}
            onConfirm={async () => { setClosing(false); send("close", ""); }} />
        )}
        {variant === "g3" && !readOnly && choices.map(([c, l]) => (
          <BlockedButton key={c} variant={NOTE_REQUIRED.includes(c) ? "caution" : c === recommended || c === "release" ? "default" : "secondary"} aria-pressed={NEEDS_NOTE.includes(c) ? picked === c : undefined}
            data-help={c === "approve" ? "decide-approve" : c === "reject" ? "decide-reject" : c === "change" || c === "rework" ? "decide-changes" : undefined}
            reason={blocked ?? choiceBlocked[c] ?? null} pending={busy ? pending === c : undefined}
            onClick={() => (NEEDS_NOTE.includes(c) ? setPicked(picked === c ? null : c) : send(c, ""))}>{t(l)}</BlockedButton>
        ))}
      </div>
      {/* Q22 (PRD 12.4, mockup run-rapi): equal columns, each button with one line under it saying what it leads to. */}
      {/* run-rapi: the card's foot, Room left on the left and the choices on the right, each 200 px, also when they do not fit beside it. */}
      {(variant === "g1" || variant === "g2") && !readOnly && (
        <div data-slot="decision-foot" className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">{room}</div>
        <div className="ml-auto flex gap-3">
          {choices.map(([c, l]) => (
            <div key={c} className="grid w-50 content-start justify-items-stretch gap-1.5">
              <BlockedButton variant={c === "reject" ? "caution" : c === recommended ? "default" : "secondary"} aria-pressed={NEEDS_NOTE.includes(c) ? picked === c : undefined}
                data-help={c === "approve" ? "decide-approve" : c === "reject" ? "decide-reject" : c === "change" || c === "rework" ? "decide-changes" : undefined}
                aria-describedby={`${id}-then-${c}`} className="w-full" wrapClassName="w-full"
                reason={blocked ?? choiceBlocked[c] ?? (c !== "approve" ? null : design && !design.ready ? t("decision.needDesign") : unseen)} pending={busy ? pending === c : undefined}
                onClick={() => (NEEDS_NOTE.includes(c) ? setPicked(picked === c ? null : c) : send(c, ""))}>{t(l)}</BlockedButton>
              <p id={`${id}-then-${c}`} data-consequence="" className="m-0 text-center text-caption text-fg-3">{consequence(c)}</p>
            </div>
          ))}
        </div>
        </div>
      )}

      {variant === "g3" && !readOnly && <p className="m-0 text-caption text-fg-3">{t("g3.holdNote")}</p>}

      {picked && !readOnly && GATES.includes(variant) && (
        <div className="grid gap-3">
          {picked === "cancel" && <p data-slot="g3-cancel-effect" className="m-0 text-body-sm text-degraded-ink">{t("g3.cancelEffect")}</p>}
          {picked === "change" && design && notesOut.length > 0 && <ChunkBoundary><DesignNotesList notes={notesOut} onRemove={design.onRemove} /></ChunkBoundary>}
          <ChunkBoundary><NoteField key={picked} id={`${id}-text`} label={t("decision.reason")} note={t(NOTE_REQUIRED.includes(picked) ? "decision.noteNeeded" : "decision.note")}
            value={text} onChange={setText} placeholder={t(picked === "change" && design ? "placeholder.g1Design" : `placeholder.${variant as "g1"}`)} focus /></ChunkBoundary>
          <div>
            <BlockedButton variant={NOTE_REQUIRED.includes(picked) ? "caution" : "secondary"} reason={reasonFor(picked)} pending={busy ? pending === picked : undefined} onClick={() => send(picked, picked === "change" ? changeText : undefined)}>
              {t("decision.send", { choice: label(picked) ?? "" })}
            </BlockedButton>
          </div>
        </div>
      )}

      {bound && GATES.includes(variant) && (
        <Disclosure summary={<span className="text-body-sm text-fg-2">{t("decision.details")}</span>}>
          <p className="px-3 pb-2 font-mono text-caption text-fg-3">{t(`decision.bound.${variant as "g1"}`, { v: bound.slice(0, 12) })}</p>
        </Disclosure>
      )}
      {/* Less text (PRD 0.57): how a decision is recorded is one press away; the parked card's line went (its choice
          shows as picked). */}
      {GATES.includes(variant) && (
        <p className="m-0 flex items-center justify-end gap-1 border-t border-line pt-2 text-caption text-fg-3">{t("decision.recordedTitle")}<InfoTip label={t("decision.recordedTitle")}>{variant === "g2" && `${t("g2.after")} `}{t("decision.footer")}</InfoTip></p>
      )}
    </section>
  );
}
