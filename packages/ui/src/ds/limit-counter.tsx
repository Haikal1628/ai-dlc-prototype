import { cn } from "../lib/cn";
import { meterTone, type MeterTone } from "../lib/meter";

const PIP: Record<MeterTone, string> = { normal: "bg-primary", warn: "bg-degraded-mark", crit: "bg-down-mark" };
const MAX_PIPS = 10;

/**
 * A loop limit (retries, rework rounds, replans): one `meter` named by `label`, valued `used` of `max`, read out as the
 * caller's `text` ("CI rounds this run: 2 of 3"). Up to 10 allowed rounds also show one pip each, filled per round
 * used, in the meter's threshold tone; at the limit `data-state="reached"`, and the text says so (never colour alone).
 */
export function LimitCounter({ label, used, max, text, plain = false, className }: { label: string; used: number; max: number; text: string; plain?: boolean; className?: string }) {
  const now = Math.max(0, Math.min(used, max));
  const reached = max > 0 && now >= max;
  const tone = meterTone(max > 0 ? now / max : 0);
  return (
    <span role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={now} aria-valuetext={text}
      data-slot="limit-counter" data-state={reached ? "reached" : "ok"} className={cn("inline-flex items-center gap-2 text-caption", className)}>
      {max <= MAX_PIPS && (
        <span aria-hidden="true" className="inline-flex gap-1">
          {Array.from({ length: max }, (_, i) => (
            <span key={i} data-pip={i < now ? "used" : "free"} className={cn("size-1.5 rounded-full", i < now ? PIP[tone] : "bg-line-strong")} />
          ))}
        </span>
      )}
      <span className={cn(!plain && "font-mono", "tabular", reached ? "text-fg" : "text-fg-2")}>{text}</span>
    </span>
  );
}
