"use client";
import { useId, useState, type ReactNode } from "react";
import { BlockedButton, Disclosure, Field } from "@starterkit/ui/ds";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { useT } from "../i18n/lang";

export type DecisionVariant = "g1" | "g2" | "question" | "parked";
type Choice = "approve" | "change" | "reject" | "rework" | "resume" | "replan" | "close";
/**
 * The choices the decision contract allows per gate (`AidlcDecisionBody`), each with its button's words (they say the
 * outcome, so they differ per gate); replan only on the full path.
 */
const CHOICES = {
  g1: [["approve", "choice.g1.approve"], ["change", "choice.g1.change"], ["reject", "choice.g1.reject"]],
  g2: [["approve", "choice.g2.approve"], ["rework", "choice.g2.rework"], ["reject", "choice.g2.reject"]],
  parked: [["resume", "choice.parked.resume"], ["replan", "choice.parked.replan"], ["close", "choice.parked.close"]],
} as const satisfies Record<Exclude<DecisionVariant, "question">, readonly (readonly [Choice, string])[]>;
/** What each way on from a parked run does. */
const WAYS = { resume: "check.parked.resume", replan: "check.parked.replan", close: "check.parked.close" } as const;
/** Intent by verb (AGENTS §7): the positive step is the primary, a negative decision is caution. */
const VARIANT: Record<Choice, "default" | "secondary" | "caution"> = {
  approve: "default", resume: "default", change: "secondary", rework: "secondary", replan: "secondary", reject: "caution", close: "caution",
};

export type DecisionCardProps = {
  variant: DecisionVariant;
  /** What is decided, as recorded (the request, the Goal Baseline summary, the question, the park cause). */
  summary: ReactNode;
  /** The Goal Baseline version (G1) or the commit (G2) the decision is bound to. */
  bound?: string;
  /** A question's options, each one press. */
  options?: readonly string[];
  /** A parked run on the full path may replan. */
  full?: boolean;
  /** Why this viewer may not decide (every choice is then a BlockedButton with it); null when they may. */
  blocked?: string | null;
  /** The choice being sent: it shows pending, and no press sends anything meanwhile. */
  pending?: string | null;
  /** The last send's failure, kept in the card. */
  error?: string | null;
  /** Evidence or anything else to read before deciding. */
  children?: ReactNode;
  onDecide: (d: { choice: string; reason: string }) => void;
};

/** What a person checks before deciding, per variant (Alvien, 2026-12-17: plain words a first-time reader can act on). */
const CHECKS = { g1: ["check.g1.1", "check.g1.2", "check.g1.3"], g2: ["check.g2.1", "check.g2.2", "check.g2.3"], question: ["check.question"] } as const;

/**
 * The Decision card (PRD §12.3, §12.4): one per waiting decision, variants G1, G2, question and parked, with the
 * contract's choices only. Plain words first (Alvien, 2026-12-17): the title says the task, a short list says what to
 * check (for a parked run, what each way on does), the note asks with an example, each button says its outcome; the
 * gate's name and the version or commit it is bound to fold under "Technical details". A note is saved with every
 * choice and required to reject; a question is answered by an option or a written answer. Presentational: it holds
 * only the typed text and sends through `onDecide`.
 */
export function DecisionCard({ variant, summary, bound, options, full = false, blocked = null, pending = null, error = null, children, onDecide }: DecisionCardProps) {
  const t = useT();
  const id = useId();
  const [text, setText] = useState("");
  const busy = pending != null;
  const send = (choice: string, reason = text.trim()) => { if (!busy && !blocked) onDecide({ choice, reason }); };
  const reasonFor = (c: Choice | "answer") => blocked ?? (c === "reject" && !text.trim() ? t("decision.needReason") : c === "answer" && !text.trim() ? t("decision.needAnswer") : null);
  const choices: readonly (readonly [Choice, (typeof CHOICES)[keyof typeof CHOICES][number][1]])[] = variant === "question" ? [] : CHOICES[variant].filter(([c]) => c !== "replan" || full);
  const checks = variant === "parked" ? choices.map(([c]) => WAYS[c as keyof typeof WAYS]) : CHECKS[variant];
  return (
    <section data-slot="decision-card" data-variant={variant} aria-labelledby={`${id}-title`} className="grid content-start gap-4 rounded-lg border border-line bg-card p-4 shadow-xs">
      <h3 id={`${id}-title`} className="text-title-sm text-fg">{t(`decision.title.${variant}`)}</h3>
      <div className="text-body text-fg">{summary}</div>
      <div className="grid gap-1.5">
        {variant !== "question" && <p className="text-body-sm font-medium text-fg-2">{t(variant === "parked" ? "decision.ways" : "decision.check")}</p>}
        <ul className="m-0 grid list-disc gap-1 pl-5 text-body-sm text-fg-2">
          {checks.map((k) => <li key={k}>{t(k)}</li>)}
        </ul>
      </div>
      {children}
      {variant === "question" && options && options.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {options.map((o) => <BlockedButton key={o} variant="secondary" reason={blocked} pending={busy ? pending === o : undefined} onClick={() => send("answer", o)}>{o}</BlockedButton>)}
        </div>
      )}
      <Field id={`${id}-text`} label={t(variant === "question" ? "decision.answer" : "decision.reason")} note={variant === "question" ? undefined : t(choices.some(([c]) => c === "reject") ? "decision.noteReject" : "decision.note")}>
        <Textarea id={`${id}-text`} value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={t(`placeholder.${variant}`)} />
      </Field>
      {blocked && <p data-slot="decision-blocked" className="text-body-sm text-fg-2">{blocked}</p>}
      {error && <p role="alert" className="text-body-sm text-down-ink">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {variant === "question"
          ? <BlockedButton reason={reasonFor("answer")} pending={busy ? pending === "answer" : undefined} onClick={() => send("answer")}>{t("choice.answer")}</BlockedButton>
          : choices.map(([c, label]) => (
            <BlockedButton key={c} variant={VARIANT[c]} reason={reasonFor(c)} pending={busy ? pending === c : undefined} onClick={() => send(c)}>{t(label)}</BlockedButton>
          ))}
      </div>
      {bound && (variant === "g1" || variant === "g2") && (
        <Disclosure summary={<span className="text-body-sm text-fg-2">{t("decision.details")}</span>}>
          <p className="px-3 pb-2 font-mono text-caption text-fg-3">{t(`decision.bound.${variant}`, { v: bound.slice(0, 12) })}</p>
        </Disclosure>
      )}
    </section>
  );
}
