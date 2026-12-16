"use client";
import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import { type IndicatorStep, LimitCounter, Stepper, type StepStatus } from "@starterkit/ui/ds";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";

/** Shared step states onto the kit's stepper statuses; skipped and stopped keep their own words. */
const STATUS: Record<StepState, StepStatus> = { done: "done", current: "current", todo: "todo", skipped: "disabled", stopped: "error" };
const AGENT_STEP: Partial<Record<StepKey, "Planner" | "Builder" | "QA">> = { planning: "Planner", building: "Builder", qa: "QA" };
const labelOf = (t: T, s: Step) => { const a = AGENT_STEP[s.key]; return a ? t.actor(a) : t(`step.${s.key as "request"}`); };

type Limits = { ci: Limit; rework: Limit; replan: Limit };
function counter(t: T, s: Step, l: Limits, light: boolean) {
  if (s.key === "ci") return <LimitCounter label={t("limit.ciRounds", { used: l.ci.used, max: l.ci.max }).split(":")[0]!} used={l.ci.used} max={l.ci.max} text={t("count.ci", l.ci)} />;
  if (s.key === "building") return <LimitCounter label={t("limit.rework")} used={l.rework.used} max={l.rework.max} text={t("count.rework", l.rework)} />;
  if (s.key === "planning" && !light) return <LimitCounter label={t("limit.replan")} used={l.replan.used} max={l.replan.max} text={t("count.replan", l.replan)} />;
  return undefined;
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
