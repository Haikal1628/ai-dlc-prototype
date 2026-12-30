import type { PlainStepKey, PlainStepState } from "@starterkit/shared/aidlc/plain";
import { cn } from "@starterkit/ui/lib/cn";
import type { T } from "../i18n";
import { plainStepLabel } from "../plain-words";

/**
 * Each bar's fill: done in grey ink; the step under way in the progress mark, a paused step (a person decides) in the
 * degraded mark, the step a rejected or killed run ended on in the stopped mark, as the network view marks its desks;
 * not yet and skipped stay quiet. The words under the bar say the same, so colour is never the only sign.
 */
const BAR: Record<PlainStepState, string> = { done: "bg-fg-3", current: "bg-progress-mark", stopped: "bg-degraded-mark", ended: "bg-stopped-mark", todo: "bg-line", skipped: "bg-inset" };

/**
 * The six-step plain stepper of PRD 12.4 ("Stepper mini enam langkah awam"): six thin bars and the step it is on in
 * words, the small-change path marked. The same steps as the run page header; the technical steps live in Progress.
 */
export function PlainStepper({ t, steps }: { t: T; steps: readonly { key: PlainStepKey; state: PlainStepState }[] }) {
  const label = plainStepLabel(t, steps);
  const spoken = steps.map((s) => `${t(`plain.step.${s.key}`)}: ${t(`plain.state.${s.state}`)}`).join(", ");
  return (
    <span role="img" aria-label={t("plain.stepsLabel", { label, steps: spoken })} className="grid min-w-36 gap-1.5">
      <span aria-hidden="true" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s) => <span key={s.key} data-state={s.state} className={cn("h-1 rounded-full", BAR[s.state])} />)}
      </span>
      <span aria-hidden="true" className="text-caption text-fg-3">{label}</span>
    </span>
  );
}
