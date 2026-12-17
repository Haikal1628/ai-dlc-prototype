import type { RunState } from "@starterkit/shared/aidlc/run";
import { durText } from "./components/cards";
import type { T } from "./i18n";
import { causeWords } from "./plain-words";

/** The Decisions and Requests pages (PRD 12.4, decision 0.31): what a row says, from the codes the API sends. */
export type DecisionKind = "g1" | "g2" | "answer" | "parked";

export const kindWords = (t: T, kind: DecisionKind | string): string => (["g1", "g2", "answer", "parked"].includes(kind) ? t(`dec.kind.${kind as DecisionKind}`) : kind);

const CHOICES = ["g1.approve", "g1.change", "g1.reject", "g2.approve", "g2.rework", "g2.reject", "answer.answer", "parked.resume", "parked.replan", "parked.close"] as const;
/** A stored choice in plain words (design, decision 0.31 note 2); anything else as stored. */
export function choiceWords(t: T, kind: string, choice: string): string {
  const key = `${kind}.${choice}`;
  return (CHOICES as readonly string[]).includes(key) ? t(`dec.choice.${key as (typeof CHOICES)[number]}`) : choice;
}

/** What the decision is about, from the run as it waits: the plan, the finished work, the agent's question, or why it stopped. */
export function aboutWords(t: T, kind: DecisionKind | string, run: RunState): string {
  switch (kind) {
    case "g1": return t("dec.about.g1");
    case "g2": return t("dec.about.g2");
    case "answer": return t("dec.about.answer", { text: run.question?.text ?? "" });
    // A stopped run says why in plain words and asks for the choice (mockup menu-lima).
    default: return t("dec.about.parked", { cause: run.parkCause ? causeWords(t, run.parkCause) : t("plain.cause.unknown") });
  }
}

/** The deadline in words: due in, overdue by (late), or none. */
export function dueWords(t: T, dueAt: number | null, now: number): { text: string; late: boolean } {
  if (dueAt == null) return { text: t("dec.noDue"), late: false };
  return dueAt >= now ? { text: t("dec.due", { in: durText(t, dueAt - now) }), late: false } : { text: t("dec.overdue", { by: durText(t, now - dueAt) }), late: true };
}

/** The row's button: a question is answered on the spot, every other decision is opened (mockup menu-lima). */
export const actionWords = (t: T, kind: string): string => (kind === "answer" ? t("dec.answer") : t("dec.open"));
