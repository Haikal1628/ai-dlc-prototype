"use client";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { dialogWords } from "../dialog-words";
import type { PlanField } from "@starterkit/shared/aidlc/plan-summary";
import type { ImpactCode } from "@starterkit/shared/aidlc/run";
import type { PlanCheck } from "@starterkit/shared/aidlc/plan-check";
import type { Recommendation } from "@starterkit/shared/aidlc/recommend";
import type { ParkedWay } from "@starterkit/shared/aidlc/run";
import type { G2Said } from "../g2-model";
import { BlockedButton, ChunkBoundary, Disclosure, InfoTip, Progress } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { ArrowRightIcon, CheckIcon, ExternalLinkIcon, InsightIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import { usdText as usd } from "../run-page";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { MetaItem } from "./meta";
import { Row } from "./decision-row";
import { LazyShape } from "./lazy-shape";
import dynamic from "next/dynamic";

// Only a release decision (G3) shows these: they load on demand, in a shape of their height, so the run page stays light.
const ReadyBlock = dynamic(() => import("./g3-facts").then((m) => m.ReadyBlock), { ssr: false, loading: () => <LazyShape h={196} /> });
// Shown on some decisions only: the AI recommendation, and a plan's shared files with a request at work (G1).
const RecommendationBox = dynamic(() => import("./recommendation-box").then((m) => m.RecommendationBox), { ssr: false, loading: () => <LazyShape h={112} /> });
const PlanClash = dynamic(() => import("./recommendation-box").then((m) => m.PlanClash), { ssr: false, loading: () => <LazyShape h={124} /> });
// The answer, the note after a choice and a parked run's ways.
const NoteField = dynamic(() => import("./decision-fields").then((m) => m.NoteField), { ssr: false, loading: () => <LazyShape h={84} /> });
const WayPicker = dynamic(() => import("./decision-fields").then((m) => m.WayPicker<Choice>), { ssr: false, loading: () => <LazyShape h={164} /> });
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
  /** A question's own words (its title). */
  summary?: ReactNode;
  /** G1: the plan itself, from the structured Goal Baseline. */
  /** The plan in short form (pesanan C1); absent at G1: the card says the plan is not available in short form. */
  plan?: { build: string; criteria: readonly string[]; notIncluded: readonly string[]; fields?: readonly PlanField[] };
  /** G1: other active runs that plan or changed a file this plan names (the early clash warning); nothing is blocked. */
  clashes?: readonly { run: number; files: readonly string[] }[];
  /** G1: parts this plan also changes where a request is at work (Q53): approved, this run starts after it. */
  alsoChanges?: readonly { part: string; run: number }[];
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
  /** Parked: what happened, in one sentence. */
  happened?: string;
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


/** One labelled row of what is judged: the label left, its content right. */
/**
 * Try it: the change's own test server, opened in a new tab at its origin. One that failed its health check is not kept
 * running for the requester, so it says so and offers no address (the requester decides from the checks).
 */
function TryIt({ preview }: { preview: { url: string; healthy: boolean; account?: string } }) {
  const t = useT();
  const origin = new URL(preview.url).origin + "/";
  return (
    <div data-slot="g2-try">
      <Row label={t("g2.try")}>
        <span className="grid gap-1">
          <span className="inline-flex items-start gap-2">
            <Icon icon={preview.healthy ? CheckIcon : WarningIcon} size={16} className={cn("mt-0.5 shrink-0", preview.healthy ? "text-healthy-ink" : "text-degraded-ink")} />
            <span>{t(preview.healthy ? "g2.tryHealthy" : "g2.tryUnhealthy")}{preview.healthy && preview.account && <span data-slot="g2-account" className="block text-body-sm text-fg-3">{t("g2.signInAs", { account: preview.account })}</span>}</span>
          </span>
          {preview.healthy && (
            <span className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-body-sm text-fg">{origin.replace(/\/$/, "")}</span>
              <a href={origin} target="_blank" rel="noopener noreferrer" title={t("g2.tryOpens", { url: origin })}
                className="inline-flex w-fit items-center gap-1.5 rounded-xs font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">
                {t("g2.tryOpen")}<Icon icon={ExternalLinkIcon} size={14} />
              </a>
            </span>
          )}
        </span>
      </Row>
    </div>
  );
}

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
  const { room, variant, role, request, summary, plan, alsoChanges = [], clashes: shared = [], change, preview, checks, said, whatToTry, notes, notChecked, details, cost, ready, release, happened, pendingMerge = false, recommendation = null, planCheck = null, impact = "notMerged", bound, options, suggested, ways = ["resume", "close"], readOnly: readOnlyProp = false, blocked = null, choiceBlocked = {}, pending = null, error = null, next = null, sendBacks, onDecide } = p;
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
  const busy = pending != null;
  const readOnly = readOnlyProp && GATES.includes(variant);
  const send = (choice: string, reason = text.trim()) => { if (!busy && !blocked && !choiceBlocked[choice]) onDecide({ choice, reason, followed: choice === recommended }); };
  // A pending merge goes on by adding the approved work; it is no new try for an agent.
  const choices = variant === "question" ? [] : CHOICES[variant].filter(([c]) => variant !== "parked" || (ways as readonly string[]).includes(c))
    .map(([c, l]) => (pendingMerge && c === "resume" ? [c, "choice.parked.addToApp"] as const : [c, l] as const));
  const wayText = (c: Choice) => t(pendingMerge && c === "resume" ? "way.addToApp" : impact !== "notMerged" && c === "resume" ? "way.deployAgain" : c === "close" ? `way.close.${impact}` : WAYS[c as keyof typeof WAYS]);
  const label = (c: Choice | null) => { const hit = choices.find(([x]) => x === c); return hit ? t(hit[1]) : null; };
  const reasonFor = (c: Choice | "answer") => blocked ?? ((c === "reject" || c === "cancel") && !text.trim() ? t("decision.needReason") : c === "answer" && !text.trim() ? t("decision.needAnswer") : null);

  // Q22: what each choice leads to, in one line; send back says the send-backs left (the rework counter, PRD 12.4).
  const consequence = (c: Choice): string => {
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
      <header className="grid gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="m-0 text-caption text-fg-3">{variant === "question" ? t("decision.eyebrowQuestion") : readOnly || !role ? t("decision.eyebrowReadOnly") : t("decision.eyebrow", { role })}</p>
          {next && (
            <Link href={next.href} aria-label={t("decision.nextLabel", { title: next.title })}
              className="inline-flex shrink-0 items-center gap-1 rounded-xs text-body-sm font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-solid">
              {t("decision.next")}<Icon icon={ArrowRightIcon} className="size-4" />
            </Link>
          )}
        </div>
        <h3 id={`${id}-title`} className="text-title-sm text-fg">{variant === "question" ? summary : variant === "g3" ? (release ? t("decision.ask.g3", { title: release.title }) : t("decision.ask.g3Plain")) : t(variant === "g2" && preview?.healthy ? "decision.ask.g2Try" : `decision.ask.${variant}`)}</h3>
        <p className="m-0 text-body-sm text-fg-3">{variant === "g3" ? t("g3.nothingYet") : request}</p>
      </header>
      {room}

      {variant === "g1" && plan && (
        <dl className="m-0 grid gap-3 rounded-lg bg-tray p-4">
          <Row label={t("plan.build")}>{plan.build}</Row>
          <Row label={t("plan.done")}>
            <ol className="m-0 grid list-none gap-1.5 p-0">
              {plan.criteria.map((c, i) => (
                <li key={`${i}-${c}`} className="flex items-start gap-2"><span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-card text-caption tabular text-fg-3">{i + 1}</span>{c}</li>
              ))}
            </ol>
          </Row>
          <Row label={t("plan.out")}>{plan.notIncluded.length ? plan.notIncluded.join(", ") : t("plan.outNone")}</Row>
          {plan.fields && plan.fields.length > 0 && <Row label={t("plan.fields")}>{plan.fields.map((f) => t(`plan.field.${f}`)).join(", ")}</Row>}
        </dl>
      )}
      {variant === "g1" && !plan && (
        <p data-slot="plan-none" className="m-0 rounded-lg bg-tray px-4 py-3 text-body-sm text-fg-3">{t("plan.none")}</p>
      )}

      {variant === "g1" && alsoChanges.map((a) => (
        <p key={a.part} data-slot="also-changes" className="m-0 rounded-lg border border-line bg-tray p-3.5 text-body-sm text-fg">{t("plan.also", a)}</p>
      ))}
      {variant === "g1" && clashes.length > 0 && <ChunkBoundary><PlanClash clashes={clashes} /></ChunkBoundary>}

      {variant === "g2" && (change || checks || cost || preview) && (
        <dl className="m-0 grid gap-3 rounded-lg bg-tray p-4">
          {/* Try it first (PRD 1.10, mockup paralel.html frame 5): the change itself is the thing judged. */}
          {preview && <TryIt preview={preview} />}
          {whatToTry && (
            <Row label={t("g2.whatToTry")}>
              <span data-slot="g2-what-to-try" className="grid gap-0.5"><span>{whatToTry}</span><span className="text-caption text-fg-3">{t("g2.whatToTryBy")}</span></span>
            </Row>
          )}
          {change && (
            <Row label={t("g2.changed")}>
              {change.before != null && change.after != null
                ? <span className="flex flex-wrap items-center gap-2 font-mono text-body-sm"><span className="rounded-sm border border-line bg-card px-2 py-0.5">{change.before}</span><span role="img" aria-label={t("g2.becomes")}>→</span><span className="rounded-sm border border-line bg-card px-2 py-0.5">{change.after}</span></span>
                : change.text}
            </Row>
          )}
          {checks && checks.length > 0 && (
            <Row label={t("g2.checks")}>
              <span className="grid gap-2">
                {/* Less text (PRD 0.57): a check icon and "12/12" beside the bar; the sentence for screen readers. */}
                <MetaItem icon={CheckIcon} label={t("g2.passed", { n: passed, total: checks.length })} className="font-medium text-fg" iconClassName={passed === checks.length ? "text-healthy-ink" : undefined}>{`${passed}/${checks.length}`}</MetaItem>
                <Progress label={t("g2.checks")} hideLabel value={passed} max={checks.length} valueText={t("g2.passed", { n: passed, total: checks.length })} failed={passed < checks.length} />
                {said && said.length > 0 && <span data-slot="g2-said" className="text-body-sm text-fg-2">{said.map((s) => t(`g2.said.${s}`)).join(" · ")}</span>}
                {details && <Disclosure summary={<span className="text-body-sm text-primary">{t("g2.details")}</span>}><div className="pt-2">{details}</div></Disclosure>}
              </span>
            </Row>
          )}
          {notChecked !== undefined && (
            <Row label={t("g2.notChecked")}>
              {notChecked?.length
                ? <ul data-slot="g2-not-checked" className="m-0 grid list-none gap-1 p-0">{notChecked.map((n, i) => (
                  <li key={i} className="flex items-start gap-2 text-body-sm text-fg-2"><span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-degraded-mark" />{n}</li>
                ))}</ul>
                : <span data-slot="g2-not-checked" className="text-body-sm text-fg-2">{t(notChecked ? "g2.notChecked.none" : "g2.notChecked.untold")}</span>}
            </Row>
          )}
          {notes && notes.length > 0 && (
            <Row label={t("g2.notes")}>
              <ul className="m-0 grid list-none gap-1 p-0">
                {notes.map((n, i) => (
                  <li key={i} data-slot="g2-note" className="flex items-start gap-2 text-body-sm text-fg-2">
                    <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-stopped-mark" />{n}
                  </li>
                ))}
              </ul>
            </Row>
          )}
          {cost && (
            <Row label={t("g2.cost")}>{usd(cost.usd)}</Row>
          )}
        </dl>
      )}

      {variant === "g3" && ready && <ChunkBoundary><ReadyBlock ready={ready} /></ChunkBoundary>}
      {variant === "g3" && release && <ChunkBoundary><ReleaseFacts release={release} /></ChunkBoundary>}

      {variant === "parked" && (
        <dl className="m-0 grid gap-3 rounded-lg bg-tray p-4">
          {(pendingMerge || happened) && <Row label={t("parked.happened")}>{pendingMerge ? t("parked.mergePending") : happened}</Row>}
          <Row label={t("parked.now")}>{t(`parked.now.${impact}`)}</Row>
        </dl>
      )}

      {recommendation && <ChunkBoundary><RecommendationBox rec={recommendation} choiceLabel={label(recommended)} reasons={reasons} still={still} /></ChunkBoundary>}

      {variant === "parked" && (
        <ChunkBoundary><WayPicker name={`${id}-way`} legend={t("decision.ask.parked")} value={way} onChange={setWay}
          options={choices.map(([c, l]) => ({ value: c, label: c === recommended ? `${t(l)} · ${t("rec.tag")}` : t(l), description: wayText(c) }))} /></ChunkBoundary>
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
      {!readOnly && blocked && <p data-slot="decision-blocked" className="m-0 text-body-sm text-fg-2">{blocked}</p>}
      {error && <p role="alert" className="m-0 text-body-sm text-down-ink">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {variant === "question" && <BlockedButton variant={suggested && options?.includes(suggested.option) ? "secondary" : undefined} reason={reasonFor("answer")} pending={busy ? pending === "answer" : undefined} onClick={() => send("answer")}>{t("choice.answer")}</BlockedButton>}
        {variant === "parked" && (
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
      {(variant === "g1" || variant === "g2") && !readOnly && (
        <div className="grid auto-cols-fr grid-flow-col gap-3">
          {choices.map(([c, l]) => (
            <div key={c} className="grid content-start justify-items-stretch gap-1.5">
              <BlockedButton variant={c === "reject" ? "caution" : c === recommended ? "default" : "secondary"} aria-pressed={NEEDS_NOTE.includes(c) ? picked === c : undefined}
                data-help={c === "approve" ? "decide-approve" : c === "reject" ? "decide-reject" : c === "change" || c === "rework" ? "decide-changes" : undefined}
                aria-describedby={`${id}-then-${c}`} className="w-full" wrapClassName="w-full"
                reason={blocked ?? choiceBlocked[c] ?? null} pending={busy ? pending === c : undefined}
                onClick={() => (NEEDS_NOTE.includes(c) ? setPicked(picked === c ? null : c) : send(c, ""))}>{t(l)}</BlockedButton>
              <p id={`${id}-then-${c}`} data-consequence="" className="m-0 text-center text-caption text-fg-3">{consequence(c)}</p>
            </div>
          ))}
        </div>
      )}

      {variant === "g2" && !readOnly && <p data-slot="g2-after" className="m-0 text-caption text-fg-3">{t("g2.after")}</p>}
      {variant === "g3" && !readOnly && <p className="m-0 text-caption text-fg-3">{t("g3.holdNote")}</p>}

      {picked && !readOnly && GATES.includes(variant) && (
        <div className="grid gap-3">
          {picked === "cancel" && <p data-slot="g3-cancel-effect" className="m-0 text-body-sm text-degraded-ink">{t("g3.cancelEffect")}</p>}
          <ChunkBoundary><NoteField key={picked} id={`${id}-text`} label={t("decision.reason")} note={t(NOTE_REQUIRED.includes(picked) ? "decision.noteNeeded" : "decision.note")}
            value={text} onChange={setText} placeholder={t(`placeholder.${variant as "g1"}`)} focus /></ChunkBoundary>
          <div>
            <BlockedButton variant={NOTE_REQUIRED.includes(picked) ? "caution" : "secondary"} reason={reasonFor(picked)} pending={busy ? pending === picked : undefined} onClick={() => send(picked)}>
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
        <p className="m-0 flex items-center justify-end gap-1 border-t border-line pt-2 text-caption text-fg-3">{t("decision.recordedTitle")}<InfoTip label={t("decision.recordedTitle")}>{t("decision.footer")}</InfoTip></p>
      )}
    </section>
  );
}
