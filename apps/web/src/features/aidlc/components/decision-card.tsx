"use client";
import { useId, useState, type ReactNode } from "react";
import type { Role } from "@starterkit/shared/aidlc/run";
import { ApprovalProgress, BlockedButton, Field } from "@starterkit/ui/ds";
import { formatTime } from "@starterkit/ui/lib/format";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { useT } from "../i18n/lang";

export type DecisionVariant = "g1" | "g2" | "question" | "parked";
type Choice = "approve" | "change" | "reject" | "rework" | "resume" | "replan" | "close";
/** The choices the decision contract allows per gate (`AidlcDecisionBody`); replan only on the full path. */
const CHOICES: Record<Exclude<DecisionVariant, "question">, readonly Choice[]> = {
  g1: ["approve", "change", "reject"], g2: ["approve", "rework", "reject"], parked: ["resume", "replan", "close"],
};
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
  /** G2's approvals so far and how many are needed (names come in, nothing is looked up). */
  approvals?: { needed: number; role: Role; decided: readonly { name: string; seed?: string; at: number }[] };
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

/**
 * The Decision card (PRD §12.3, §12.4): one per waiting decision, variants G1, G2, question and parked, with the
 * contract's choices only. A reason is saved with every choice and required to reject; a question is answered by an
 * option or a written answer. Presentational: it holds only the typed text and sends through `onDecide`.
 */
export function DecisionCard({ variant, summary, bound, approvals, options, full = false, blocked = null, pending = null, error = null, children, onDecide }: DecisionCardProps) {
  const t = useT();
  const id = useId();
  const [text, setText] = useState("");
  const busy = pending != null;
  const send = (choice: string, reason = text.trim()) => { if (!busy && !blocked) onDecide({ choice, reason }); };
  const reasonFor = (c: Choice | "answer") => blocked ?? (c === "reject" && !text.trim() ? t("decision.needReason") : c === "answer" && !text.trim() ? t("decision.needAnswer") : null);
  const choices = variant === "question" ? [] : CHOICES[variant].filter((c) => c !== "replan" || full);
  return (
    <section data-slot="decision-card" data-variant={variant} aria-labelledby={`${id}-title`} className="grid content-start gap-4 rounded-lg border border-line bg-card p-4 shadow-xs">
      <header className="grid gap-1">
        <h3 id={`${id}-title`} className="text-title-sm text-fg">{t(`decision.title.${variant}`)}</h3>
        {bound && (variant === "g1" || variant === "g2") && <p className="font-mono text-caption text-fg-3">{t(`decision.bound.${variant}`, { v: bound.slice(0, 12) })}</p>}
      </header>
      <div className="text-body text-fg">{summary}</div>
      {approvals && (
        <ApprovalProgress needed={approvals.needed} decided={approvals.decided.map((d) => ({ name: d.name, seed: d.seed, note: t("approvals.approvedAt", { time: formatTime(d.at) }) }))} openLabel={t("approvals.open", { role: t.actor(approvals.role) })}
          text={t("approvals.progress", { done: approvals.decided.length, needed: approvals.needed })} />
      )}
      {children}
      {variant === "question" && options && options.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {options.map((o) => <BlockedButton key={o} variant="secondary" reason={blocked} pending={busy ? pending === o : undefined} onClick={() => send("answer", o)}>{o}</BlockedButton>)}
        </div>
      )}
      <Field id={`${id}-text`} label={t(variant === "question" ? "decision.answer" : "decision.reason")} note={variant === "question" ? undefined : choices.includes("reject") ? `${t("decision.reasonNote")} ${t("decision.reasonRequired")}` : t("decision.reasonNote")}>
        <Textarea id={`${id}-text`} value={text} onChange={(e) => setText(e.target.value)} rows={2} />
      </Field>
      {blocked && <p data-slot="decision-blocked" className="text-body-sm text-fg-2">{blocked}</p>}
      {error && <p role="alert" className="text-body-sm text-down-ink">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {variant === "question"
          ? <BlockedButton reason={reasonFor("answer")} pending={busy ? pending === "answer" : undefined} onClick={() => send("answer")}>{t("choice.answer")}</BlockedButton>
          : choices.map((c) => (
            <BlockedButton key={c} variant={VARIANT[c]} reason={reasonFor(c)} pending={busy ? pending === c : undefined} onClick={() => send(c)}>{t(`choice.${c}`)}</BlockedButton>
          ))}
      </div>
    </section>
  );
}
