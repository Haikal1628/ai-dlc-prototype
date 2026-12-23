import type { ReactNode } from "react";
import { dotState } from "@starterkit/shared/aidlc/home-runs";
import { isDeployEffect, type RunState } from "@starterkit/shared/aidlc/run";
import { ageWords, durText } from "./components/dur-text";
import { ApiError, errorText } from "@/lib/client/api";
import type { T } from "./i18n";
import { stateArt } from "./components/state-art";
import { causeWords } from "./plain-words";

/** The Decisions and Requests pages (PRD 12.4, decision 0.31): what a row says, from the codes the API sends. */
export type DecisionKind = "g1" | "g2" | "g3" | "answer" | "parked";

export const kindWords = (t: T, kind: DecisionKind | string): string => (["g1", "g2", "g3", "answer", "parked"].includes(kind) ? t(`dec.kind.${kind as DecisionKind}`) : kind);

const CHOICES = ["g1.approve", "g1.change", "g1.reject", "g2.approve", "g2.rework", "g2.reject", "g3.release", "g3.hold", "g3.cancel", "rollback.rollback", "answer.answer", "parked.resume", "parked.replan", "parked.close"] as const;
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
    case "g3": return t("dec.about.g3");
    case "answer": return t("dec.about.answer", { text: run.question?.text ?? "" });
    // A stopped run says why in plain words and asks for the choice (mockup menu-lima).
    default: return t("dec.about.parked", { cause: run.parkCause ? causeWords(t, run.parkCause) : t("plain.cause.unknown") });
  }
}

/**
 * The deadline in words: due in, overdue by (late), or none. `short` sits beside a clock or a warning icon (Less text,
 * PRD 0.57: "3 h", "2 h late"); `text` is its tooltip and screen reader words.
 */
export function dueWords(t: T, dueAt: number | null, now: number): { text: string; short: string | null; late: boolean } {
  if (dueAt == null) return { text: t("dec.noDue"), short: null, late: false };
  return dueAt >= now
    ? { text: t("dec.due", { in: durText(t, dueAt - now) }), short: ageWords(t, dueAt - now), late: false }
    : { text: t("dec.overdue", { by: durText(t, now - dueAt) }), short: t("dec.late", { by: ageWords(t, now - dueAt) }), late: true };
}

/** The row's button: a question is answered on the spot, every other decision is opened (mockup menu-lima). */
export const actionWords = (t: T, kind: string): string => (kind === "answer" ? t("dec.answer") : t("dec.open"));

/** Less text (PRD 0.57): the run's state as a short word, the gate a person acts on first, else the stage. */
const GATE_OF_STAGE: Partial<Record<RunState["stage"], "g1" | "g2" | "g3" | "parked">> = { g1: "g1", verified: "g2", g3: "g3", parked: "parked" };
export function stateWord(t: T, run: RunState): string {
  if (dotState(run) === "queued") return t("title.queued");
  if (run.stage === "needsInput") return t("short.answer");
  // A decision taken, its git effect still to run (run.applying): the gate is decided, so say what is pending (run #5).
  // A deploy step (test server, release, rollback) has its own stage word.
  if (run.applying && run.stage !== "parked" && !isDeployEffect(run.applying)) return t(`short.applying.${run.applying.kind}`);
  // A person closed a stopped run: nobody rejected its work, which may be in the app already.
  if (run.stage === "rejected" && run.closed) return t("stage.closed");
  const gate = GATE_OF_STAGE[run.stage];
  return gate ? t(`needs.gate.${gate}`) : t(`stage.${run.stage}`);
}

export { ageWords };

/**
 * A list that failed to load (U14, mockup tampilan-kosong): with no answer at all, or a gateway that got none, it
 * couldn't reach the server, and nothing the viewer did is lost; any other failure keeps the screen's title and the
 * server's words. Try again either way.
 */
export function listError(t: T, e: unknown, failed: string, onRetry: () => void): { title: string; cause: string; onRetry: () => void; art?: ReactNode } {
  const unreachable = !(e instanceof ApiError) || e.status === 502 || e.status === 503 || e.status === 504;
  return unreachable ? { title: t("ui.list.unreachable"), cause: t("ui.list.unreachableText"), onRetry, art: stateArt("error") } : { title: failed, cause: errorText(e), onRetry };
}
