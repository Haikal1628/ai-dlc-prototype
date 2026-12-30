import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { Avatar } from "./avatar";

export type ApprovalDecider = { name: string; seed?: string; note?: ReactNode };

/**
 * Approval progress ("1 of 2 approvals"): the caller's `text`, then who decided (names and notes come in as props, no
 * lookup inside) and one open place per approval still `needed`, labelled `openLabel` ("Waiting for an Approver").
 */
export function ApprovalProgress({ needed, decided, text, openLabel, className }: {
  needed: number; decided: readonly ApprovalDecider[]; text: string; openLabel: string; className?: string;
}) {
  const open = Math.max(0, needed - decided.length);
  return (
    <div data-slot="approval-progress" className={cn("grid gap-2", className)}>
      <p className="text-label text-fg">{text}</p>
      <ul aria-label={text} className="grid gap-1.5">
        {decided.map((d, i) => (
          <li key={`${d.seed ?? d.name}-${i}`} data-slot="approval-decided" className="flex min-w-0 items-center gap-2 text-body-sm">
            <Avatar name={d.name} seed={d.seed} size={24} />
            <span className="truncate text-fg">{d.name}</span>
            {d.note != null && <span className="truncate text-caption text-fg-3">{d.note}</span>}
          </li>
        ))}
        {Array.from({ length: open }, (_, i) => (
          <li key={`open-${i}`} data-slot="approval-open" className="flex items-center gap-2 text-body-sm text-fg-3">
            <span aria-hidden="true" className="size-6 shrink-0 rounded-full border border-dashed border-control-border" />
            {openLabel}
          </li>
        ))}
      </ul>
    </div>
  );
}
