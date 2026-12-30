import type { QaCriterion } from "@starterkit/shared/aidlc/evidence";
import { cn } from "@starterkit/ui/lib/cn";
import { useT } from "../i18n/lang";

/** QA's evidence for one goal, after what kind it is: a test, a picture, or only reading the code. QA of an older run did not say. */
export function Evidence({ goal, className }: { goal: QaCriterion; className?: string }) {
  const t = useT();
  if (!goal.proof && !goal.evidence) return null;
  return (
    <span data-slot="proof" data-proof={goal.proof} className={cn("text-fg-3", className)}>
      {goal.proof && <span className="font-medium text-fg-2">{t(`proof.${goal.proof}`)}{goal.evidence && ": "}</span>}
      {goal.evidence}
    </span>
  );
}
