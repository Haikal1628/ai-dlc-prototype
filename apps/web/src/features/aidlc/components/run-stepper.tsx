"use client";
import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import { type IndicatorStep, Stepper, type StepStatus } from "@starterkit/ui/ds";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";

/** Shared step states onto the kit's stepper statuses; skipped and stopped keep their own words. */
const STATUS: Record<StepState, StepStatus> = { done: "done", current: "current", todo: "todo", skipped: "disabled", stopped: "error" };
const AGENT_STEP: Partial<Record<StepKey, "Planner" | "Builder" | "QA">> = { planning: "Planner", building: "Builder", qa: "QA" };
const labelOf = (t: T, s: Step) => { const a = AGENT_STEP[s.key]; return a ? t.actor(a) : t(`step.${s.key as "request"}`); };

type Limits = { ci: Limit; rework: Limit; replan: Limit };
/**
 * A loop counter only once a round was used ("Send-back 1"), in plain grey text: at 0 it says nothing, and pips
 * beside a step read as a badge (design review of less text, PRD 0.57).
 */
function counter(t: T, s: Step, l: Limits, light: boolean) {
  const kind = s.key === "ci" ? "ci" : s.key === "building" ? "rework" : s.key === "planning" && !light ? "replan" : null;
  if (!kind) return undefined;
  const c = l[kind];
  if (s.state === "skipped" || c.used === 0) return undefined;
  return <span className="text-caption text-fg-3">{t(`stepCount.${kind}`, { used: c.used })}</span>;
}

/**
 * The run's flow as a checklist (PRD §12.5): every step with its state in words and the loop counters as meters
 * ("CI 1/2"). `mini`: one line, "Step 6 of 10 · CI", for Home and list rows.
 */
export function RunStepper({ steps, limits, mini = false }: { steps: readonly Step[]; limits: Limits; mini?: boolean }) {
  const t = useT();
  const light = steps.some((s) => s.state === "skipped");
  const items: IndicatorStep[] = steps.map((s) => ({
    id: s.key, label: labelOf(t, s), status: STATUS[s.state],
    ...(s.state === "skipped" || s.state === "stopped" ? { description: t(`stepState.${s.state}`) } : {}),
    meta: counter(t, s, limits, light),
  }));
  const words = {
    status: { done: t("stepState.done"), current: t("stepState.current"), todo: t("stepState.todo"), disabled: t("stepState.skipped"), error: t("stepState.stopped") },
    optional: t("stepper.optional"), stepOf: (n: number, total: number) => t("stepper.stepOf", { n, total }),
    next: (label: string) => t("stepper.next", { label }), final: t("stepper.final"),
  };
  return <Stepper steps={items} label={t("steps.label")} layout={mini ? "compact" : "vertical"} words={words} />;
}
